// Looks up a car's MOT history and road tax by number plate, for the Cars part of the app.
//
//   GET /api/mot?reg=AB12CDE   (household code in the `X-Household` header)
//   → { setup: false }                      no API keys set yet: the app explains how
//   → { setup: true, reg, mot, ves }        each is the result, { notFound: true },
//                                           { error }, or null if that service isn't set up
//
// MOT history comes from the DVSA MOT history API, road tax from the DVLA Vehicle
// Enquiry Service. Both are free but need keys, kept here as environment variables
// (never sent to phones):
//   MOT_CLIENT_ID, MOT_CLIENT_SECRET, MOT_API_KEY, MOT_TOKEN_URL, optional MOT_SCOPE
//   DVLA_API_KEY
// Only phones in a household that exists may ask, so nobody else can use up the keys.
import { getDeployStore, getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

const env = (k: string) => (process.env[k] || '').trim();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function households(context: Context) {
  const opts = { name: 'households', consistency: 'strong' as const };
  return context.deploy?.context === 'production' ? getStore(opts) : getDeployStore(opts);
}
async function blobKey(code: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return 'h/' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
const day = (s: unknown) => {
  const m = String(s ?? '').match(/(\d{4})[-.](\d{2})[-.](\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
};
const withTimeout = (ms: number) => AbortSignal.timeout(ms);

/* ----- DVSA MOT history ----- */
let token: { value: string; until: number } | null = null;
async function motToken() {
  if (token && Date.now() < token.until) return token.value;
  const res = await fetch(env('MOT_TOKEN_URL'), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env('MOT_CLIENT_ID'), client_secret: env('MOT_CLIENT_SECRET'), scope: env('MOT_SCOPE') || 'https://tapi.dvsa.gov.uk/.default' }),
    signal: withTimeout(10_000),
  });
  if (!res.ok) throw new Error(`couldn’t sign in to the MOT service (${res.status})`);
  const t = await res.json();
  token = { value: t.access_token, until: Date.now() + Math.max(60, (Number(t.expires_in) || 3600) - 120) * 1000 };
  return token.value;
}
async function motLookup(reg: string) {
  const base = env('MOT_API_BASE') || 'https://history.mot.api.gov.uk';
  const ask = async () => fetch(`${base}/v1/trade/vehicles/registration/${reg}`, {
    headers: { authorization: `Bearer ${await motToken()}`, 'x-api-key': env('MOT_API_KEY'), accept: 'application/json' },
    signal: withTimeout(15_000),
  });
  let res = await ask();
  if (res.status === 401) { token = null; res = await ask(); }
  if (res.status === 404) return { notFound: true };
  if (!res.ok) throw new Error(`the MOT service said ${res.status}`);
  const v = await res.json();
  const tests = (v.motTests || []).map((t: any) => ({
    id: String(t.motTestNumber || t.completedDate || ''),
    date: day(t.completedDate),
    result: /pass/i.test(t.testResult || '') ? 'PASS' : 'FAIL',
    miles: parseInt(String(t.odometerValue ?? '').replace(/\D/g, ''), 10) || 0,
    unit: /km/i.test(t.odometerUnit || '') ? 'km' : 'mi',
    expiry: day(t.expiryDate),
    items: (t.defects || []).filter((d: any) => d && d.text).map((d: any) => ({
      type: d.dangerous ? 'DANGEROUS' : String(d.type || 'ADVISORY').toUpperCase(),
      text: String(d.text).trim(),
    })),
  }));
  return { make: v.make || '', model: v.model || '', colour: v.primaryColour || '', fuel: v.fuelType || '', firstUsed: day(v.firstUsedDate), motDue: day(v.motTestDueDate), tests };
}

/* ----- DVLA Vehicle Enquiry Service ----- */
async function vesLookup(reg: string) {
  const base = env('DVLA_API_BASE') || 'https://driver-vehicle-licensing.api.gov.uk';
  const res = await fetch(`${base}/vehicle-enquiry/v1/vehicles`, {
    method: 'POST',
    headers: { 'x-api-key': env('DVLA_API_KEY'), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ registrationNumber: reg }),
    signal: withTimeout(15_000),
  });
  if (res.status === 404) return { notFound: true };
  if (!res.ok) throw new Error(`the DVLA said ${res.status}`);
  const v = await res.json();
  return { taxStatus: v.taxStatus || '', taxDue: day(v.taxDueDate), motStatus: v.motStatus || '', motExpiry: day(v.motExpiryDate), make: v.make || '', colour: v.colour || '', year: v.yearOfManufacture || null, fuel: v.fuelType || '' };
}

export default async (req: Request, context: Context) => {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const code = (req.headers.get('x-household') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return json({ error: 'Turn on sharing first' }, 400);
  const meta = await households(context).getMetadata(await blobKey(code));
  if (!meta) return json({ error: 'Turn on sharing first' }, 403);

  const reg = (new URL(req.url).searchParams.get('reg') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{2,8}$/.test(reg)) return json({ error: 'That doesn’t look like a number plate' }, 400);

  const haveMot = ['MOT_CLIENT_ID', 'MOT_CLIENT_SECRET', 'MOT_API_KEY', 'MOT_TOKEN_URL'].every(k => env(k));
  const haveVes = !!env('DVLA_API_KEY');
  if (!haveMot && !haveVes) return json({ setup: false });

  const safe = (p: Promise<unknown>) => p.catch((e: Error) => ({ error: e.name === 'TimeoutError' ? 'it took too long to answer' : e.message || 'it didn’t answer' }));
  const [mot, ves] = await Promise.all([haveMot ? safe(motLookup(reg)) : null, haveVes ? safe(vesLookup(reg)) : null]);
  return json({ setup: true, reg, mot, ves });
};

export const config: Config = {
  path: '/api/mot',
};
