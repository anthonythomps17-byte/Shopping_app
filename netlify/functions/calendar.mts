// A live calendar for the household: phones and Google Calendar subscribe to a private
// link, and it always shows the latest birthdays, renewals, car dates and (if wanted)
// planned meals. See netlify/shared/ics.mts for what's in it.
//
//   POST   /api/calendar { meals, fresh }  → { token, meals }  make the link (or change it; fresh: a new one, and the old one stops working)
//   DELETE /api/calendar                   → { ok }             stop the link
//   GET    /api/calendar?k=TOKEN           → the calendar (text/calendar)
//
// POST and DELETE need the household code in `X-Household`. The link has its own random
// token instead of the household code, because calendar apps keep links in their own
// clouds: someone who sees it can read the dates, but can't change anything or read the
// lists. The token is stored under a hash, with the hash of the household code.
import type { Config, Context } from '@netlify/functions';
import { getDeployStore, getStore } from '@netlify/blobs';
import { householdIcs } from '../shared/ics.mts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const hex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), b => b.toString(16).padStart(2, '0')).join('');
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => ABC[b & 31]).join('');

export default async (req: Request, context: Context) => {
  const production = context.deploy?.context === 'production';
  const pick = (name: string) => production ? getStore({ name, consistency: 'strong' }) : getDeployStore({ name, consistency: 'strong' });
  const cal = pick('calendar'), homes = pick('households');

  if (req.method === 'GET') {
    const k = (new URL(req.url).searchParams.get('k') || '').toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{24}$/.test(k)) return new Response('Not found', { status: 404 });
    const rec = await cal.get('t/' + await hex(k), { type: 'json' }) as { house: string; meals: boolean } | null;
    const data = rec && await homes.get(rec.house, { type: 'json' });
    if (!rec || !data) return new Response('Not found', { status: 404 });
    return new Response(householdIcs(data as Record<string, unknown>, { meals: !!rec.meals }), {
      headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="family.ics"', 'cache-control': 'private, max-age=900' },
    });
  }

  const code = (req.headers.get('x-household') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return json({ error: 'Turn on sharing first: the calendar comes from your household’s shared data' }, 400);
  const house = 'h/' + await hex(code);
  if (!await homes.getMetadata(house)) return json({ error: 'No household has that code' }, 403);
  const mine = 'h/' + await hex('calendar:' + house);
  const have = await cal.get(mine, { type: 'json' }) as { token: string } | null;

  if (req.method === 'DELETE') {
    if (have) { await cal.delete('t/' + await hex(have.token)); await cal.delete(mine); }
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let body: Record<string, unknown> = {};
  try { const t = await req.text(); body = t ? JSON.parse(t) : {}; } catch { return json({ error: 'That isn’t JSON' }, 400); }
  const meals = body.meals === true;
  let token = have && !body.fresh ? have.token : '';
  if (!token) {
    if (have) await cal.delete('t/' + await hex(have.token));
    token = newToken();
  }
  await cal.setJSON('t/' + await hex(token), { house, meals, at: Date.now() });
  await cal.setJSON(mine, { token });
  return json({ token, meals });
};

export const config: Config = {
  path: '/api/calendar',
};
