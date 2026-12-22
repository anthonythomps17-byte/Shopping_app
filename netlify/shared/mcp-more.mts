// The MCP server's tools for the rest of the app: an overview, Family (birthdays, gift
// ideas, renewals), Cars, Pocket money, the meal plan and a read-only look at Wealth.
// netlify/functions/mcp.mts has the shopping list and recipe tools, and hands any other
// tool name to callMoreTool here.
//
// Everything is read and written exactly as the app keeps it (public/index.html,
// cars.js, family.js), so a change made here shows up on the phones as if it had been
// made on one. Ticks made here count as a parent's, so they don't need an OK.
import { ukNow, nextMd } from './reminders.mts';
import { PK_ALL, pkWeek, pkStats } from './pocket.mts';

type Any = Record<string, any>;
export class MoreToolError extends Error {}
const fail = (m: string): never => { throw new MoreToolError(m); };

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const capFirst = (s: unknown) => { const t = String(s ?? '').trim().replace(/\s+/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : t; };
const r2 = (n: number) => Math.round(n * 100) / 100;
// a real date: 2026-02-30 isn't one
const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s;
const dayNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const daysTo = (from: string, to: string) => Math.round(dayNum(to) - dayNum(from));
const addDays = (iso: string, n: number) => new Date((dayNum(iso) + n) * 864e5).toISOString().slice(0, 10);
const mondayOf = (iso: string) => addDays(iso, -((new Date(dayNum(iso) * 864e5).getUTCDay() + 6) % 7));
const addMonths = (iso: string, n: number) => {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
};
const today = () => ukNow(new Date()).date;
const str = (a: Any, k: string) => typeof a[k] === 'string' ? a[k].trim() : '';
const need = (a: Any, k: string) => str(a, k) || fail(`${k} is required.`);
const money = (a: Any, k: string): number | undefined => {
  if (a[k] === undefined || a[k] === null) return undefined;
  const n = Number(a[k]);
  return Number.isFinite(n) && n >= 0 && n < 1e7 ? r2(n) : fail(`${k} must be an amount in pounds, like 12.50.`);
};
const dateArg = (a: Any, k: string, dflt?: string) => {
  const v = str(a, k);
  if (!v) return dflt ?? fail(`${k} is required (YYYY-MM-DD).`);
  return isIso(v) ? v : fail(`${k} must be a date like 2026-04-16.`);
};
// "MM-DD" or "YYYY-MM-DD" → day-and-month, and the year if given
function mdArg(v: string) {
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m && isIso(v)) return { md: `${m[2]}-${m[3]}`, year: +m[1] };
  m = v.match(/^(\d{2})-(\d{2})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= new Date(Date.UTC(2024, +m[1], 0)).getUTCDate()) return { md: v, year: null };
  return fail('Dates of birth and yearly dates are YYYY-MM-DD, or MM-DD if the year isn’t known.');
}
const S = { obj: { type: 'object' } as Any, str: (d: string) => ({ type: 'string', description: d }), num: (d: string) => ({ type: 'number', description: d }), bool: (d: string) => ({ type: 'boolean', description: d }) };
const tool = (name: string, description: string, properties: Any = {}, required: string[] = []) =>
  ({ name, description, inputSchema: { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false } });

/* ---------- Family ---------- */
const FAM_KINDS: Record<string, [string, number]> = {
  passport: ['Passport', 120], licence: ['Driving licence', 120], home: ['Home insurance', 12], boiler: ['Boiler service', 12], broadband: ['Broadband', 12],
  phone: ['Phone contract', 24], tv: ['TV licence', 12], energy: ['Energy deal', 12], sub: ['Subscription', 12], pet: ['Pet insurance', 12], life: ['Life insurance', 12], other: ['Something else', 12],
};
const EVERY = [0, 1, 3, 6, 12, 24, 36, 60, 120];
function fam(data: Any) {
  if (!data.family || typeof data.family !== 'object') data.family = {};
  const f = data.family;
  for (const k of ['people', 'dates', 'renew']) if (!Array.isArray(f[k])) f[k] = [];
  for (const p of f.people) if (!Array.isArray(p.ideas)) p.ideas = [];
  for (const r of f.renew) if (!Array.isArray(r.hist)) r.hist = [];
  return f as { people: Any[]; dates: Any[]; renew: Any[] };
}
function findIn(list: Any[], a: Any, idKey: string, nameKey: string, what: string, field = 'name') {
  const id = str(a, idKey), name = str(a, nameKey);
  const hit = id ? list.find(x => x.id === id) : name ? list.find(x => norm(x[field]) === norm(name)) : null;
  return hit || fail(id || name ? `No ${what} ${id ? 'with id ' + id : 'called “' + name + '”'}.` : `Give ${idKey} or ${nameKey}.`);
}
const pubPerson = (p: Any, t: string) => {
  const on = p.bday ? nextMd(p.bday, t) : '';
  return { id: p.id, name: p.name, relationship: p.rel || '', birthday: p.bday ? (p.year ? `${p.year}-${p.bday}` : p.bday) : '',
    nextBirthday: on || null, daysUntil: on ? daysTo(t, on) : null, turns: on && p.year ? +on.slice(0, 4) - p.year : null,
    giftBudget: p.budget || 0, note: p.note || '',
    giftIdeas: p.ideas.map((i: Any) => ({ id: i.id, text: i.text, price: i.price || 0, boughtYear: i.got || null })) };
};
const pubDate = (d: Any, t: string) => { const on = d.md ? nextMd(d.md, t) : ''; return { id: d.id, name: d.name, date: d.year ? `${d.year}-${d.md}` : d.md, next: on || null, daysUntil: on ? daysTo(t, on) : null, note: d.note || '' }; };
const pubRenew = (r: Any, t: string) => ({ id: r.id, name: r.name, kind: r.kind, due: r.date || null, daysUntil: r.date ? daysTo(t, r.date) : null,
  everyMonths: r.every ?? 12, cost: r.cost || 0, who: r.who || '', note: r.note || '', renewed: r.hist.map((h: Any) => ({ date: h.date, cost: h.cost || 0 })) });

/* ---------- Cars ---------- */
const CAR_DUES: Record<string, string> = { mot: 'MOT', service: 'Service', tax: 'Road tax', ins: 'Insurance', cover: 'Breakdown cover' };
const regOf = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function cars(data: Any) { if (!Array.isArray(data.cars)) data.cars = []; return data.cars as Any[]; }
function findCar(data: Any, a: Any) {
  const list = cars(data), ref = str(a, 'car');
  if (!list.length) fail('There are no cars yet. Add one in the app first.');
  if (!ref) return list.length === 1 ? list[0] : fail(`Say which car: ${list.map(c => c.name || c.reg).join(', ')}.`);
  return list.find(c => c.id === ref || norm(c.name) === norm(ref) || (c.reg && regOf(c.reg) === regOf(ref))) || fail(`No car “${ref}”.`);
}
const fixCar = (c: Any) => { for (const k of ['jobs', 'log', 'miles', 'mots']) if (!Array.isArray(c[k])) c[k] = []; if (!c.dues || typeof c.dues !== 'object') c.dues = {}; for (const k of Object.keys(CAR_DUES)) c.dues[k] = { date: '', note: '', none: false, ...(c.dues[k] || {}) }; return c; };
const latestMiles = (c: Any) => c.miles.slice().sort((x: Any, y: Any) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.miles - y.miles).pop() || null;
// As carCosts in public/cars.js: fuel worked out from the miles driven in the last year, plus costs in the work history
const FUELS: Record<string, [number, string]> = { petrol: [1.35, 'litre'], diesel: [1.42, 'litre'], hybrid: [1.35, 'litre'], electric: [0.25, 'kWh'] };
function carCosts(c: Any, t: string) {
  const from = addDays(t, -365), rs = c.miles.slice().sort((x: Any, y: Any) => x.date.localeCompare(y.date) || x.miles - y.miles);
  let start: Any = null; const end = rs[rs.length - 1] || null;
  if (rs.length >= 2) {
    const before = rs.filter((r: Any) => r.date <= from).pop(), after = rs.find((r: Any) => r.date > from);
    if (before && after) { const span = dayNum(after.date) - dayNum(before.date), part = span ? (dayNum(from) - dayNum(before.date)) / span : 0; start = { date: from, miles: Math.round(before.miles + (after.miles - before.miles) * part) }; }
    else start = before || rs[0];
    if (start.date === end.date || end.miles <= start.miles) start = null;
  }
  const miles = start ? end.miles - start.miles : 0, since = start ? start.date : from, f = FUELS[c.fuel], price = c.fuelPrice || (f ? f[0] : 0);
  const fuel = miles && c.mpg && f ? (f[1] === 'kWh' ? miles / c.mpg * price : miles / c.mpg * 4.54609 * price) : 0;
  const logs = c.log.filter((e: Any) => e.date >= since && e.cost);
  const jobs = logs.filter((e: Any) => e.kind !== 'renew').reduce((x: number, e: Any) => x + e.cost, 0), renew = logs.filter((e: Any) => e.kind === 'renew').reduce((x: number, e: Any) => x + e.cost, 0);
  return { since, miles, fuelEstimate: r2(fuel), fuelPrice: price, mpg: c.mpg || null, jobsAndRepairs: r2(jobs), renewals: r2(renew), total: r2(fuel + jobs + renew),
    perMile: miles && fuel ? r2((fuel + jobs + renew) / miles) : null, ...(c.fuel === 'electric' ? { fuelIs: 'charging, from miles per kWh and £ per kWh' } : {}), ...(miles && !fuel ? { note: c.fuel === 'electric' ? 'Set the car’s miles per kWh to estimate charging.' : 'Set the car’s fuel and MPG to estimate fuel.' } : {}) };
}
const pubCar = (c: Any, t: string) => {
  fixCar(c);
  const last = c.mots.slice().sort((x: Any, y: Any) => (y.date || '').localeCompare(x.date || ''))[0];
  return { id: c.id, name: c.name || '', reg: c.reg || '', fuel: c.fuel || '', mpg: c.mpg || null, runningCosts: carCosts(c, t),
    dates: Object.fromEntries(Object.entries(CAR_DUES).map(([k, label]) => [k, { label, date: c.dues[k].date || null, daysUntil: c.dues[k].date ? daysTo(t, c.dues[k].date) : null, note: c.dues[k].note || '', notCovered: !!c.dues[k].none }])),
    jobs: c.jobs.map((j: Any) => ({ id: j.id, title: j.title, where: j.spot || '', note: j.note || '', fromMot: j.kind || null })),
    mileage: latestMiles(c) ? { miles: latestMiles(c).miles, date: latestMiles(c).date } : null,
    lastMot: last ? { date: last.date, result: last.result, miles: last.miles, expiry: last.expiry || null, items: (last.items || []).map((i: Any) => ({ type: i.type, text: i.text })) } : null,
    recentWork: c.log.slice().sort((x: Any, y: Any) => (y.date || '').localeCompare(x.date || '')).slice(0, 10).map((e: Any) => ({ date: e.date, text: e.text, cost: e.cost || 0, miles: e.miles || 0 })) };
};
const SPOT_WORDS: [RegExp, string][] = [[/tyre|wheel/i, 'wheels'], [/brake/i, 'wheels'], [/windscreen|wiper|screen/i, 'screen'], [/engine|oil|bonnet|coolant|belt/i, 'bonnet'], [/dash|air ?con|warning light/i, 'dash'], [/boot/i, 'boot'], [/bumper|headlight|front light/i, 'front'], [/rear light|exhaust/i, 'rear'], [/body|paint|dent|scratch|rust/i, 'body']];
const SPOTS = new Set(['front', 'bonnet', 'screen', 'dash', 'seat-d', 'seat-p', 'rear-d', 'rear-p', 'boot', 'rear', 'wh-fd', 'wh-fp', 'wh-rd', 'wh-rp', 'wheels', 'body', 'all']);

/* ---------- Pocket money (as public/index.html works it out) ---------- */
function pocket(data: Any) {
  const P = data.pocket;
  if (!P || typeof P !== 'object' || !Array.isArray(P.chores)) fail('Pocket money isn’t set up yet. Set it up in the app first.');
  P.weeks = P.weeks && typeof P.weeks === 'object' ? P.weeks : {};
  P.paid = Array.isArray(P.paid) ? P.paid : [];
  P.iou = Array.isArray(P.iou) ? P.iou : [];
  return P as Any;
}
// As pkSplit in public/index.html: what finished weeks (up to last Sunday) earned and
// isn't paid yet, and this week so far (IOUs come off the week they were given in)
function pkSplit(P: Any, t: string) {
  const m0 = mondayOf(t), wk = (at: number) => mondayOf(ukNow(new Date(at)).date);
  let past = 0, now = 0;
  for (const m of Object.keys(P.weeks)) { const e = pkStats(P, pkWeek(P, m), m, t).earned; if (m < m0) past += e; else now += e; }
  const paid = P.paid.reduce((s: number, x: Any) => s + (x.amt || 0), 0);
  const iouPast = P.iou.filter((x: Any) => wk(x.at) < m0).reduce((s: number, x: Any) => s + (x.amt || 0), 0);
  const iouNow = P.iou.reduce((s: number, x: Any) => s + (x.amt || 0), 0) - iouPast;
  let ready = r2(past - paid - iouPast), week = r2(now - iouNow);
  if (ready < 0) { week = r2(week + ready); ready = 0; }
  return { ready, week, lastSunday: addDays(m0, -1) };
}
function findChore(P: Any, w: Any, a: Any) {
  const ref = need(a, 'chore');
  return w.chores.find((c: Any) => c.id === ref || norm(c.name) === norm(ref)) || fail(`No chore “${ref}”. The chores are: ${w.chores.map((c: Any) => c.name).join(', ')}.`);
}

/* ---------- Receipts ---------- */
// A receipt is kept as a shop in the household's history (`trips`, as the app's
// Finish shop saves one), with real prices and which things weren't on the list.
const mkey = (s: unknown) => norm(s).replace(/oes$/, 'o').replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
const words = (s: unknown) => norm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean).map(mkey);
// "milk" on the list matches "Semi-skimmed milk" on the receipt: every word of the list's name is in it
function sameThing(listName: string, bought: string) {
  if (mkey(listName) === mkey(bought)) return true;
  const want = words(listName), have = new Set(words(bought));
  return want.length > 0 && want.every(w => have.has(w));
}
const AISLES = ['fruitveg', 'bakery', 'meat', 'dairy', 'chilled', 'cupboard', 'frozen', 'drinks', 'snacks', 'household', 'personal', 'pets', 'other'];
const TAG_HINT = 'treat, junk, sugary, alcohol, takeaway, ready-meal, healthy, fresh, essential, household, toiletries, kids';
const ukDay = (ms: number) => ukNow(new Date(ms)).date;
const tripsOf = (d: Any): Any[] => Array.isArray(d.trips) ? d.trips : (d.trips = []);
const pubTrip = (t: Any) => ({ id: t.id, date: ukDay(t.at), shop: t.shop || t.list, fromReceipt: !!t.receipt, total: t.total ?? r2(t.items.reduce((a: number, i: Any) => a + (i.price ?? i.est ?? 0), 0)),
  unplannedTotal: r2(t.items.filter((i: Any) => i.unplanned).reduce((a: number, i: Any) => a + (i.price || 0), 0)),
  items: t.items.map((i: Any) => ({ name: i.name, qty: i.qty || '', price: i.price ?? null, aisle: i.cat || 'other', tags: i.tags || [], onList: !i.unplanned, ...(i.for ? { forListItem: i.for } : {}) })) });

/* ---------- Wealth (read only, from its own record under a code made from the household one) ---------- */
const WEALTH_GROUPS: Record<string, string> = { cash: 'Cash & savings', investment: 'Investments', pension: 'Pension', property: 'Property', other: 'Other assets', mortgage: 'Mortgage', card: 'Credit card', loan: 'Loan / other debt' };
const DEBT = new Set(['mortgage', 'card', 'loan']);

export const MORE_TOOLS = [
  tool('get_overview', 'Everything at a glance: what’s left on the shopping list, today’s meals, today’s chores and the pocket money pot, ticks waiting for an OK, car dates and jobs, and birthdays and renewals coming up in the next 30 days.'),
  // Family
  tool('get_family', 'Birthdays (with each person’s gift ideas), other yearly dates such as anniversaries, and renewals (passports, home insurance, contracts…), with how many days until each.'),
  tool('add_person', 'Add a person with their birthday to Family.', { name: S.str('Name, e.g. Mum.'), birthday: S.str('YYYY-MM-DD, or MM-DD if the year isn’t known. Optional.'), relationship: S.str('Who they are, e.g. Nan. Optional.'), gift_budget: S.num('Gift budget in pounds. Optional.'), note: S.str('Note, e.g. sizes or likes. Optional.') }, ['name']),
  tool('update_person', 'Change a person’s details. Give person_id or name; only the fields given change.', { person_id: S.str('Id of the person.'), name: S.str('Current name.'), new_name: S.str('New name.'), birthday: S.str('YYYY-MM-DD or MM-DD.'), relationship: S.str('Who they are.'), gift_budget: S.num('Gift budget in pounds.'), note: S.str('Note.') }),
  tool('add_gift_idea', 'Save a gift idea for a person.', { person_id: S.str('Id of the person.'), name: S.str('Name of the person.'), idea: S.str('The idea.'), price: S.num('Price in pounds. Optional.') }, ['idea']),
  tool('mark_gift_bought', 'Mark a gift idea as bought (this year), or not bought.', { person_id: S.str('Id of the person.'), name: S.str('Name of the person.'), idea_id: S.str('Id of the idea.'), bought: S.bool('True (default) for bought, false to undo.') }, ['idea_id']),
  tool('add_family_date', 'Add a yearly date that isn’t a birthday, e.g. a wedding anniversary.', { name: S.str('What it is.'), date: S.str('YYYY-MM-DD (the year it started) or MM-DD.'), note: S.str('Optional.') }, ['name', 'date']),
  tool('add_renewal', 'Add something that needs renewing: a passport, driving licence, home insurance, boiler service, broadband or phone contract, TV licence, subscription…', { name: S.str('Name, e.g. Home insurance.'), kind: { type: 'string', enum: Object.keys(FAM_KINDS), description: 'What sort it is. Sets how often it comes round unless every_months is given.' }, due: S.str('Due, end or expiry date, YYYY-MM-DD.'), every_months: { type: 'number', enum: EVERY, description: 'How often it comes round in months (0 = once).' }, cost: S.num('Cost each time in pounds. Optional.'), who: S.str('Whose it is or who it’s with. Optional.'), note: S.str('Optional.') }, ['name']),
  tool('update_renewal', 'Change a renewal, or mark it renewed (moves the due date on by its period and keeps a note of the cost). Give renewal_id or name.', { renewal_id: S.str('Id of the renewal.'), name: S.str('Name of the renewal.'), due: S.str('New due date, YYYY-MM-DD.'), cost: S.num('Cost in pounds.'), who: S.str('Whose or who with.'), note: S.str('Note.'), renewed: S.bool('True to mark it renewed today.') }),
  tool('remove_family_item', 'Remove a person, a yearly date, a renewal or a gift idea from Family.', { type: { type: 'string', enum: ['person', 'date', 'renewal', 'gift_idea'] }, id: S.str('Its id.'), person_id: S.str('For a gift idea: the person’s id.') }, ['type', 'id']),
  // Cars
  tool('get_cars', 'The family’s cars: MOT, service, tax, insurance and breakdown cover dates, jobs to do, latest mileage, the last MOT’s advisories and recent work.'),
  tool('add_car_job', 'Add a job that needs doing to a car.', { car: S.str('Car name, number plate or id. Optional if there’s one car.'), title: S.str('What needs doing.'), where: { type: 'string', enum: [...SPOTS], description: 'Part of the car. Optional; guessed from the title.' }, note: S.str('Optional.') }, ['title']),
  tool('complete_car_job', 'Mark a car job done; it goes into the car’s work history.', { car: S.str('Car name, plate or id.'), job_id: S.str('Id of the job.'), date: S.str('YYYY-MM-DD, default today.'), cost: S.num('Cost in pounds. Optional.'), miles: S.num('Mileage. Optional.') }, ['job_id']),
  tool('set_car_date', 'Set when a car’s MOT, service, road tax, insurance or breakdown cover is due.', { car: S.str('Car name, plate or id.'), which: { type: 'string', enum: Object.keys(CAR_DUES) }, date: S.str('YYYY-MM-DD.'), note: S.str('Optional, e.g. insurer.') }, ['which', 'date']),
  tool('set_car_fuel', 'Set a car’s fuel, its MPG (miles per kWh for an electric car such as the family’s Nissan Leaf) and the price per litre (per kWh for electric), for estimating what it costs to run.', { car: S.str('Car name, plate or id.'), fuel: { type: 'string', enum: Object.keys(FUELS) }, mpg: S.num('Miles per gallon, or miles per kWh if electric.'), price: S.num('£ per litre, or per kWh if electric. Optional.') }),
  tool('log_car_mileage', 'Log a car’s mileage.', { car: S.str('Car name, plate or id.'), miles: S.num('Miles on the clock.'), date: S.str('YYYY-MM-DD, default today.') }, ['miles']),
  // Pocket money
  tool('get_pocket_money', 'Pocket money: the chores, this week day by day (done, waiting for OK, missed, to do), what’s been earned, the pot, IOUs and payouts.'),
  tool('tick_chore', 'Tick (or untick) a chore for a day. Ticks made here count as a parent’s, so they don’t need an OK.', { chore: S.str('Chore name or id.'), date: S.str('YYYY-MM-DD, default today.'), done: S.bool('True (default) to tick, false to untick.') }, ['chore']),
  tool('check_ticks', 'OK the ticks made on the child’s phone (the money then goes in the pot), or send them back as not done. Without date and chore, it does all of them.', { approve: S.bool('True to OK, false to send back.'), date: S.str('Only this day, YYYY-MM-DD. Optional.'), chore: S.str('Only this chore. Optional.') }, ['approve']),
  tool('add_iou', 'Record money given early (e.g. £2 for Roblox); it comes off the pot.', { amount: S.num('Amount in pounds.'), note: S.str('What it was for. Optional.') }, ['amount']),
  tool('pay_out', 'Record pocket money paid out of the pot: an amount, or up_to_last_week to pay everything finished weeks earned (up to last Sunday) that hasn’t been paid.', { amount: S.num('Amount in pounds.'), up_to_last_week: S.bool('Pay what’s owed up to last Sunday.') }),
  // Meals
  tool('get_meal_plan', 'Meals planned between two dates (default this week and next).', { from: S.str('YYYY-MM-DD. Optional.'), to: S.str('YYYY-MM-DD. Optional.') }),
  tool('plan_meal', 'Plan a meal for a day, from a saved recipe (recipe_id or recipe title) or just a name. Doesn’t add anything to the shopping list. Some meals last more than one night: the nights after show as leftovers.', { date: S.str('YYYY-MM-DD.'), recipe_id: S.str('Id of a saved recipe.'), title: S.str('Recipe title, or the meal’s name.'), serves: S.num('How many. Optional.'), nights: S.num('How many nights it lasts, 1 to 3. Optional; defaults to what the recipe usually lasts.') }, ['date']),
  tool('move_meal', 'Move a planned meal to another day, or change how many nights it lasts. With swap (the default), a meal already on that day moves to this one’s old day. With push_back, this meal and every meal after it (not yet cooked) move one day later instead.', { meal_id: S.str('Id of the meal.'), date: S.str('New day, YYYY-MM-DD.'), swap: S.bool('Swap with what’s on that day. Default true.'), nights: S.num('How many nights it lasts, 1 to 3.'), push_back: S.bool('Move this and every later meal back a day.') }, ['meal_id']),
  tool('remove_meal', 'Take a meal off the plan.', { meal_id: S.str('Id of the meal.') }, ['meal_id']),
  // Receipts
  tool('record_receipt', `Record a shopping receipt (read it from the photo first). Each item's price is kept so the app's cost estimates get more accurate, each is checked against the shopping list, and the receipt is saved to the shopping history. Things that were on the list are taken off it (as bought); the answer says what was bought that wasn't on the list, and what's still on the list. If a shop was already finished in the app that day, the receipt fills it in with the real prices instead of making a second one. Give plain item names ("Semi-skimmed milk 4 pints", not "TSCO SS MLK 2.272L"), and tag items so questions like "what treats did we buy this month" can be answered later.`, {
    shop: S.str('Shop name, e.g. Tesco.'), date: S.str('Date on the receipt, YYYY-MM-DD. Default today.'), total: S.num('The receipt total in pounds, after any savings. Optional.'),
    items: { type: 'array', description: 'One per line on the receipt. Savings/discounts as their own line with a negative price.', items: { type: 'object', properties: {
      name: S.str('Plain item name.'), price: S.num('What that line cost in pounds (negative for a saving).'), qty: S.str('How many or how much, e.g. 2 or 500g. Optional.'),
      aisle: { type: 'string', enum: AISLES, description: 'Which aisle it belongs in.' },
      tags: { type: 'array', items: { type: 'string' }, description: `A few lowercase words, e.g. ${TAG_HINT}.` } }, required: ['name', 'price'], additionalProperties: false } },
    take_off_list: S.bool('Take things that were bought off the shopping list. Default true.') }, ['items']),
  tool('get_purchases', 'What was bought between two dates, from receipts and finished shops: each item with its price, shop, tags and whether it was on the list, with totals by tag, aisle and shop. Default: this month so far. Filter by tag (e.g. treat), only things that weren’t on the list, a shop, or words in the name.', {
    from: S.str('YYYY-MM-DD. Default the 1st of this month.'), to: S.str('YYYY-MM-DD. Default today.'), tag: S.str('Only items with this tag. Optional.'), not_on_list: S.bool('Only things that weren’t on the list. Optional.'),
    shop: S.str('Only this shop. Optional.'), search: S.str('Only items whose name has these words. Optional.') }),
  tool('remove_receipt', 'Remove a recorded receipt or finished shop from the history, by its id from get_purchases.', { id: S.str('Its id.') }, ['id']),
  // Wealth
  tool('get_wealth', 'A read-only summary of Wealth: net worth from the latest snapshot and how it has changed, each account’s value, goals, and this month’s spending against the budget.'),
  tool('add_spend', 'Add a spend to Wealth under an existing budget category (by name, e.g. Christmas), as if entered in the app. Returns the spend and that category’s total for the month. An identical spend (same date, amount, category and note) is returned instead of duplicated.', {
    amount: S.num('Amount in pounds.'), category: S.str('Existing budget category name, e.g. Christmas.'),
    note: S.str('What it was, e.g. Sainsbury’s Wigan. Optional.'), date: S.str('YYYY-MM-DD, default today.') }, ['amount', 'category']),
];

export type Io = { load: () => Promise<{ rev: number; data: Any }>; update: (f: (d: Any) => unknown) => Promise<{ rev: number; result: unknown }>; loadWealth: () => Promise<Any | null>; updateWealth: (f: (d: Any) => unknown) => Promise<{ rev: number; result: unknown }> };

export async function callMoreTool(name: string, a: Any, io: Io): Promise<unknown> {
  const t = today();
  const write = async (f: (d: Any) => unknown) => { const { rev, result } = await io.update(f); return { rev, ...(result as Any) }; };

  switch (name) {
    case 'get_overview': {
      const { rev, data } = await io.load();
      const list = Array.isArray(data.lists) && data.lists[0];
      const out: Any = { rev, today: t };
      if (list) out.shopping = { list: list.name, toGet: list.items.filter((i: Any) => !i.done).map((i: Any) => i.name) };
      out.mealsToday = (Array.isArray(data.meals) ? data.meals : []).filter((m: Any) => m.date === t).map((m: Any) => m.title);
      if (data.pocket && Array.isArray(data.pocket.chores)) {
        const P = pocket(data), m = mondayOf(t), w = pkWeek(P, m), st = pkStats(P, w, m, t), d = daysTo(m, t);
        let owed = 0;
        for (const [wm, ww] of Object.entries(P.weeks)) owed += pkStats(P, pkWeek(P, wm), wm, t).earned;
        owed -= P.paid.reduce((s: number, x: Any) => s + (x.amt || 0), 0) + P.iou.reduce((s: number, x: Any) => s + (x.amt || 0), 0);
        out.pocketMoney = { child: P.name || '', today: st.days[d].cs.map((c: Any, i: number) => ({ chore: c.name, status: st.days[d].marks[i] })), earnedThisWeek: st.earned, pot: r2(owed),
          waitingForOk: Object.values(P.weeks).reduce((n: number, ww: Any) => n + Object.keys(ww.ticks || {}).filter(k => ww.ticks[k] && !(ww.ok || {})[k] && !(ww.no || {})[k]).length, 0) };
      }
      out.cars = cars(data).map(c => { const p = pubCar(c, t); return { car: p.name || p.reg, due: Object.values(p.dates).filter((x: Any) => x.date && x.daysUntil <= 30 && !x.notCovered).map((x: Any) => `${x.label} ${x.daysUntil < 0 ? `${-x.daysUntil} days late` : `in ${x.daysUntil} days`} (${x.date})`), jobs: p.jobs.map((j: Any) => j.title) }; });
      const f = fam(data);
      out.comingUp = [...f.people.map(p => pubPerson(p, t)).filter(p => p.daysUntil !== null && p.daysUntil <= 30).map(p => ({ what: `${p.name}’s birthday${p.turns ? ` (${p.turns})` : ''}`, date: p.nextBirthday, daysUntil: p.daysUntil })),
        ...f.dates.map(d => pubDate(d, t)).filter(d => d.daysUntil !== null && d.daysUntil <= 30).map(d => ({ what: d.name, date: d.next, daysUntil: d.daysUntil })),
        ...f.renew.map(r => pubRenew(r, t)).filter(r => r.daysUntil !== null && r.daysUntil <= 30).map(r => ({ what: `${r.name} renewal`, date: r.due, daysUntil: r.daysUntil }))].sort((x, y) => x.daysUntil - y.daysUntil);
      return out;
    }

    case 'get_family': {
      const { rev, data } = await io.load(), f = fam(data);
      return { rev, today: t, people: f.people.map(p => pubPerson(p, t)), dates: f.dates.map(d => pubDate(d, t)), renewals: f.renew.map(r => pubRenew(r, t)) };
    }
    case 'add_person': {
      const nm = capFirst(need(a, 'name')), bd = str(a, 'birthday') ? mdArg(str(a, 'birthday')) : { md: '', year: null }, budget = money(a, 'gift_budget');
      return write(d => {
        const f = fam(d);
        const have = f.people.find(p => norm(p.name) === norm(nm));
        if (have) return { person: pubPerson(have, t), alreadyThere: true };
        const p = { id: uid(), name: nm, rel: str(a, 'relationship'), bday: bd.md, year: bd.year, budget: budget || 0, note: str(a, 'note'), ideas: [], added: Date.now() };
        f.people.push(p);
        return { person: pubPerson(p, t), alreadyThere: false };
      });
    }
    case 'update_person': return write(d => {
      const p = findIn(fam(d).people, a, 'person_id', 'name', 'person');
      if (str(a, 'new_name')) p.name = capFirst(str(a, 'new_name'));
      if (str(a, 'birthday')) { const bd = mdArg(str(a, 'birthday')); p.bday = bd.md; p.year = bd.year; }
      if (a.relationship !== undefined) p.rel = str(a, 'relationship');
      if (a.note !== undefined) p.note = str(a, 'note');
      const b = money(a, 'gift_budget'); if (b !== undefined) p.budget = b;
      return { person: pubPerson(p, t) };
    });
    case 'add_gift_idea': {
      const text = capFirst(need(a, 'idea')), price = money(a, 'price');
      return write(d => {
        const p = findIn(fam(d).people, a, 'person_id', 'name', 'person');
        const have = p.ideas.find((i: Any) => !i.got && norm(i.text) === norm(text));
        if (have) return { person: pubPerson(p, t), alreadyThere: true };
        p.ideas.push({ id: uid(), text, price: price || 0, got: null, added: Date.now() });
        return { person: pubPerson(p, t), alreadyThere: false };
      });
    }
    case 'mark_gift_bought': return write(d => {
      const p = findIn(fam(d).people, a, 'person_id', 'name', 'person');
      const i = p.ideas.find((x: Any) => x.id === need(a, 'idea_id')) || fail('No gift idea with that id for that person.');
      i.got = a.bought === false ? null : +t.slice(0, 4);
      return { person: pubPerson(p, t) };
    });
    case 'add_family_date': {
      const nm = capFirst(need(a, 'name')), md = mdArg(need(a, 'date'));
      return write(d => { const x = { id: uid(), name: nm, md: md.md, year: md.year, note: str(a, 'note') }; fam(d).dates.push(x); return { date: pubDate(x, t) }; });
    }
    case 'add_renewal': {
      const nm = capFirst(need(a, 'name')), kind = FAM_KINDS[str(a, 'kind')] ? str(a, 'kind') : 'other';
      const due = str(a, 'due') ? dateArg(a, 'due') : '', cost = money(a, 'cost');
      const every = a.every_months === undefined ? FAM_KINDS[kind][1] : EVERY.includes(Number(a.every_months)) ? Number(a.every_months) : fail(`every_months must be one of ${EVERY.join(', ')}.`);
      return write(d => {
        const f = fam(d);
        const have = f.renew.find(r => norm(r.name) === norm(nm));
        if (have) return { renewal: pubRenew(have, t), alreadyThere: true };
        const r = { id: uid(), name: nm, kind, date: due, every, cost: cost || 0, who: str(a, 'who'), note: str(a, 'note'), hist: [] };
        f.renew.push(r);
        return { renewal: pubRenew(r, t), alreadyThere: false };
      });
    }
    case 'update_renewal': {
      const due = str(a, 'due') ? dateArg(a, 'due') : '', cost = money(a, 'cost');
      return write(d => {
        const r = findIn(fam(d).renew, a, 'renewal_id', 'name', 'renewal');
        if (due) r.date = due;
        if (cost !== undefined) r.cost = cost;
        if (a.who !== undefined) r.who = str(a, 'who');
        if (a.note !== undefined) r.note = str(a, 'note');
        if (a.renewed === true) {
          r.hist.push({ id: uid(), date: t, cost: cost ?? r.cost ?? 0 });
          if (r.date && r.every) r.date = addMonths(r.date, r.every);
        }
        return { renewal: pubRenew(r, t) };
      });
    }
    case 'remove_family_item': return write(d => {
      const f = fam(d), id = need(a, 'id'), type = need(a, 'type');
      if (type === 'gift_idea') {
        const p = findIn(f.people, a, 'person_id', 'name', 'person'), n = p.ideas.length;
        p.ideas = p.ideas.filter((i: Any) => i.id !== id);
        return n === p.ideas.length ? fail('No gift idea with that id.') : { removed: id };
      }
      const k = ({ person: 'people', date: 'dates', renewal: 'renew' } as Any)[type] || fail('type must be person, date, renewal or gift_idea.');
      const list = (f as Any)[k] as Any[], i = list.findIndex(x => x.id === id);
      if (i < 0) fail(`No ${type} with id ${id}.`);
      const [gone] = list.splice(i, 1);
      return { removed: gone.name || id };
    });

    case 'get_cars': {
      const { rev, data } = await io.load();
      return { rev, today: t, cars: cars(data).map(c => pubCar(c, t)) };
    }
    case 'add_car_job': {
      const title = capFirst(need(a, 'title')), where = str(a, 'where');
      if (where && !SPOTS.has(where)) fail('where isn’t a part of the car the app knows.');
      return write(d => {
        const c = fixCar(findCar(d, a));
        const have = c.jobs.find((j: Any) => norm(j.title) === norm(title));
        if (have) return { car: c.name || c.reg, job: have, alreadyThere: true };
        const job = { id: uid(), title, spot: where || (SPOT_WORDS.find(([rx]) => rx.test(title)) || [, ''])[1], note: str(a, 'note'), added: Date.now() };
        c.jobs.push(job);
        return { car: c.name || c.reg, job, alreadyThere: false };
      });
    }
    case 'complete_car_job': {
      const date = dateArg(a, 'date', t), cost = money(a, 'cost');
      const miles = a.miles === undefined ? 0 : Number.isInteger(Number(a.miles)) && Number(a.miles) >= 0 && Number(a.miles) < 2e6 ? Number(a.miles) : fail('miles must be a whole number.');
      return write(d => {
        const c = fixCar(findCar(d, a)), j = c.jobs.find((x: Any) => x.id === need(a, 'job_id')) || fail('No job with that id on that car.');
        c.jobs = c.jobs.filter((x: Any) => x !== j);
        c.log.push({ id: uid(), kind: 'job', date, text: j.title, spot: j.spot || '', cost: cost || 0, miles, ...(j.mot ? { mot: j.mot } : {}) });
        if (miles) c.miles.push({ id: uid(), date, miles, src: 'you' });
        return { car: pubCar(c, t) };
      });
    }
    case 'set_car_date': {
      const which = need(a, 'which'), date = dateArg(a, 'date');
      if (!CAR_DUES[which]) fail('which must be mot, service, tax, ins or cover.');
      return write(d => { const c = fixCar(findCar(d, a)); c.dues[which] = { ...c.dues[which], date, none: false, ...(a.note !== undefined ? { note: str(a, 'note') } : {}) }; return { car: pubCar(c, t) }; });
    }
    case 'set_car_fuel': {
      const fuel = str(a, 'fuel'), price = money(a, 'price'), mpg = a.mpg === undefined ? undefined : Number(a.mpg);
      if (fuel && !FUELS[fuel]) fail('fuel must be petrol, diesel, hybrid or electric.');
      if (mpg !== undefined && !(mpg > 0 && mpg < 1000)) fail('mpg must be a number like 45.');
      if (price !== undefined && price > 20) fail('price is £ per litre (or kWh), like 1.39.');
      return write(d => { const c = fixCar(findCar(d, a)); if (fuel) c.fuel = fuel; if (mpg !== undefined) c.mpg = mpg; if (price !== undefined) c.fuelPrice = price; return { car: pubCar(c, t) }; });
    }
    case 'log_car_mileage': {
      const date = dateArg(a, 'date', t), miles = Number(a.miles);
      if (!Number.isInteger(miles) || miles <= 0 || miles >= 2e6) fail('miles must be a whole number.');
      return write(d => { const c = fixCar(findCar(d, a)); c.miles.push({ id: uid(), date, miles, src: 'you' }); return { car: pubCar(c, t) }; });
    }

    case 'get_pocket_money': {
      const { rev, data } = await io.load(), P = pocket(data), m = mondayOf(t), w = pkWeek(P, m), st = pkStats(P, w, m, t);
      let earned = 0;
      for (const wm of Object.keys(P.weeks)) earned += pkStats(P, pkWeek(P, wm), wm, t).earned;
      const paid = P.paid.reduce((s: number, x: Any) => s + (x.amt || 0), 0), iou = P.iou.reduce((s: number, x: Any) => s + (x.amt || 0), 0);
      const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      return { rev, today: t, child: P.name || '', weeklyMoney: w.pay, mode: w.mode, parentChecksTicks: P.approve !== false,
        chores: w.chores.map((c: Any) => ({ id: c.id, name: c.name, emoji: c.emoji || '', days: (c.days || PK_ALL).map((d: number) => DAYS[d]) })),
        thisWeek: st.days.map((x, i) => ({ day: DAYS[i], date: x.date, chores: x.cs.map((c: Any, j: number) => ({ chore: c.name, status: x.marks[j] })) })),
        statusKey: { ok: 'done and OK’d', wait: 'ticked, waiting for a parent’s OK', back: 'sent back as not done', miss: 'missed', todo: 'still to do' },
        earnedThisWeek: st.earned, earnedAllTime: r2(earned), paidOut: r2(paid), ious: P.iou.map((x: Any) => ({ amount: x.amt, note: x.note || '', at: new Date(x.at).toISOString().slice(0, 10) })),
        pot: r2(earned - paid - iou), ...(sp => ({ readyToPay: sp.ready, readyToPayNote: `earned up to Sunday ${sp.lastSunday} and not paid yet`, thisWeekSoFar: sp.week }))(pkSplit(P, t)) };
    }
    case 'tick_chore': {
      const date = dateArg(a, 'date', t);
      if (date > t) fail('That day hasn’t happened yet.');
      return write(d => {
        const P = pocket(d), m = mondayOf(date), day = daysTo(m, date), w = pkWeek(P, m, true), c = findChore(P, w, a), k = `${day}:${c.id}`;
        if (!(c.days || PK_ALL).includes(day)) fail(`${c.name} isn’t one of that day’s chores.`);
        if (a.done === false) { delete w.ticks[k]; delete w.ok[k]; }
        else { w.ticks[k] = true; w.ok[k] = true; delete w.no[k]; }
        return { chore: c.name, date, ticked: a.done !== false, earnedThisWeek: pkStats(P, w, m, t).earned };
      });
    }
    case 'check_ticks': {
      if (typeof a.approve !== 'boolean') fail('approve must be true or false.');
      const only = str(a, 'date') ? dateArg(a, 'date') : '';
      return write(d => {
        const P = pocket(d), done: string[] = [];
        for (const [m, w0] of Object.entries(P.weeks)) {
          const w = pkWeek(P, m);
          for (const k of Object.keys(w.ticks)) {
            if (!w.ticks[k] || w.ok[k]) continue;
            const [day, cid] = k.split(':'), date = addDays(m, +day), c = w.chores.find((x: Any) => x.id === cid);
            if (only && date !== only) continue;
            if (str(a, 'chore') && (!c || (c.id !== str(a, 'chore') && norm(c.name) !== norm(str(a, 'chore'))))) continue;
            if (a.approve) w.ok[k] = true; else { delete w.ticks[k]; delete w.ok[k]; w.no[k] = true; }
            done.push(`${c ? c.name : cid} on ${date}`);
          }
        }
        return { [a.approve ? 'okd' : 'sentBack']: done, count: done.length };
      });
    }
    case 'add_iou': case 'pay_out': {
      const upTo = name === 'pay_out' && a.up_to_last_week === true, amt0 = upTo ? 0 : money(a, 'amount');
      if (!upTo && !amt0) fail('amount must be more than zero (or use up_to_last_week).');
      return write(d => {
        const P = pocket(d), sp = upTo ? pkSplit(P, t) : null, amt = upTo ? sp!.ready : amt0!;
        if (upTo && !(amt > 0)) fail(`Nothing to pay: everything up to Sunday ${sp!.lastSunday} has been paid.`);
        if (name === 'add_iou') P.iou.push({ id: uid(), at: Date.now(), amt, note: str(a, 'note') });
        else P.paid.unshift({ id: uid(), at: Date.now(), amt, ...(upTo ? { upTo: sp!.lastSunday } : {}) });
        return { recorded: name === 'add_iou' ? 'IOU' : 'payout', amount: amt, ...(upTo ? { upTo: sp!.lastSunday } : {}) };
      });
    }

    case 'get_meal_plan': {
      const from = dateArg(a, 'from', mondayOf(t)), to = dateArg(a, 'to', addDays(mondayOf(t), 13));
      const { rev, data } = await io.load();
      return { rev, from, to, meals: (Array.isArray(data.meals) ? data.meals : []).filter((m: Any) => m.date >= from && m.date <= to).sort((x: Any, y: Any) => x.date.localeCompare(y.date))
        .map((m: Any) => ({ id: m.id, date: m.date, title: m.title, serves: m.serves || null, nights: Math.max(1, Math.round(Number(m.days) || 1)), recipe_id: m.rid || null, cooked: !!m.cooked })),
        note: 'A meal with nights above 1 is also eaten (as leftovers) on the nights after its date.' };
    }
    case 'plan_meal': {
      const date = dateArg(a, 'date');
      return write(d => {
        const recipes = Array.isArray(d.recipes) ? d.recipes : [];
        const r = str(a, 'recipe_id') ? recipes.find((x: Any) => x.id === str(a, 'recipe_id')) || fail('No recipe with that id.') : recipes.find((x: Any) => norm(x.title) === norm(str(a, 'title')));
        const title = r ? r.title : capFirst(need(a, 'title'));
        const serves = a.serves === undefined ? (r && r.serves) || 1 : Math.max(1, Math.round(Number(a.serves)) || 1);
        if (!Array.isArray(d.meals)) d.meals = [];
        const nights = a.nights === undefined ? (r && r.lasts > 1 ? r.lasts : 1) : Math.min(3, Math.max(1, Math.round(Number(a.nights)) || 1));
        const meal: Any = { id: uid(), date, rid: r ? r.id : '', title, serves, cooked: false, ...(nights > 1 ? { days: nights } : {}) };
        d.meals.push(meal);
        return { meal: { id: meal.id, date, title, serves, nights, recipe_id: meal.rid || null } };
      });
    }
    case 'move_meal': {
      const to = str(a, 'date') ? dateArg(a, 'date') : '';
      return write(d => {
        const meals = Array.isArray(d.meals) ? d.meals : [], m = meals.find((x: Any) => x.id === need(a, 'meal_id')) || fail('No meal with that id.');
        const from = m.date, moved: string[] = [];
        if (a.push_back === true) {
          for (const x of meals) if (x.date >= from && !x.cooked) { x.date = addDays(x.date, 1); moved.push(`${x.title} → ${x.date}`); }
        } else if (to && to !== from) {
          const there = meals.filter((x: Any) => x.date === to && x.id !== m.id);
          m.date = to; moved.push(`${m.title} → ${to}`);
          if (a.swap !== false) for (const x of there) { x.date = from; moved.push(`${x.title} → ${from}`); }
        }
        if (a.nights !== undefined) { const n = Math.min(3, Math.max(1, Math.round(Number(a.nights)) || 1)); if (n > 1) m.days = n; else delete m.days; }
        if (!moved.length && a.nights === undefined) fail('Give a new date, nights, or push_back.');
        return { moved, meal: { id: m.id, date: m.date, title: m.title, nights: Math.max(1, Math.round(Number(m.days) || 1)) } };
      });
    }
    case 'remove_meal': return write(d => {
      const id = need(a, 'meal_id'), i = (d.meals || []).findIndex((m: Any) => m.id === id);
      if (i < 0) fail('No meal with that id.');
      const [m] = d.meals.splice(i, 1);
      return { removed: { date: m.date, title: m.title } };
    });

    case 'record_receipt': {
      const date = dateArg(a, 'date', t), total = a.total === undefined ? undefined : Number(a.total);
      if (total !== undefined && !(Number.isFinite(total) && total >= 0 && total < 1e5)) fail('total must be an amount in pounds.');
      if (!Array.isArray(a.items) || !a.items.length) fail('items is required: one per line on the receipt.');
      if (a.items.length > 300) fail('That’s too many lines for one receipt.');
      const items = a.items.map((x: Any, n: number) => {
        if (!x || typeof x !== 'object') fail(`Item ${n + 1} isn’t an item.`);
        const name = capFirst(String(x.name ?? '').slice(0, 120)), price = Number(x.price);
        if (!name) fail(`Item ${n + 1} has no name.`);
        if (!Number.isFinite(price) || price < -1000 || price > 10000) fail(`${name}: price must be an amount in pounds.`);
        const tags = Array.isArray(x.tags) ? [...new Set(x.tags.map((g: unknown) => norm(g).replace(/[^a-z0-9 -]/g, '').slice(0, 24)).filter(Boolean))].slice(0, 6) : [];
        return { name, price: r2(price), qty: typeof x.qty === 'string' ? x.qty.trim().slice(0, 30) : x.qty != null ? String(x.qty).slice(0, 30) : '', cat: AISLES.includes(x.aisle) ? x.aisle : 'other', tags };
      });
      const shop = capFirst(str(a, 'shop')) || 'Shop', takeOff = a.take_off_list !== false;
      return write(d => {
        const lists = Array.isArray(d.lists) ? d.lists : [], trips = tripsOf(d), now = Date.now();
        // a shop already finished in the app that day: this receipt is that shop
        const same = trips.filter(x => !x.receipt && ukDay(x.at) === date);
        const planned: { name: string; list: Any | null; item: Any | null }[] = [
          ...lists.flatMap((l: Any) => (l.items || []).map((i: Any) => ({ name: i.name, list: l, item: i }))),
          ...same.flatMap(x => (x.items || []).map((i: Any) => ({ name: i.name, list: null, item: null }))),
        ];
        const used = new Set<number>(), takenOff: string[] = [], counted = new Set<Any>();
        for (const it of items) {
          if (it.price < 0) continue; // savings lines aren't things
          const k = planned.findIndex((p, i) => !used.has(i) && sameThing(p.name, it.name));
          if (k < 0) { (it as Any).unplanned = true; continue; }
          used.add(k);
          const p = planned[k];
          if (!p.list) counted.add(it); // Finish shop in the app already counted it as bought
          if (mkey(p.name) !== mkey(it.name)) (it as Any).for = p.name;
          if (p.item && p.list && takeOff) { p.list.items = p.list.items.filter((i: Any) => i !== p.item); takenOff.push(p.name); }
        }
        // prices the app remembers (per item: a line of 2 at £3 is £1.50 each), under the receipt's name and the list's
        if (!d.catalog || typeof d.catalog !== 'object') d.catalog = {};
        for (const it of items as Any[]) {
          if (!(it.price > 0)) continue;
          const n = /^\d+$/.test(it.qty) && +it.qty > 1 ? +it.qty : 1, each = r2(it.price / n);
          for (const nm of [it.name, it.for].filter(Boolean)) {
            const key = mkey(nm), c = d.catalog[key] || (d.catalog[key] = { key, name: nm, count: 1, bought: 0, cat: it.cat });
            c.price = each; c.lastBought = now; c.bought = (c.bought || 0) + (nm === it.name && !counted.has(it) ? 1 : 0);
          }
        }
        const at = date === t ? now : Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), 12);
        const rec: Any = { at, list: shop, shop, receipt: true, items, ...(total !== undefined ? { total: r2(total) } : {}) };
        const best = same.sort((x, y) => (y.items || []).filter((i: Any) => items.some(it => sameThing(i.name, it.name))).length - (x.items || []).filter((i: Any) => items.some(it => sameThing(i.name, it.name))).length)[0];
        let trip: Any;
        if (best) { trip = Object.assign(best, rec, { at: best.at, id: best.id }); }
        else { trip = { id: uid(), ...rec }; trips.unshift(trip); d.trips = trips.slice(0, 300); }
        const stillOnList = lists.flatMap((l: Any) => (l.items || []).filter((i: Any) => !i.done).map((i: Any) => i.name));
        const unplanned = items.filter((i: Any) => i.unplanned);
        return { receipt: pubTrip(trip), filledInShopFinishedInApp: !!best,
          notOnList: unplanned.map((i: Any) => ({ name: i.name, price: i.price, tags: i.tags })), notOnListTotal: r2(unplanned.reduce((s2: number, i: Any) => s2 + i.price, 0)),
          takenOffList: takenOff, stillOnList, pricesUpdated: items.filter((i: Any) => i.price > 0).length };
      });
    }
    case 'get_purchases': {
      const from = dateArg(a, 'from', t.slice(0, 8) + '01'), to = dateArg(a, 'to', t), tag = norm(str(a, 'tag')), shop = norm(str(a, 'shop')), q = words(str(a, 'search'));
      const { rev, data } = await io.load();
      const trips = tripsOf(data).filter(x => { const d0 = ukDay(x.at); return d0 >= from && d0 <= to; }).map(pubTrip).filter(x => !shop || norm(x.shop).includes(shop));
      const items = trips.flatMap(x => x.items.map((i: Any) => ({ ...i, date: x.date, shop: x.shop, receiptId: x.id })))
        .filter(i => (!tag || i.tags.includes(tag)) && (!a.not_on_list || !i.onList) && (!q.length || q.every(w => words(i.name).includes(w))));
      const sum = (xs: Any[]) => r2(xs.reduce((s2, i) => s2 + (i.price || 0), 0));
      const by = (f: (i: Any) => string[]) => { const o: Record<string, number> = {}; for (const i of items) for (const k of f(i)) o[k] = r2((o[k] || 0) + (i.price || 0)); return o; };
      return { rev, from, to, receipts: trips.map(x => ({ id: x.id, date: x.date, shop: x.shop, total: x.total, fromReceipt: x.fromReceipt, unplannedTotal: x.unplannedTotal })),
        items, count: items.length, total: sum(items), notOnListTotal: sum(items.filter(i => !i.onList)),
        byTag: by(i => i.tags.length ? i.tags : ['untagged']), byAisle: by(i => [i.aisle]), byShop: by(i => [i.shop]),
        note: 'Finished shops without a receipt only have estimated prices and no tags; judge those from their names.' };
    }
    case 'remove_receipt': return write(d => {
      const id = need(a, 'id'), trips = tripsOf(d), i = trips.findIndex(x => x.id === id);
      if (i < 0) fail('No receipt or shop with that id.');
      const [gone] = trips.splice(i, 1);
      return { removed: { date: ukDay(gone.at), shop: gone.shop || gone.list } };
    });

    case 'get_wealth': {
      const W = await io.loadWealth();
      if (!W) return { available: false, why: 'Wealth isn’t shared with the household yet: open Wealth on a phone that has sharing turned on.' };
      const accounts = Array.isArray(W.accounts) ? W.accounts : [], snaps = (Array.isArray(W.snapshots) ? W.snapshots : []).slice().sort((x: Any, y: Any) => x.date.localeCompare(y.date));
      const net = (s: Any) => accounts.reduce((n: number, acc: Any) => n + (DEBT.has(acc.group) ? -1 : 1) * (+(s.values || {})[acc.id] || 0), 0);
      const last = snaps[snaps.length - 1];
      const month = t.slice(0, 7), b = W.budget || {};
      const spends = (Array.isArray(b.spends) ? b.spends : []).filter((x: Any) => String(x.date).startsWith(month) && !x.excl);
      const cats = (Array.isArray(b.cats) ? b.cats : []).map((c: Any) => ({ category: c.name, limit: +c.limit || 0, spent: r2(spends.filter((x: Any) => x.cat === c.id).reduce((s: number, x: Any) => s + (+x.amount || 0), 0)) }));
      return { available: true, note: 'Net worth is from the latest snapshot; spending is this calendar month from imported statements and entries.',
        latestSnapshot: last ? { date: last.date, netWorth: r2(net(last)), accounts: accounts.map((acc: Any) => ({ name: acc.name, type: WEALTH_GROUPS[acc.group] || acc.group, value: +(last.values || {})[acc.id] || 0, debt: DEBT.has(acc.group) })) } : null,
        netWorthHistory: snaps.slice(-12).map((s: Any) => ({ date: s.date, netWorth: r2(net(s)) })),
        goals: (Array.isArray(W.goals) ? W.goals : []).map((g: Any) => ({ name: g.name, target: g.target ?? g.amount ?? null, by: g.date || g.by || null })),
        thisMonth: { month, spent: r2(spends.reduce((s: number, x: Any) => s + (+x.amount || 0), 0)), budget: r2(cats.reduce((s: number, c: Any) => s + c.limit, 0)), byCategory: cats.filter((c: Any) => c.limit || c.spent) },
        bills: (Array.isArray(b.bills) ? b.bills : []).map((x: Any) => ({ name: x.name, amount: +x.amount || 0, every: x.freq })) };
    }

    case 'add_spend': {
      const amount = money(a, 'amount');
      if (!amount) fail('amount must be more than £0.');
      const catName = need(a, 'category'), note = str(a, 'note'), date = dateArg(a, 'date', t);
      const { rev, result } = await io.updateWealth(W => {
        const b = W.budget || (W.budget = {});
        const cats = Array.isArray(b.cats) ? b.cats : [];
        const cat = cats.find((c: Any) => norm(c.name) === norm(catName));
        if (!cat) fail(`No budget category called “${catName}”. Categories: ${cats.map((c: Any) => c.name).join(', ')}.`);
        const spends = Array.isArray(b.spends) ? b.spends : (b.spends = []);
        const dupe = spends.find((x: Any) => x.date === date && r2(+x.amount || 0) === amount && x.cat === cat.id && norm(x.note) === norm(note));
        const spend = dupe || { id: uid(), date, amount, cat: cat.id, note };
        if (!dupe) { spends.push(spend); spends.sort((x: Any, y: Any) => String(x.date).localeCompare(String(y.date))); }
        const monthTotal = r2(spends.filter((x: Any) => String(x.date).startsWith(date.slice(0, 7)) && x.cat === cat.id && !x.excl)
          .reduce((n: number, x: Any) => n + (+x.amount || 0), 0));
        return { spend: { id: spend.id, date, amount, category: cat.name, note }, alreadyThere: !!dupe, categoryMonthTotal: monthTotal };
      });
      return { rev, ...(result as Any) };
    }
  }
  return fail(`Unknown tool: ${name}`);
}
