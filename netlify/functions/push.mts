// Reminders on the household's phones: a phone turns them on here, and the server
// sends them (netlify/functions/remind.mts, every 15 minutes).
//
//   GET    /api/push                        → { key }   this site's public key, for subscribing
//   POST   /api/push { sub, prefs }         → { ok }    turn reminders on, or change what this phone gets
//   POST   /api/push?test=1 { endpoint }    → { ok }    send this phone a test reminder now
//   DELETE /api/push { endpoint }           → { ok }    turn reminders off on this phone
//
// The household code goes in the `X-Household` header, as for /api/sync, and the
// household must already exist (sharing turned on), because the reminders are worked
// out from the household's shared data. Each phone is stored under a hash of its
// push endpoint, with the hash of the household code (as sync.mts keeps it, never the
// code itself), its settings, and which reminders it has already been sent.
import type { Config, Context } from '@netlify/functions';
import { getDeployStore, getStore } from '@netlify/blobs';
import { getVapid, isSub, pushStore, sendPush, type PushSub } from '../shared/webpush.mts';
import { cleanPrefs } from '../shared/reminders.mts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const hex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), b => b.toString(16).padStart(2, '0')).join('');
export const subKey = async (endpoint: string) => 's/' + await hex(endpoint);

// Only the browsers' own push services, so the server can't be used to post to anywhere else
const PUSH_HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.apple\.com)$/;

export default async (req: Request, context: Context) => {
  const production = context.deploy?.context === 'production';
  const store = pushStore(production);
  if (req.method === 'GET') return json({ key: (await getVapid(store)).pub });

  const code = (req.headers.get('x-household') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return json({ error: 'Turn on sharing first: reminders come from your household’s shared data' }, 400);
  const house = 'h/' + await hex(code);
  const homes = production ? getStore({ name: 'households', consistency: 'strong' }) : getDeployStore({ name: 'households', consistency: 'strong' });
  if (!await homes.getMetadata(house)) return json({ error: 'No household has that code' }, 403);

  let body: Record<string, unknown> = {};
  try { const t = await req.text(); if (t.length > 20000) return json({ error: 'Too big' }, 413); body = t ? JSON.parse(t) : {}; } catch { return json({ error: 'That isn’t JSON' }, 400); }
  const url = new URL(req.url);

  if (req.method === 'DELETE') {
    if (typeof body.endpoint !== 'string') return json({ error: 'endpoint is required' }, 400);
    const key = await subKey(body.endpoint), have = await store.get(key, { type: 'json' }) as { house?: string } | null;
    if (have && have.house === house) await store.delete(key);
    return json({ ok: true });
  }

  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  if (url.searchParams.get('test')) {
    if (typeof body.endpoint !== 'string') return json({ error: 'endpoint is required' }, 400);
    const have = await store.get(await subKey(body.endpoint), { type: 'json' }) as { house?: string; sub?: PushSub } | null;
    if (!have || have.house !== house || !have.sub) return json({ error: 'Reminders aren’t on for this phone' }, 404);
    const r = await sendPush(have.sub, { title: '🔔 Reminders are working', body: 'This is how they’ll look on this phone.', url: './#home', tag: 'test' },
      await getVapid(store), process.env.URL || url.origin);
    return json({ ok: r.ok, status: r.status }, r.ok ? 200 : 502);
  }

  if (!isSub(body.sub)) return json({ error: 'That isn’t a push subscription' }, 400);
  const sub = body.sub as PushSub;
  // (anywhere goes when running locally with `netlify dev`, for testing)
  if (!process.env.NETLIFY_LOCAL && (!/^https:\/\//.test(sub.endpoint) || !PUSH_HOSTS.test(new URL(sub.endpoint).hostname))) return json({ error: 'That push service isn’t one the app knows' }, 400);
  const key = await subKey(sub.endpoint);
  const have = await store.get(key, { type: 'json' }) as { house?: string; sent?: Record<string, string> } | null;
  await store.setJSON(key, {
    house, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    prefs: cleanPrefs(body.prefs),
    // keep what's been sent, so changing a setting doesn't repeat today's reminders
    sent: have && have.house === house && have.sent ? have.sent : {},
    at: Date.now(),
  });
  return json({ ok: true });
};

export const config: Config = {
  path: '/api/push',
};
