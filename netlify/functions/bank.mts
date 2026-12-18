// Bank connections for Wealth, through Enable Banking (open banking): connect a bank
// once, then pull its accounts' balances and transactions whenever you ask, instead of
// downloading statements. They go into Wealth's own import review, like a statement.
//
// Needs an Enable Banking application (enablebanking.com → Control panel → Applications;
// a personal one, for your own accounts, is free). Set in Netlify, Project configuration
// → Environment variables:
//   ENABLE_BANKING_APP_ID   the application's id
//   ENABLE_BANKING_KEY      its private key: the .pem file's text (or that text base64-encoded)
// and add  https://<your site>/api/bank/callback  as the application's redirect URL.
//
//   GET    /api/bank                         → { setup, links }        what's connected (no bank calls)
//   GET    /api/bank?banks=GB                → { banks }               banks you can connect
//   POST   /api/bank { action:'start', bank, country } → { url }      go there to log in to the bank
//   GET    /api/bank/callback?code&state     → back to Wealth          the bank sends you here afterwards
//   POST   /api/bank { action:'fetch', since } → { accounts, errors } balances and transactions
//   POST   /api/bank { action:'remove', session } → { ok }            disconnect a bank
//
// Who's asking is Wealth's own household code (made from the household code, as Wealth
// shares itself), in `X-Household`; Wealth must already be shared. The bank sessions are
// kept in Netlify Blobs under a hash of that code. Bank logins never pass through here:
// you log in on your bank's own site, and Enable Banking only gives read access to
// balances and transactions, for as long as you agreed (up to 180 days).
import type { Config, Context } from '@netlify/functions';
import { getDeployStore, getStore } from '@netlify/blobs';
import { createPrivateKey, sign as rsaSign, randomBytes, createHash } from 'node:crypto';

type Any = Record<string, any>;
const API = () => (process.env.ENABLE_BANKING_API || 'https://api.enablebanking.com').replace(/\/$/, '');
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
class BankError extends Error { status: number; constructor(m: string, status = 502) { super(m); this.status = status; } }

// The .pem file's text, put back into shape: pasted into Netlify on a phone, its line
// breaks often turn into spaces or go missing, and some editors add quotes or "\n"s.
export function keyText(raw = process.env.ENABLE_BANKING_KEY || '') {
  let k = String(raw).trim().replace(/^["']|["']$/g, '').replace(/\\r|\\n/g, '\n');
  if (k && !k.includes('-----BEGIN')) { try { k = Buffer.from(k.replace(/\s+/g, ''), 'base64').toString('utf8'); } catch {} }
  const m = k.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) return k;
  const body = m[2].replace(/[^A-Za-z0-9+/=]/g, '');
  return `-----BEGIN ${m[1]}-----\n${body.match(/.{1,64}/g)!.join('\n')}\n-----END ${m[1]}-----\n`;
}
const isSetUp = () => !!(process.env.ENABLE_BANKING_APP_ID && keyText().includes('PRIVATE KEY'));

// The application's token: RS256, signed with its private key, for an hour
let tok: { jwt: string; exp: number } | null = null;
function appJwt() {
  const now = Math.floor(Date.now() / 1000);
  if (tok && tok.exp - 300 > now) return tok.jwt;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: process.env.ENABLE_BANKING_APP_ID }));
  const body = b64u(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 }));
  const sig = rsaSign('RSA-SHA256', Buffer.from(`${head}.${body}`), createPrivateKey(keyText()));
  tok = { jwt: `${head}.${body}.${b64u(sig)}`, exp: now + 3600 };
  return tok.jwt;
}
async function eb(path: string, init: { method?: string; body?: unknown; psu?: Record<string, string> } = {}) {
  let jwt: string;
  try { jwt = appJwt(); } catch (e) {
    console.error(`Enable Banking key unreadable: ${e instanceof Error ? e.message : e}`);
    throw new BankError('The Enable Banking key in Netlify (ENABLE_BANKING_KEY) couldn’t be read: paste the whole .pem file into it again');
  }
  let res: Response;
  try {
    res = await fetch(API() + path, {
      method: init.method || 'GET',
      headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json', ...(init.psu || {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    console.error(`Enable Banking unreachable for ${path.split('?')[0]}: ${e instanceof Error ? e.message : e}`);
    throw new BankError('Couldn’t reach Enable Banking');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // in the function's log, so a problem can be seen in Netlify (Logs → Functions → bank)
    console.error(`Enable Banking ${res.status} for ${init.method || 'GET'} ${path.split('?')[0]}: ${JSON.stringify(data).slice(0, 600)}`);
    const d = data && (data.message || data.detail || data.error || data.code);
    const why = typeof d === 'string' ? d : Array.isArray(d) ? d.map((x: Any) => x && (x.msg || x.message) || String(x)).join('; ') : '';
    throw new BankError(`${why || 'Enable Banking said no'} (${res.status})`, res.status === 401 || res.status === 403 ? 410 : 502);
  }
  return data as Any;
}

// The person is here, tapping the button: telling the bank so (their IP and browser)
// means it isn't counted as a background refresh, which banks limit to 4 a day.
function psuHeaders(req: Request): Record<string, string> {
  const ip = req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return { ...(ip ? { 'psu-ip-address': ip } : {}), ...(req.headers.get('user-agent') ? { 'psu-user-agent': req.headers.get('user-agent')! } : {}) };
}

// ---- turning Enable Banking's records into Wealth's statement rows ----
const num = (v: unknown) => { const n = Number(typeof v === 'string' ? v.replace(/,/g, '') : v); return Number.isFinite(n) ? n : null; };
function last4Of(a: Any) {
  const id = a.account_id || {};
  const s = String(id.iban || (id.other && id.other.identification) || a.identification || '').replace(/\s/g, '');
  return s ? s.slice(-4) : '';
}
const accountOut = (a: Any, bank: string) => ({
  uid: String(a.uid), key: String(a.identification_hash || a.uid), bank, name: String(a.name || a.product || a.details || 'Account'),
  last4: last4Of(a), currency: String(a.currency || 'GBP'), card: a.cash_account_type === 'CARD' || /credit card/i.test(String(a.product || a.name || '')),
});
export function txRow(t: Any) {
  if (t.status && t.status !== 'BOOK') return null; // pending ones change; they come in once they're booked
  const date = String(t.booking_date || t.value_date || t.transaction_date || '').slice(0, 10);
  const amt = num(t.transaction_amount && t.transaction_amount.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || amt == null || !amt) return null;
  const out = t.credit_debit_indicator === 'DBIT';
  const flow = amt < 0 ? amt : out ? -amt : amt;
  const party = String((out ? t.creditor && t.creditor.name : t.debtor && t.debtor.name) || '').trim();
  const remit = (Array.isArray(t.remittance_information) ? t.remittance_information : t.remittance_information ? [t.remittance_information] : []).map(String).join(' ').replace(/\s+/g, ' ').trim();
  const type = String((t.bank_transaction_code && (t.bank_transaction_code.description || t.bank_transaction_code.code)) || '').trim();
  const desc = party || remit || type || 'Payment';
  const bal = num(t.balance_after_transaction && t.balance_after_transaction.amount);
  return { date, desc, desc2: remit && remit !== desc ? remit : '', flow: Math.round(flow * 100) / 100, type, bankcat: '', hidden: false,
    raw: [desc, remit].filter((v, i, a) => v && a.indexOf(v) === i).join(' · '), bal };
}
// the account's balance: a booked one if the bank gives it, else what's available
const BAL_ORDER = ['CLBD', 'ITBD', 'XPCD', 'OPBD', 'CLAV', 'ITAV', 'ITAV', 'FWAV', 'OTHR', 'INFO'];
export function pickBalance(list: Any[]) {
  const ok = (list || []).filter(b => b && b.balance_amount && num(b.balance_amount.amount) != null);
  ok.sort((a, b) => (BAL_ORDER.indexOf(a.balance_type) + 99) % 99 - (BAL_ORDER.indexOf(b.balance_type) + 99) % 99);
  const b = ok[0];
  if (!b) return null;
  const date = String(b.reference_date || b.last_change_date_time || '').slice(0, 10);
  return { amount: num(b.balance_amount.amount)!, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10), type: b.balance_type || '' };
}

export default async (req: Request, context: Context) => {
  const production = context.deploy?.context === 'production';
  const pick = (name: string) => production ? getStore({ name, consistency: 'strong' }) : getDeployStore({ name, consistency: 'strong' });
  const store = pick('bank');
  const url = new URL(req.url);

  // the bank sends the person back here after they've logged in
  if (url.pathname.endsWith('/callback')) {
    const back = (frag: string) => new Response(null, { status: 302, headers: { location: `${url.origin}/wealth/#${frag}`, 'cache-control': 'no-store' } });
    const state = url.searchParams.get('state') || '', code = url.searchParams.get('code') || '';
    const st = /^[a-f0-9]{32}$/.test(state) ? await store.get('s/' + state, { type: 'json' }) as Any | null : null;
    if (st) await store.delete('s/' + state);
    if (!st || Date.now() - st.at > 30 * 60e3) return back('bank=expired');
    if (!code) return back('bank=cancelled');
    try {
      const s = await eb('/sessions', { method: 'POST', body: { code }, psu: psuHeaders(req) });
      const rec = (await store.get(st.who, { type: 'json' }) as Any) || { links: [] };
      rec.links = (rec.links || []).filter((l: Any) => !(l.bank === st.bank && l.country === st.country));
      rec.links.push({ session: s.session_id, bank: st.bank, country: st.country, at: Date.now(),
        validUntil: String((s.access && s.access.valid_until) || st.validUntil || ''), accounts: (s.accounts || []).map((a: Any) => accountOut(a, st.bank)) });
      await store.setJSON(st.who, rec);
      return back('bank=ok');
    } catch (e) {
      return back('bank=failed&why=' + encodeURIComponent(e instanceof Error ? e.message : 'unknown').slice(0, 300));
    }
  }

  // everything else is Wealth asking, with its own household code
  const code = (req.headers.get('x-household') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return json({ error: 'Turn on sharing first' }, 400);
  const homes = pick('households');
  if (!await homes.getMetadata('h/' + sha(code))) return json({ error: 'Wealth isn’t shared yet: open it on a phone with sharing on, then try again' }, 403);
  const who = 'h/' + sha('bank:' + code);
  const rec = (await store.get(who, { type: 'json' }) as Any) || { links: [] };
  const pub = () => (rec.links || []).map((l: Any) => ({ session: l.session, bank: l.bank, country: l.country, validUntil: l.validUntil, accounts: l.accounts }));

  if (req.method === 'GET' && !url.searchParams.get('banks')) return json({ setup: isSetUp(), links: pub() });
  if (!isSetUp()) return json({ setup: false, error: 'Bank connections aren’t set up yet' }, 503);

  try {
    if (req.method === 'GET') {
      const country = (url.searchParams.get('banks') || 'GB').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
      const r = await eb(`/aspsps?country=${country}`);
      const all = Array.isArray(r.aspsps) ? r.aspsps : [];
      // personal accounts (a bank that only does business accounts isn't one you can use here),
      // unless that would leave none
      const personal = all.filter((a: Any) => !Array.isArray(a.psu_types) || !a.psu_types.length || a.psu_types.includes('personal'));
      const banks = personal.length ? personal : all;
      // what Enable Banking says about the application, to say why if there are no banks
      let app: Any = null;
      try {
        const x = await eb('/application');
        app = { environment: x.environment || '', active: x.active, countries: Array.isArray(x.countries) ? x.countries : null, services: x.services || null, redirect: Array.isArray(x.redirect_urls) ? x.redirect_urls : null };
      } catch (e) { app = { error: e instanceof Error ? e.message : String(e) }; }
      console.log(`banks for ${country}: ${all.length} listed, ${personal.length} personal; application ${JSON.stringify(app)}`);
      return json({ app, banks: banks.map((a: Any) => ({ name: a.name, country: a.country, logo: a.logo || '', maxDays: a.maximum_consent_validity ? Math.floor(Number(a.maximum_consent_validity) / 86400) : null })) });
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    let body: Any = {};
    try { body = JSON.parse(await req.text() || '{}'); } catch { return json({ error: 'That isn’t JSON' }, 400); }

    if (body.action === 'start') {
      const bank = String(body.bank || '').slice(0, 120), country = String(body.country || 'GB').toUpperCase().slice(0, 2);
      if (!bank) return json({ error: 'Which bank?' }, 400);
      // as long as the bank allows, up to 180 days
      const days = Math.max(1, Math.min(180, Number(body.days) || 90));
      const validUntil = new Date(Date.now() + days * 864e5).toISOString();
      const state = randomBytes(16).toString('hex');
      await store.setJSON('s/' + state, { who, bank, country, validUntil, at: Date.now() });
      const r = await eb('/auth', { method: 'POST', psu: psuHeaders(req), body: {
        access: { valid_until: validUntil }, aspsp: { name: bank, country }, state, redirect_url: `${url.origin}/api/bank/callback`, psu_type: 'personal',
      } });
      return json({ url: r.url });
    }

    if (body.action === 'remove') {
      const l = (rec.links || []).find((x: Any) => x.session === body.session);
      if (l) { try { await eb(`/sessions/${encodeURIComponent(l.session)}`, { method: 'DELETE' }); } catch {} }
      rec.links = (rec.links || []).filter((x: Any) => x.session !== body.session);
      await store.setJSON(who, rec);
      return json({ ok: true, links: pub() });
    }

    if (body.action === 'fetch') {
      const since = body.since && typeof body.since === 'object' ? body.since : {};
      const today = new Date().toISOString().slice(0, 10), psu = psuHeaders(req), accounts: Any[] = [], errors: Any[] = [];
      for (const l of rec.links || []) {
        if (l.validUntil && l.validUntil < new Date().toISOString()) { errors.push({ bank: l.bank, session: l.session, expired: true, error: 'The bank’s permission has run out: connect it again' }); continue; }
        for (const a of l.accounts || []) {
          if (body.only && body.only !== l.session) continue;
          try {
            const from = /^\d{4}-\d{2}-\d{2}$/.test(since[a.key]) ? since[a.key] : new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
            const rows: Any[] = [];
            let cont = '', pages = 0;
            do {
              const r = await eb(`/accounts/${encodeURIComponent(a.uid)}/transactions?date_from=${from}${cont ? '&continuation_key=' + encodeURIComponent(cont) : ''}`, { psu });
              for (const t of r.transactions || []) { const row = txRow(t); if (row) rows.push(row); }
              cont = r.continuation_key || '';
            } while (cont && ++pages < 30);
            let balance = null;
            try { balance = pickBalance((await eb(`/accounts/${encodeURIComponent(a.uid)}/balances`, { psu })).balances); } catch {}
            accounts.push({ ...a, session: l.session, from, to: today, rows, balance });
          } catch (e) {
            const expired = e instanceof BankError && e.status === 410;
            errors.push({ bank: l.bank, session: l.session, account: a.name, expired, error: expired ? 'The bank’s permission has run out: connect it again' : (e as Error).message });
          }
        }
      }
      return json({ accounts, errors });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Something went wrong' }, e instanceof BankError ? e.status : 500);
  }
};

export const config: Config = {
  path: ['/api/bank', '/api/bank/callback'],
};
