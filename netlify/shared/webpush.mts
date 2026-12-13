// Web Push, done with the platform's own crypto so there's nothing extra to install.
//
// A phone that turns reminders on gives us a "subscription": an endpoint URL at its
// push service (Apple's or Google's), plus two keys. To send it something we:
//  - encrypt the message to its keys (RFC 8291, "aes128gcm" content encoding), and
//  - sign a short token with this site's own key (VAPID, RFC 8292), so the push
//    service knows the message really comes from the site the phone subscribed to.
//
// The site's VAPID key pair is made the first time it's needed and kept in Netlify
// Blobs, so there's nothing to set up. (If it were ever lost, phones would just need
// to turn reminders on again.)
import { getDeployStore, getStore } from '@netlify/blobs';

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };
type Vapid = { jwk: JsonWebKey; pub: string };

const enc = new TextEncoder();
const subtle = crypto.subtle;

export const b64url = (b: Uint8Array) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s: string) => new Uint8Array(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
};

// Production keeps its subscriptions and key in a site-wide store; previews and
// local dev get their own, as with the household data.
export function pushStore(production: boolean) {
  const opts = { name: 'push', consistency: 'strong' as const };
  return production ? getStore(opts) : getDeployStore(opts);
}

export function isSub(x: unknown): x is PushSub {
  const s = x as PushSub;
  return !!s && typeof s.endpoint === 'string' && /^https?:\/\//.test(s.endpoint) && s.endpoint.length < 1000
    && !!s.keys && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string'
    && unb64url(s.keys.p256dh).length === 65 && unb64url(s.keys.auth).length === 16;
}

export async function getVapid(store: ReturnType<typeof pushStore>): Promise<Vapid> {
  const have = await store.get('vapid', { type: 'json' }) as Vapid | null;
  if (have && have.jwk && have.pub) return have;
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const made: Vapid = {
    jwk: await subtle.exportKey('jwk', kp.privateKey),
    pub: b64url(new Uint8Array(await subtle.exportKey('raw', kp.publicKey))),
  };
  // Two phones asking at once mustn't end up with different keys: only the first write counts.
  const res = await store.set('vapid', JSON.stringify(made), { onlyIfNew: true });
  if (res.modified) return made;
  return await store.get('vapid', { type: 'json' }) as Vapid;
}

async function vapidHeader(endpoint: string, vapid: Vapid, subject: string) {
  const head = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await subtle.importKey('jwk', vapid.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  return `vapid t=${head}.${body}.${b64url(sig)}, k=${vapid.pub}`;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const k = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bytes * 8));
}

// The message, encrypted for one phone (RFC 8291)
export async function encryptFor(sub: PushSub, payload: Uint8Array) {
  const uaPub = unb64url(sub.keys.p256dh), auth = unb64url(sub.keys.auth);
  const eph = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPub = new Uint8Array(await subtle.exportKey('raw', eph.publicKey));
  const uaKey = await subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

export type Note = { title: string; body: string; url?: string; tag?: string };

// Send one notification. "gone" means the phone has turned reminders off (or the
// app was deleted), so the subscription should be forgotten.
export async function sendPush(sub: PushSub, note: Note, vapid: Vapid, subject: string): Promise<{ ok: boolean; gone: boolean; status: number }> {
  const body = await encryptFor(sub, enc.encode(JSON.stringify(note)));
  let res: Response;
  try {
    res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        authorization: await vapidHeader(sub.endpoint, vapid, subject),
        'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream',
        ttl: String(12 * 3600), urgency: 'normal',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { ok: false, gone: false, status: 0 };
  }
  return { ok: res.ok, gone: res.status === 404 || res.status === 410, status: res.status };
}
