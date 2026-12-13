// The household's live calendar (see netlify/functions/calendar.mts): birthdays and other
// yearly dates (repeating every year), renewals, car dates and, if wanted, planned meals.
import { nextMd, ukNow } from './reminders.mts';

type Any = Record<string, any>;
const esc = (s: unknown) => String(s ?? '').replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
const d8 = (iso: string) => iso.replace(/-/g, '');
const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isMd = (s: unknown): s is string => typeof s === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const plusDays = (iso: string, n: number) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n)).toISOString().slice(0, 10);
const regNice = (s: string) => { const r = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(r) ? r.slice(0, 4) + ' ' + r.slice(4) : r; };
const CAR_DUES: [string, string][] = [['mot', 'MOT'], ['service', 'Service'], ['tax', 'Road tax'], ['ins', 'Car insurance'], ['cover', 'Breakdown cover']];
// Lines longer than 75 bytes are folded, as the format asks
function fold(line: string) {
  const out: string[] = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function householdIcs(data: Any, opts: { meals: boolean }, now = new Date()) {
  const today = ukNow(now).date, stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Family app//Household//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Family', 'X-WR-TIMEZONE:Europe/London', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'];
  const ev = (uid: string, on: string, summary: string, extra: string[] = [], desc = '', nights = 1) => lines.push('BEGIN:VEVENT', `UID:${uid}@family-app`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d8(on)}`, `DTEND;VALUE=DATE:${d8(plusDays(on, nights))}`, `SUMMARY:${esc(summary)}`, ...(desc ? [`DESCRIPTION:${esc(desc)}`] : []), 'TRANSP:TRANSPARENT', ...extra, 'END:VEVENT');
  const f = data.family && typeof data.family === 'object' ? data.family : {};
  for (const p of Array.isArray(f.people) ? f.people : []) {
    if (!p || !p.name || !isMd(p.bday)) continue;
    // from this year's (or last year's) birthday on, every year
    const on = nextMd(p.bday, `${today.slice(0, 4)}-01-01`);
    ev(`bday-${p.id}`, on, `🎂 ${p.name}’s birthday`, ['RRULE:FREQ=YEARLY'], Number.isInteger(p.year) ? `Born ${p.year}` : '');
  }
  for (const d of Array.isArray(f.dates) ? f.dates : []) {
    if (!d || !d.name || !isMd(d.md)) continue;
    ev(`date-${d.id}`, nextMd(d.md, `${today.slice(0, 4)}-01-01`), `💍 ${d.name}`, ['RRULE:FREQ=YEARLY'], Number.isInteger(d.year) ? `Since ${d.year}` : '');
  }
  for (const r of Array.isArray(f.renew) ? f.renew : []) {
    if (!r || !r.name || !isIso(r.date)) continue;
    ev(`renew-${r.id}-${d8(r.date)}`, r.date, `📄 ${r.name} due`, [], [r.who, r.cost ? `Last time £${Number(r.cost).toFixed(2)}` : '', r.note].filter(Boolean).join(' · '));
  }
  for (const c of Array.isArray(data.cars) ? data.cars : []) {
    const name = c?.name || regNice(c?.reg) || 'Car';
    for (const [k, label] of CAR_DUES) {
      const d = c?.dues?.[k];
      if (!d || d.none || !isIso(d.date)) continue;
      ev(`car-${c.id}-${k}-${d8(d.date)}`, d.date, `🚗 ${label} due: ${name}`, [], [c.reg && c.name ? regNice(c.reg) : '', d.note].filter(Boolean).join(' · '));
    }
  }
  if (opts.meals) {
    const from = plusDays(today, -14), to = plusDays(today, 60);
    for (const m of Array.isArray(data.meals) ? data.meals : []) {
      if (!m || !isIso(m.date) || m.date < from || m.date > to || !m.title) continue;
      const nights = Math.min(4, Math.max(1, Math.round(Number(m.days) || 1)));
      ev(`meal-${m.id}`, m.date, `🍽️ ${m.title}`, [], nights > 1 ? `Lasts ${nights} nights` : '', nights);
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
