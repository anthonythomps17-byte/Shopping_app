// Pocket money sums, as public/index.html works them out (pkWeek, pkOk and pkStats there).
// Used by the MCP server and the Sunday round-up. If the app's sums change, change these too.
type Any = Record<string, any>;
export const PK_ALL = [0, 1, 2, 3, 4, 5, 6];
const r2 = (n: number) => Math.round(n * 100) / 100;
const dayNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const addDays = (iso: string, n: number) => new Date((dayNum(iso) + n) * 864e5).toISOString().slice(0, 10);
export const mondayOf = (iso: string) => addDays(iso, -((new Date(dayNum(iso) * 864e5).getUTCDay() + 6) % 7));
export const pkWeek = (P: Any, m: string, create = false) => {
  if (!P.weeks[m] && create) P.weeks[m] = { pay: P.weekly ?? 10, mode: P.mode || 'tough', chores: JSON.parse(JSON.stringify(P.chores)), ticks: {}, ok: {}, no: {} };
  const w = P.weeks[m] || { pay: P.weekly ?? 10, mode: P.mode || 'tough', chores: P.chores, ticks: {}, ok: {}, no: {} };
  w.ticks = w.ticks || {}; w.ok = w.ok || {}; w.no = w.no || {};
  return w;
};
export const pkOk = (P: Any, w: Any, k: string) => !!w.ticks[k] && (P.approve === false || !!w.ok[k]);
export function pkStats(P: Any, w: Any, m: string, t: string) {
  const days = PK_ALL.map(d => {
    const date = addDays(m, d), cs = w.chores.filter((c: Any) => (c.days || PK_ALL).includes(d));
    const marks = cs.map((c: Any) => { const k = `${d}:${c.id}`; return pkOk(P, w, k) ? 'ok' : w.ticks[k] ? 'wait' : w.no[k] ? 'back' : date < t ? 'miss' : 'todo'; });
    const n = (x: string) => marks.filter((y: string) => y === x).length;
    return { date, cs, marks, total: cs.length, okd: n('ok'), done: n('ok') + n('wait') };
  });
  const total = days.reduce((a, x) => a + x.total, 0), okd = days.reduce((a, x) => a + x.okd, 0);
  const sched = days.filter(x => x.total).length, dayVal = sched ? w.pay / sched : 0, box = total ? w.pay / total : 0;
  let earned = 0, penalty = 0;
  const missIdx = (c: Any, d: number) => { const i = days[d].cs.indexOf(c); return i >= 0 && /miss|back/.test(days[d].marks[i]); };
  if (total && w.mode === 'share') earned = r2(w.pay * okd / total);
  else if (total && w.mode === 'tough') {
    for (const c of w.chores) { let n = 0; for (const d of PK_ALL) if (missIdx(c, d)) { n++; penalty += box * n; } }
    earned = Math.max(0, r2(okd * box - r2(penalty)));
  } else if (total && w.mode === 'days') {
    for (const c of w.chores) { let n = 0; for (const d of PK_ALL) if (missIdx(c, d) && ++n > 1) penalty += r2(dayVal * 0.5 * (n - 1)); }
    const fullOk = days.filter(x => x.total && x.okd === x.total).length;
    earned = Math.max(0, r2(fullOk * dayVal - r2(penalty)));
  } else if (total) earned = okd === total ? w.pay : 0;
  return { days, total, okd, earned };
}
