// What to remind each phone about, worked out from the household's data.
//
// Runs on the server every 15 minutes (netlify/functions/remind.mts). For each phone
// that has reminders on, it looks at the time in the UK and the phone's settings:
//  - at the phone's morning time: birthdays and other yearly dates (a week before,
//    the day before and on the day), renewals (a month, a week and the day before,
//    and on the day), and car dates like the MOT (two weeks and the day before, and
//    on the day)
//  - on the child's phone, at its chores time: what's still to tick today
//  - on a parent's phone, at its checking time: ticks waiting for an OK; and, if
//    they want it, at the chores time: what the child still has left today
//  - on Sunday at the round-up time: the week ahead (dates coming up, meals planned)
//    and how the child's week went; on the child's phone, just their week
// A reminder is only sent within three hours of its time, so turning reminders on
// late in the evening doesn't bring the morning's ones in a rush. Each one is sent
// once: its key goes in the phone's `sent` list.

export type Prefs = {
  kid: boolean; morning: string; dates: boolean; renew: boolean; cars: boolean;
  chores: boolean; choresAt: string; check: boolean; checkAt: string; kidLeft: boolean;
  weekly: boolean; weeklyAt: string;
};
export const DEFAULT_PREFS: Prefs = {
  kid: false, morning: '08:00', dates: true, renew: true, cars: true,
  chores: true, choresAt: '17:00', check: true, checkAt: '19:00', kidLeft: false,
  weekly: true, weeklyAt: '18:00',
};
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanPrefs(p: unknown): Prefs {
  const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_PREFS };
  for (const k of ['kid', 'dates', 'renew', 'cars', 'chores', 'check', 'kidLeft', 'weekly'] as const) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  for (const k of ['morning', 'choresAt', 'checkAt', 'weeklyAt'] as const) if (typeof o[k] === 'string' && TIME.test(o[k] as string)) out[k] = o[k] as string;
  return out;
}

import { mondayOf as pkMonday, pkStats, pkWeek } from './pocket.mts';

export type Reminder = { key: string; title: string; body: string; url: string; tag: string };
type Any = Record<string, any>;

// ---- dates, in the UK ----
export function ukNow(now: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, mins: Number(parts.hour) * 60 + Number(parts.minute) };
}
const toMins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
// due from its time until three hours after
const inWindow = (mins: number, at: string) => mins >= toMins(at) && mins < toMins(at) + 180;
const dayNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const daysBetween = (from: string, to: string) => Math.round(dayNum(to) - dayNum(from));
const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isMd = (s: unknown): s is string => typeof s === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const nice = (iso: string) => { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
// the next time a day-and-month comes round, today included (29 Feb is 28 Feb in other years)
export function nextMd(md: string, from: string) {
  const y0 = +from.slice(0, 4);
  for (const y of [y0, y0 + 1]) {
    let [m, d] = md.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > last) d = last;
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (iso >= from) return iso;
  }
  return '';
}
const inDays = (n: number) => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === 7 ? 'in a week' : n === 14 ? 'in 2 weeks' : n === 30 ? 'in a month' : `in ${n} days`;
const ord = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const plural = (n: number, w: string, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const regNice = (s: string) => { const r = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(r) ? r.slice(0, 4) + ' ' + r.slice(4) : r; };
const CAR_DUES: [string, string][] = [['mot', 'MOT'], ['service', 'Service'], ['tax', 'Road tax'], ['ins', 'Car insurance'], ['cover', 'Breakdown cover']];
const mondayOf = (iso: string) => { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };

// ---- what's due ----
function datedReminders(data: Any, today: string, p: Prefs): Reminder[] {
  const out: Reminder[] = [];
  const fam = data.family && typeof data.family === 'object' ? data.family : {};
  if (p.dates) {
    for (const person of Array.isArray(fam.people) ? fam.people : []) {
      if (!isMd(person?.bday) || !person.name) continue;
      const on = nextMd(person.bday, today), n = daysBetween(today, on);
      if (![7, 1, 0].includes(n)) continue;
      const age = Number.isInteger(person.year) ? +on.slice(0, 4) - person.year : 0;
      const ideas = (Array.isArray(person.ideas) ? person.ideas : []).filter((i: Any) => i && !i.got).length;
      const bought = (Array.isArray(person.ideas) ? person.ideas : []).some((i: Any) => i && i.got === +on.slice(0, 4));
      out.push({
        key: `bday:${person.id}:${on}:${n}`, tag: `bday-${person.id}`, url: './#family:people',
        title: n === 0 ? `🎉 It’s ${person.name}’s birthday today` : `🎂 ${person.name}’s birthday ${inDays(n)}`,
        body: [n ? nice(on) : '', age ? `turns ${age}` : '', n && !bought ? (ideas ? `${plural(ideas, 'gift idea')} saved` : 'no present bought yet') : ''].filter(Boolean).join(' · ') || 'Have a lovely day',
      });
    }
    for (const d of Array.isArray(fam.dates) ? fam.dates : []) {
      if (!isMd(d?.md) || !d.name) continue;
      const on = nextMd(d.md, today), n = daysBetween(today, on);
      if (![7, 1, 0].includes(n)) continue;
      const yrs = Number.isInteger(d.year) ? +on.slice(0, 4) - d.year : 0;
      out.push({ key: `date:${d.id}:${on}:${n}`, tag: `date-${d.id}`, url: './#family:soon',
        title: `💍 ${d.name} ${inDays(n)}`, body: [nice(on), yrs ? ord(yrs) : ''].filter(Boolean).join(' · ') });
    }
  }
  if (p.renew) {
    for (const r of Array.isArray(fam.renew) ? fam.renew : []) {
      if (!isIso(r?.date) || !r.name) continue;
      const n = daysBetween(today, r.date);
      if (![30, 7, 1, 0].includes(n)) continue;
      out.push({ key: `renew:${r.id}:${r.date}:${n}`, tag: `renew-${r.id}`, url: './#family:renew',
        title: `📄 ${r.name} ${n === 0 ? 'due today' : `due ${inDays(n)}`}`,
        body: [r.who, nice(r.date), r.cost ? `last time £${Number(r.cost).toFixed(2)}` : '', n === 30 ? 'time to shop around' : ''].filter(Boolean).join(' · ') });
    }
  }
  if (p.cars) {
    for (const c of Array.isArray(data.cars) ? data.cars : []) {
      const name = c?.name || regNice(c?.reg) || 'Car';
      for (const [k, label] of CAR_DUES) {
        const d = c?.dues?.[k];
        if (!d || d.none || !isIso(d.date)) continue;
        const n = daysBetween(today, d.date);
        if (![14, 1, 0].includes(n)) continue;
        out.push({ key: `car:${c.id}:${k}:${d.date}:${n}`, tag: `car-${c.id}-${k}`, url: './#cars:due',
          title: `🚗 ${label} ${n === 0 ? 'due today' : `due ${inDays(n)}`}`, body: [name + (c.reg && c.name ? ` (${regNice(c.reg)})` : ''), nice(d.date), d.note].filter(Boolean).join(' · ') });
      }
    }
  }
  return out;
}

// Today's chores on the household's pocket money, and which are still to tick
function choresToday(data: Any, today: string) {
  const P = data.pocket && typeof data.pocket === 'object' ? data.pocket : null;
  if (!P) return null;
  const m = mondayOf(today), day = (new Date(dayNum(today) * 864e5).getUTCDay() + 6) % 7;
  const w = P.weeks && P.weeks[m] ? P.weeks[m] : { chores: P.chores, ticks: {} };
  const chores = (Array.isArray(w.chores) ? w.chores : Array.isArray(P.chores) ? P.chores : []).filter((c: Any) => c && c.id && (!Array.isArray(c.days) || c.days.includes(day)));
  const ticks = w.ticks || {};
  return { name: String(P.name || '').trim(), all: chores, left: chores.filter((c: Any) => !ticks[`${day}:${c.id}`]) };
}
function pendingChecks(data: Any) {
  const P = data.pocket;
  if (!P || P.approve === false || !P.weeks) return 0;
  let n = 0;
  for (const w of Object.values(P.weeks) as Any[]) {
    for (const [k, on] of Object.entries(w?.ticks || {})) if (on && !(w.ok && w.ok[k]) && !(w.no && w.no[k])) n++;
  }
  return n;
}
const choreList = (cs: Any[]) => cs.map(c => `${c.emoji ? c.emoji + ' ' : ''}${c.name}`).join(', ');

// ---- the Sunday round-up ----
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (iso: string) => DAY_NAMES[new Date(dayNum(iso) * 864e5).getUTCDay()];
const plusDays = (iso: string, n: number) => new Date((dayNum(iso) + n) * 864e5).toISOString().slice(0, 10);
function weekOf(data: Any, today: string) {
  const P = data.pocket;
  if (!P || !Array.isArray(P.chores) || !P.chores.length) return null;
  const Q = { ...P, weeks: P.weeks || {} }, m = pkMonday(today), st = pkStats(Q, pkWeek(Q, m), m, today);
  if (!st.total) return null;
  const done = st.days.reduce((n: number, x: Any) => n + x.done, 0);
  return { name: String(P.name || '').trim(), done, total: st.total, earned: st.earned };
}
function roundUp(data: Any, today: string, p: Prefs): Reminder | null {
  const wk = weekOf(data, today);
  if (p.kid) {
    if (!wk) return null;
    return { key: `weekly:${today}`, tag: 'weekly', url: './#pocket:report', title: wk.done === wk.total ? '🌟 Every job done this week!' : `⭐ Your week: ${wk.done} of ${wk.total} jobs done`,
      body: `£${wk.earned.toFixed(2)} earned${wk.done === wk.total ? '. Brilliant!' : '. New week tomorrow!'}` };
  }
  const bits: string[] = [];
  // what's coming up Monday to Sunday
  const ahead: { on: string; text: string }[] = [];
  const end = plusDays(today, 7), fam = data.family && typeof data.family === 'object' ? data.family : {};
  for (const x of Array.isArray(fam.people) ? fam.people : []) if (isMd(x?.bday) && x.name) { const on = nextMd(x.bday, plusDays(today, 1)); if (on <= end) ahead.push({ on, text: `${x.name}’s birthday` }); }
  for (const x of Array.isArray(fam.dates) ? fam.dates : []) if (isMd(x?.md) && x.name) { const on = nextMd(x.md, plusDays(today, 1)); if (on <= end) ahead.push({ on, text: x.name }); }
  for (const x of Array.isArray(fam.renew) ? fam.renew : []) if (isIso(x?.date) && x.name && x.date > today && x.date <= end) ahead.push({ on: x.date, text: `${x.name} due` });
  for (const c of Array.isArray(data.cars) ? data.cars : []) for (const [k, label] of CAR_DUES) {
    const d = c?.dues?.[k];
    if (d && !d.none && isIso(d.date) && d.date > today && d.date <= end) ahead.push({ on: d.date, text: `${label} (${c.name || regNice(c.reg) || 'car'})` });
  }
  ahead.sort((a, b) => a.on.localeCompare(b.on));
  if (ahead.length) bits.push(ahead.slice(0, 4).map(x => `${x.text} ${dayName(x.on)}`).join(', ') + (ahead.length > 4 ? ` and ${ahead.length - 4} more` : ''));
  else bits.push('Nothing due this week');
  const meals = Array.isArray(data.meals) ? data.meals : [];
  if (meals.length) {
    // a meal that lasts two nights covers the next night too
    const days = new Set<string>();
    for (const m of meals) if (isIso(m?.date)) for (let k = 0; k < Math.min(4, Math.max(1, Math.round(Number(m.days) || 1))); k++) { const d = plusDays(m.date, k); if (d > today && d <= end) days.add(d); }
    bits.push(days.size ? `meals planned for ${days.size} of 7 days` : 'no meals planned yet');
  }
  if (wk) bits.push(`${wk.name || 'Pocket money'}: ${wk.done} of ${wk.total} jobs, £${wk.earned.toFixed(2)} earned`);
  return { key: `weekly:${today}`, tag: 'weekly', url: './#family:soon', title: '🗓️ Your week ahead', body: bits.join(' · ') };
}

export function remindersFor(data: Any, prefs: Prefs, now: Date): Reminder[] {
  const { date: today, mins } = ukNow(now);
  const out: Reminder[] = [];
  if (!prefs.kid && inWindow(mins, prefs.morning)) out.push(...datedReminders(data, today, prefs));
  const ch = choresToday(data, today);
  if (ch && ch.all.length) {
    if (prefs.kid && prefs.chores && inWindow(mins, prefs.choresAt) && ch.left.length) {
      out.push({ key: `chores:${today}`, tag: 'chores', url: './#pocket:today',
        title: ch.left.length === ch.all.length ? `⭐ Don’t forget your ${plural(ch.left.length, 'job')} today` : `⭐ ${plural(ch.left.length, 'job')} left today`,
        body: `${choreList(ch.left)}. Tick ${ch.left.length === 1 ? 'it' : 'them'} off to earn your pocket money!` });
    }
    if (!prefs.kid && prefs.kidLeft && inWindow(mins, prefs.choresAt) && ch.left.length) {
      out.push({ key: `kidleft:${today}`, tag: 'kidleft', url: './#pocket:today',
        title: `${ch.name || 'Your child'} has ${plural(ch.left.length, 'job')} left today`, body: choreList(ch.left) });
    }
  }
  if (!prefs.kid && prefs.check && inWindow(mins, prefs.checkAt)) {
    const n = pendingChecks(data);
    const name = String(data.pocket?.name || '').trim() || 'Your child';
    if (n) out.push({ key: `check:${today}`, tag: 'check', url: './#pocket:check', title: `⏳ ${name} ticked ${plural(n, 'job')}`, body: `Check ${n === 1 ? 'it' : 'them'} so the money goes in the pot.` });
  }
  // Sunday
  if (prefs.weekly && new Date(dayNum(today) * 864e5).getUTCDay() === 0 && inWindow(mins, prefs.weeklyAt)) {
    const r = roundUp(data, today, prefs);
    if (r) out.push(r);
  }
  return out;
}
