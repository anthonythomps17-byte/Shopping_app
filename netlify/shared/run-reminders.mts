// One pass of the reminder sender: for every phone with reminders on, work out what's
// due now (reminders.mts) and send anything it hasn't had yet. Called every 15 minutes
// by netlify/functions/remind.mts.
import { getDeployStore, getStore } from '@netlify/blobs';
import { getVapid, pushStore, sendPush, type PushSub } from './webpush.mts';
import { cleanPrefs, remindersFor, ukNow, type Reminder } from './reminders.mts';

type Rec = { house: string; sub: PushSub; prefs: unknown; sent?: Record<string, string>; at?: number };

export async function runReminders(now: Date, production: boolean, subject: string) {
  const store = pushStore(production);
  const homes = production ? getStore({ name: 'households', consistency: 'strong' }) : getDeployStore({ name: 'households', consistency: 'strong' });
  const { blobs } = await store.list({ prefix: 's/' });
  if (!blobs.length) return { phones: 0, sent: 0 };
  const vapid = await getVapid(store), today = ukNow(now).date, houses = new Map<string, unknown>();
  let sent = 0;
  for (const { key } of blobs) {
    const rec = await store.get(key, { type: 'json' }) as Rec | null;
    if (!rec || !rec.sub || !rec.house) continue;
    if (!houses.has(rec.house)) houses.set(rec.house, await homes.get(rec.house, { type: 'json' }));
    const data = houses.get(rec.house);
    if (!data || typeof data !== 'object') continue;
    const done = rec.sent || {};
    let due = remindersFor(data, cleanPrefs(rec.prefs), now).filter(r => !done[r.key]);
    if (!due.length) continue;
    // several at once (say three birthdays and an MOT) go as one, so the phone doesn't buzz five times
    // (the Sunday round-up always goes on its own)
    const weekly = due.filter(r => r.tag === 'weekly'), rest = due.filter(r => r.tag !== 'weekly');
    const send: Reminder[] = [...weekly, ...(rest.length > 3
      ? [{ key: '', tag: 'many', url: rest[0].url, title: `🔔 ${rest.length} reminders`, body: rest.map(r => r.title.replace(/^\S+\s/, '')).join(' · ') }]
      : rest)];
    let gone = false, ok = false;
    for (const r of send) {
      const res = await sendPush(rec.sub, { title: r.title, body: r.body, url: r.url, tag: r.tag }, vapid, subject);
      if (res.gone) { gone = true; break; }
      if (res.ok) { ok = true; sent++; }
    }
    if (gone) { await store.delete(key); continue; }
    if (!ok) continue; // try again next time round
    // remember what's been sent, forgetting anything over two months old
    const keep: Record<string, string> = {};
    for (const [k, d] of Object.entries(done)) if (d >= isoMinusDays(today, 60)) keep[k] = d;
    for (const r of due) keep[r.key] = today;
    // read again just before saving, in case the phone changed its settings meanwhile
    const latest = await store.get(key, { type: 'json' }) as Rec | null;
    if (latest) await store.setJSON(key, { ...latest, sent: { ...(latest.sent || {}), ...keep } });
  }
  return { phones: blobs.length, sent };
}
const isoMinusDays = (iso: string, n: number) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) - n)).toISOString().slice(0, 10);
