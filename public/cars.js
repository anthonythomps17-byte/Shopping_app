'use strict';
/* ================= Cars =================
   The family's cars: when the MOT, service, road tax, insurance and breakdown cover
   are due, jobs that need doing (tap the car picture to say where), mileage, and the
   MOT history with its advisories. Kept in S.cars, so it's shared between the
   household's phones like everything else.

   MOT history comes in two ways:
   - paste the page from gov.uk's "Check MOT history" (works for everyone, no set-up)
   - "Look it up", through /api/mot (netlify/functions/mot.mts), which asks the DVSA
     MOT history API and the DVLA Vehicle Enquiry Service. That needs free API keys
     from them, set in Netlify; until then the app says how.

   This file only defines things; index.html's script calls them once it has loaded.
   Everything here is named car… / CAR… so it can't clash with index.html's names. */

const CAR_DUES = [['mot', 'MOT'], ['service', 'Service'], ['tax', 'Road tax'], ['ins', 'Insurance'], ['cover', 'Breakdown cover']];
const CAR_DUE_NAME = Object.fromEntries(CAR_DUES);
const CAR_COLOURS = [['#7c9ee8', 'Blue'], ['#5ec2cf', 'Teal'], ['#e4e7ec', 'White'], ['#aab2bc', 'Silver'], ['#68717c', 'Grey'], ['#30353d', 'Black'], ['#e0605a', 'Red'], ['#5cb37f', 'Green'], ['#f0b54a', 'Yellow'], ['#9a7bd8', 'Purple'], ['#d0875a', 'Orange']];
// UK cars: the driver sits on the right, so "nearside" is the passenger side
const CAR_SPOTS = {
  front: 'Front bumper and lights', bonnet: 'Engine and bonnet', screen: 'Windscreen and wipers', dash: 'Dashboard and air con',
  'seat-d': 'Driver’s seat', 'seat-p': 'Front passenger seat', 'rear-d': 'Rear seat, driver’s side', 'rear-p': 'Rear seat, passenger side',
  boot: 'Boot', rear: 'Rear bumper and lights',
  'wh-fd': 'Front wheel, driver’s side', 'wh-fp': 'Front wheel, passenger side', 'wh-rd': 'Rear wheel, driver’s side', 'wh-rp': 'Rear wheel, passenger side',
  wheels: 'All four wheels', body: 'Bodywork', all: 'Whole car',
};
const CAR_TABS = ['garage', 'jobs', 'due', 'mot'];
// [fuel, name, typical UK price (£ per litre, or per kWh charging at home), what it's measured in]
// The prices are only a starting point: change them for each car in Edit.
const CAR_FUELS = [['petrol', 'Petrol', 1.35, 'litre'], ['diesel', 'Diesel', 1.42, 'litre'], ['hybrid', 'Hybrid (petrol)', 1.35, 'litre'], ['electric', 'Electric', 0.25, 'kWh']];
const CAR_FUEL = Object.fromEntries(CAR_FUELS.map(([k, n, p, u]) => [k, { name: n, price: p, unit: u }]));
// Electric cars by name, so a Nissan Leaf is electric without being told
const CAR_EV = /\b(leaf|tesla|model [3sxy]|zoe|id\.?[3457]|e-?(208|2008|corsa|mokka|up|golf|niro|tron|c4)|ioniq|kona electric|niro ev|mg ?4|mg ?zs ev|polestar|enyaq|i3|i4|ix|eq[abcse]|mach-?e|ev[369]|bz4x|ariya|e-?pace|taycan|born|atto|dolphin|seal\b|ev\b)/i;
const carFuelGuess = s => /electric/i.test(s) || CAR_EV.test(s) ? 'electric' : /hybrid/i.test(s) ? 'hybrid' : /diesel|heavy oil/i.test(s) ? 'diesel' : /petrol/i.test(s) ? 'petrol' : '';
const CAR_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17H4a1 1 0 0 1-1-1v-3.2l1.9-5.1A2 2 0 0 1 6.8 6.4h10.4a2 2 0 0 1 1.9 1.3l1.9 5.1V16a1 1 0 0 1-1 1h-1"/><path d="M3.4 12.5h17.2M9.5 17h5"/><circle cx="7.3" cy="17.2" r="2"/><circle cx="16.7" cy="17.2" r="2"/></svg>';

let carTab = 'garage', carSel = '', carWired = false;
try { const t = localStorage.getItem('shop_cartab'); if (CAR_TABS.includes(t)) carTab = t; } catch {}

/* ----- data ----- */
const carObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function carBlank() {
  return { id: uid(), name: '', reg: '', colour: CAR_COLOURS[0][0], added: Date.now(),
    dues: Object.fromEntries(CAR_DUES.map(([k]) => [k, { date: '', note: '', none: false }])), jobs: [], log: [], miles: [], mots: [], skip: [], fuel: '', mpg: 0, fuelPrice: 0 };
}
function carFix(c) {
  const o = Object.assign(carBlank(), carObj(c) ? c : {});
  if (typeof o.id !== 'string') o.id = uid();
  o.dues = carObj(o.dues) ? o.dues : {};
  for (const [k] of CAR_DUES) o.dues[k] = Object.assign({ date: '', note: '', none: false }, carObj(o.dues[k]) ? o.dues[k] : {});
  if (!CAR_FUEL[o.fuel]) o.fuel = '';
  for (const k of ['mpg', 'fuelPrice']) { const n = Number(o[k]); o[k] = Number.isFinite(n) && n > 0 && n < 1000 ? n : 0; }
  for (const k of ['jobs', 'log', 'miles', 'mots', 'skip']) o[k] = Array.isArray(o[k]) ? o[k].filter(x => carObj(x) && typeof x.id === 'string') : [];
  return o;
}
const carsFix = a => (Array.isArray(a) ? a : []).filter(carObj).map(carFix);
const carById = id => S.cars.find(c => c.id === id);
const carName = c => c.name || c.reg || 'Car';
const carReg = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// UK plates read best with a space: AB12 CDE
const carRegNice = s => { const r = carReg(s); return /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(r) ? r.slice(0, 4) + ' ' + r.slice(4) : r; };
const carDate = s => fromIso(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const carNum = n => Math.round(n).toLocaleString('en-GB');
const carAddMonths = (s, n) => { const d = fromIso(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return isoDay(d); };
const carOk = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

// How soon something is due, and how to show it
function carDueInfo(k, d) {
  if (k === 'cover' && d.none) return { cls: 'plain', chip: 'No cover', text: 'Not covered', days: Infinity };
  if (!carOk(d.date)) return { cls: 'plain', chip: 'Add date', text: 'Not set yet', days: Infinity };
  const days = Math.round((fromIso(d.date) - fromIso(todayIso())) / DAY), nice = carDate(d.date);
  if (days < 0) return { cls: 'late', chip: `${plural(-days, 'day')} late`, text: `Was due ${nice}`, days };
  if (days === 0) return { cls: 'late', chip: 'Due today', text: `Due ${nice}`, days };
  if (days <= 30) return { cls: 'soon', chip: `In ${plural(days, 'day')}`, text: `Due ${nice}`, days };
  return { cls: 'ok', chip: nice, text: `Due ${nice}`, days };
}
function carAllDues() {
  const out = [];
  for (const c of S.cars) for (const [k, label] of CAR_DUES) out.push({ car: c, k, label, d: c.dues[k], info: carDueInfo(k, c.dues[k]) });
  return out.sort((a, b) => a.info.days - b.info.days);
}
// due within 30 days, or late
const carSoon = () => carAllDues().filter(x => x.info.days <= 30);
// What a car has cost over the last year (or since its first mileage reading, if
// that's sooner): fuel worked out from the miles driven, its MPG and the fuel price,
// plus jobs and renewals with a cost in its work history.
function carCosts(c, days = 365) {
  const today = todayIso(), from = addDays(today, -days);
  const rs = c.miles.slice().sort((a, b) => a.date.localeCompare(b.date) || a.miles - b.miles);
  let start = null, end = rs[rs.length - 1] || null;
  if (rs.length >= 2) {
    const before = rs.filter(r => r.date <= from).pop(), after = rs.find(r => r.date > from);
    if (before && after) {
      // the reading on the day a year ago, worked out from the readings either side
      const span = fromIso(after.date) - fromIso(before.date), part = span ? (fromIso(from) - fromIso(before.date)) / span : 0;
      start = { date: from, miles: Math.round(before.miles + (after.miles - before.miles) * part) };
    } else start = before || rs[0];
    if (start.date === end.date || end.miles <= start.miles) start = null;
  }
  const miles = start ? end.miles - start.miles : 0, since = start ? start.date : from;
  const f = CAR_FUEL[c.fuel], price = c.fuelPrice || (f ? f.price : 0);
  const fuel = miles && c.mpg && f ? (f.unit === 'kWh' ? miles / c.mpg * price : miles / c.mpg * 4.54609 * price) : 0;
  const inRange = c.log.filter(e => carOk(e.date) && e.date >= since && e.cost);
  const jobs = inRange.filter(e => e.kind !== 'renew').reduce((a, e) => a + e.cost, 0), renew = inRange.filter(e => e.kind === 'renew').reduce((a, e) => a + e.cost, 0);
  const total = fuel + jobs + renew, dayCount = Math.max(1, Math.round((fromIso(today) - fromIso(since)) / DAY));
  return { since, days: dayCount, miles, fuel, jobs, renew, total, price, needMpg: !!miles && !(c.mpg && f), perMile: miles && (fuel || !c.mpg) ? total / miles : 0,
    perYear: dayCount >= 60 ? total * 365 / dayCount : 0, milesYear: miles && dayCount >= 60 ? miles * 365 / dayCount : 0 };
}
const carPence = n => n < 1 ? `${Math.round(n * 100)}p` : gbp(n);
const carLatestMiles = c => c.miles.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.miles - b.miles).pop();
// The most recent test; on a fail-then-retest day the pass wins.
const carLastMot = c => c.mots.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.result === 'PASS' ? -1 : 1) - (b.result === 'PASS' ? -1 : 1))[0];
// A to-do job made from an MOT advisory or defect.
function carJobFromMot(t, i) {
  const it = t.items[i];
  return { id: uid(), title: carShort(it.text), spot: carGuessSpot(it.text), note: carOk(t.date) ? `From the MOT on ${carDate(t.date)}` : 'From the MOT', added: Date.now(), mot: `${t.id}:${i}`, kind: it.type };
}
// Put the latest test's advisories and defects on the to-do list, once each.
// Skips ones already on the list (or done, or deleted by you) and ones whose
// wording matches a job that's already there, e.g. the same advisory from last year.
function carAutoJobs(c) {
  const t = carLastMot(c);
  if (!t) return 0;
  const seen = new Set(c.jobs.map(j => j.mot).concat(c.log.map(e => e.mot), c.skip.map(x => x.id)).filter(Boolean));
  const titles = new Set(c.jobs.map(j => j.title.toLowerCase()));
  let n = 0;
  t.items.forEach((it, i) => {
    if (it.type === 'PRS' || !it.text || seen.has(`${t.id}:${i}`)) return;
    const j = carJobFromMot(t, i);
    if (titles.has(j.title.toLowerCase())) return;
    titles.add(j.title.toLowerCase()); c.jobs.push(j); n++;
  });
  return n;
}
const carMotsSorted = c => c.mots.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const carItemCls = t => ({ DANGEROUS: 'late', MAJOR: 'late', FAIL: 'late', PRS: 'soon', MINOR: 'soon', ADVISORY: 'plain' })[t] || 'plain';
const carItemName = t => ({ DANGEROUS: 'Dangerous', MAJOR: 'Major', FAIL: 'Fail', PRS: 'Fixed at test', MINOR: 'Minor', ADVISORY: 'Advisory', 'USER ENTERED': 'Note' })[t] || 'Note';

/* ----- the car, from above ----- */
// Tap a part to add a job there; parts with a job to do are shown in red.
function carSvg(c) {
  const hot = new Set(c.jobs.map(j => j.spot));
  if (hot.has('wheels')) ['wh-fd', 'wh-fp', 'wh-rd', 'wh-rp'].forEach(s => hot.add(s));
  const whole = hot.has('all') || hot.has('body');
  const z = (spot, shape) => `<g class="cspot${hot.has(spot) ? ' hot' : ''}" data-spot="${spot}" tabindex="0" role="button" aria-label="${esc(CAR_SPOTS[spot])}"><title>${esc(CAR_SPOTS[spot])}</title>${shape}</g>`;
  const r = (x, y, w, h, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
  return `<svg class="carsvg" viewBox="-2 0 128 236" style="--cc:${esc(c.colour)}" aria-label="${esc(carName(c))} from above">
    <text x="62" y="8" class="clbl" text-anchor="middle">FRONT</text>
    <text x="0" y="0" class="clbl" transform="translate(121 118) rotate(90)" text-anchor="middle">DRIVER</text>
    ${z('wh-fp', r(9, 46, 13, 32, 4))}${z('wh-fd', r(102, 46, 13, 32, 4))}${z('wh-rp', r(9, 156, 13, 32, 4))}${z('wh-rd', r(102, 156, 13, 32, 4))}
    <g class="cbody${whole ? ' hot' : ''}" data-spot="body">${r(20, 14, 84, 208, 34)}</g>
    ${z('front', r(30, 15, 64, 13, 7))}${z('bonnet', r(30, 31, 64, 36, 8))}
    ${z('screen', '<path d="M31 71h62l-6 16H37z"/>')}${z('dash', r(36, 90, 52, 7, 3))}
    ${z('seat-p', r(35, 101, 23, 27, 6))}${z('seat-d', r(66, 101, 23, 27, 6))}
    ${z('rear-p', r(35, 135, 23, 27, 6))}${z('rear-d', r(66, 135, 23, 27, 6))}
    <path class="cglass" d="M37 168h50l6 13H31z"/>
    ${z('boot', r(30, 184, 64, 20, 7))}${z('rear', r(30, 207, 64, 13, 7))}
  </svg>`;
}

/* ----- drawing ----- */
function carPlate(c) { return c.reg ? `<span class="plate">${esc(carRegNice(c.reg))}</span>` : ''; }
function carJobRow(c, j) {
  return `<button class="cjob" data-c="job" data-j="${j.id}"><span class="dot"></span><span class="t"><b>${j.kind ? `<span class="cdue ${carItemCls(j.kind)} jtag">MOT ${carItemName(j.kind).toLowerCase()}</span>` : ''}${esc(j.title)}</b><small>${esc([CAR_SPOTS[j.spot], j.note].filter(Boolean).join(' · '))}</small></span><span class="cdone" data-c="job-done" data-j="${j.id}" role="button" aria-label="Mark done" title="Mark done">${ico('check')}</span></button>`;
}
function carDueRow(c, k) {
  const i = carDueInfo(k, c.dues[k]), note = c.dues[k].note;
  return `<button class="crow" data-c="due" data-k="${k}"><span class="t"><b>${CAR_DUE_NAME[k]}</b><small>${esc(i.text)}${note ? ' · ' + esc(note) : ''}</small></span><span class="cdue ${i.cls}">${esc(i.chip)}</span></button>`;
}
function carHistory(c) {
  const items = c.log.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return `<details class="chist"><summary>Work history (${items.length})</summary>${items.length ? items.map(e => `<div class="hrow"><span class="t"><b>${esc(e.text)}</b><small>${esc([carOk(e.date) ? carDate(e.date) : '', e.spot ? CAR_SPOTS[e.spot] : '', e.miles ? carNum(e.miles) + ' miles' : ''].filter(Boolean).join(' · '))}</small></span>${e.cost ? `<span class="mono">${gbp(e.cost)}</span>` : ''}<button class="iconbtn sm" data-c="log-del" data-l="${e.id}" aria-label="Remove" title="Remove">${ico('trash')}</button></div>`).join('') : '<p class="note">Jobs you finish and things you renew show up here.</p>'}</details>`;
}
function carCard(c) {
  const m = carLatestMiles(c), last = carMotsSorted(c)[0];
  const adv = last ? last.items.length : 0;
  return `<div class="card carcard" data-car="${c.id}">
    <div class="ctop"><div><h3>${esc(carName(c))}</h3>${carPlate(c)}</div><button class="btn sm" data-c="edit">Edit</button></div>
    <div class="cmain">
      <div class="cpic">${carSvg(c)}</div>
      <div class="ctodo">
        <div class="ch"><b>To do</b><span>${c.jobs.length || ''}</span></div>
        ${c.jobs.map(j => carJobRow(c, j)).join('') || '<p class="note" style="margin:2px 0 8px">Nothing to do. 👍</p>'}
        <button class="linkbtn" data-c="add-job">+ Add a job</button>
        <p class="note">Tap the car to add a job in that spot.</p>
      </div>
    </div>
    <div class="crows">
      ${CAR_DUES.map(([k]) => carDueRow(c, k)).join('')}
      <button class="crow" data-c="miles"><span class="t"><b>Mileage</b><small>${m ? `${carNum(m.miles)} miles · ${carDate(m.date)}${m.src === 'mot' ? ' (MOT)' : ''}` : 'Not logged yet'}</small></span><span class="cdue info">Update</span></button>
      ${(() => { const k = carCosts(c); return `<button class="crow" data-c="costs"><span class="t"><b>Running costs</b><small>${k.total ? `≈ ${gbp(k.total)} ${k.days >= 330 ? 'in the last year' : `since ${carDate(k.since)}`}${k.perMile && !k.needMpg ? ` · ${carPence(k.perMile)} a mile` : ''}${k.needMpg ? (c.fuel === 'electric' ? ' · add its miles per kWh for charging' : ' · add its MPG for fuel') : ''}` : k.needMpg ? (c.fuel === 'electric' ? 'Add its miles per kWh to estimate charging' : 'Add its MPG to estimate fuel') : `Log the mileage to estimate ${c.fuel === 'electric' ? 'charging' : 'fuel'}`}</small></span>${ico('chevr')}</button>`; })()}
      <button class="crow" data-c="go-mot"><span class="t"><b>MOT history</b><small>${last ? `${last.result === 'PASS' ? 'Passed' : 'Failed'} ${carOk(last.date) ? carDate(last.date) : ''}${adv ? ` · ${plural(adv, 'advisory', 'advisories')}` : ''}` : 'Paste it from gov.uk or look it up'}</small></span>${ico('chevr')}</button>
    </div>
    ${carHistory(c)}
    <div class="clinks"><a href="https://www.gov.uk/check-mot-history" target="_blank" rel="noopener">Check MOT history on gov.uk</a><a href="https://www.gov.uk/check-vehicle-tax" target="_blank" rel="noopener">Check road tax on gov.uk</a></div>
  </div>`;
}
function carEmpty() {
  return `<div class="card empty"><div class="bigmark" style="color:#fff;display:grid;place-items:center">${CAR_ICON}</div>
    <h3 style="justify-content:center">Keep on top of the cars</h3>
    <p class="note" style="max-width:420px;margin:0 auto 18px">When the MOT, service, road tax, insurance and breakdown cover are due, jobs that need doing, the mileage and the MOT history with its advisories. Shared with your household’s phones.</p>
    <button class="btn solid big" data-c="new">${ico('plus')}Add a car</button></div>`;
}
function carGarage() {
  return S.cars.map(carCard).join('') + `<button class="btn" data-c="new" style="justify-self:start">${ico('plus')}Add another car</button>`;
}
function carJobsTab() {
  const open = S.cars.filter(c => c.jobs.length);
  const done = S.cars.flatMap(c => c.log.filter(e => e.kind === 'job').map(e => ({ c, e }))).sort((a, b) => (b.e.date || '').localeCompare(a.e.date || '')).slice(0, 15);
  return `${open.length ? open.map(c => `<div class="card" data-car="${c.id}"><h3>${esc(carName(c))} ${carPlate(c)}<span class="sub">${plural(c.jobs.length, 'job')}</span></h3>${c.jobs.map(j => carJobRow(c, j)).join('')}<button class="linkbtn" data-c="add-job">+ Add a job</button></div>`).join('')
    : `<div class="card"><h3>Jobs to do</h3><p class="note" style="margin:0">Nothing needs doing. Add a job from a car’s picture on the Cars tab, or from an MOT advisory.</p>${S.cars.map(c => `<div data-car="${c.id}" style="margin-top:10px"><button class="btn sm" data-c="add-job">${ico('plus')}Job for ${esc(carName(c))}</button></div>`).join('')}</div>`}
    ${done.length ? `<div class="card"><h3>Done lately</h3>${done.map(({ c, e }) => `<div class="hrow"><span class="t"><b>${esc(e.text)}</b><small>${esc([carName(c), carOk(e.date) ? carDate(e.date) : '', e.miles ? carNum(e.miles) + ' miles' : ''].filter(Boolean).join(' · '))}</small></span>${e.cost ? `<span class="mono">${gbp(e.cost)}</span>` : ''}</div>`).join('')}</div>` : ''}`;
}
function carDueTab() {
  const all = carAllDues(), set = all.filter(x => x.info.days !== Infinity);
  return `<div class="card"><h3>Coming up<span class="sub">${set.length} dates</span></h3>
    ${all.map(x => `<button class="crow" data-car="${x.car.id}" data-c="due" data-k="${x.k}"><span class="t"><b>${x.label} <span class="muted">· ${esc(carName(x.car))}</span></b><small>${esc(x.info.text)}${x.d.note ? ' · ' + esc(x.d.note) : ''}</small></span><span class="cdue ${x.info.cls}">${esc(x.info.chip)}</span></button>`).join('')}
    ${set.length ? `<div class="actions" style="margin-top:14px"><button class="btn" data-c="ics">${ico('calendar')}Add to calendar</button></div><p class="note">Puts every date in your phone’s calendar, with reminders two weeks and a day before. Do it again after you change a date.</p>` : ''}</div>`;
}
function carMilesChart(c) {
  const pts = c.miles.slice().sort((a, b) => a.date.localeCompare(b.date) || a.miles - b.miles);
  if (pts.length < 2) return '';
  const t0 = fromIso(pts[0].date).getTime(), t1 = fromIso(pts[pts.length - 1].date).getTime() || t0 + 1;
  const lo = Math.min(...pts.map(p => p.miles)), hi = Math.max(...pts.map(p => p.miles)) || 1;
  const X = t => 6 + (t - t0) / Math.max(1, t1 - t0) * 288, Yv = v => 70 - (v - lo) / Math.max(1, hi - lo) * 60;
  const xy = pts.map(p => `${X(fromIso(p.date).getTime()).toFixed(1)},${Yv(p.miles).toFixed(1)}`);
  const yrs = (t1 - t0) / (365.25 * DAY), per = yrs > 0.25 ? (pts[pts.length - 1].miles - pts[0].miles) / yrs : 0;
  return `<svg class="cchart" viewBox="0 0 300 76" preserveAspectRatio="none"><polyline points="${xy.join(' ')}"/>${xy.map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2.6"/>`).join('')}</svg>
    ${per > 0 ? `<p class="note">About <b>${carNum(per)} miles a year</b> since ${carDate(pts[0].date)}.</p>` : ''}`;
}
function carMotTab() {
  if (!carById(carSel)) carSel = S.cars[0].id;
  const c = carById(carSel), tests = carMotsSorted(c);
  const chips = S.cars.length > 1 ? `<div class="listbar">${S.cars.map(x => `<button class="lchip${x.id === c.id ? ' on' : ''}" data-c="pick" data-id="${x.id}">${esc(carName(x))}</button>`).join('')}</div>` : '';
  const jobFor = new Set(c.jobs.map(j => j.mot).concat(c.log.map(e => e.mot)).filter(Boolean));
  const test = (t, open) => `<div class="mot">
    <div class="moth"><b>${carOk(t.date) ? carDate(t.date) : 'Test'}</b><span class="cdue ${t.result === 'PASS' ? 'ok' : 'late'}">${t.result === 'PASS' ? 'Pass' : 'Fail'}</span>${t.miles ? `<span class="mono">${carNum(t.miles)} ${t.unit === 'km' ? 'km' : 'miles'}</span>` : ''}</div>
    ${t.expiry ? `<small class="muted">Expires ${carDate(t.expiry)}</small>` : ''}
    ${t.items.length ? `<ul>${t.items.map((it, i) => { const key = `${t.id}:${i}`; return `<li><span class="cdue ${carItemCls(it.type)}">${carItemName(it.type)}</span><span class="tx">${esc(it.text)}</span>${it.type === 'PRS' ? '' : jobFor.has(key) ? '<span class="muted added">Job added</span>' : `<button class="btn sm" data-c="adv-job" data-t="${esc(t.id)}" data-i="${i}">+ Job</button>`}</li>`; }).join('')}</ul>` : open ? '<p class="note">No advisories or defects. 🎉</p>' : ''}
  </div>`;
  return `${chips}
    <div class="card" data-car="${c.id}"><h3>MOT history ${carPlate(c)}</h3>
      <div class="actions"><button class="btn solid" data-c="lookup">${ico('search')}Look it up</button><button class="btn" data-c="paste">Paste from gov.uk</button></div>
      <p class="note">Brings in each test’s mileage, advisories and defects, and the next MOT date. The latest test’s advisories and defects go on the to-do list by themselves; add an older one with <b>+ Job</b>.</p>
      ${tests.length ? tests.slice(0, 3).map((t, i) => test(t, i === 0)).join('') + (tests.length > 3 ? `<details class="chist"><summary>Older tests (${tests.length - 3})</summary>${tests.slice(3).map(t => test(t, false)).join('')}</details>` : '') : '<p class="note">No MOT history yet.</p>'}
    </div>
    <div class="card" data-car="${c.id}"><h3>Mileage<span class="sub">${c.miles.length ? carNum(carLatestMiles(c).miles) + ' miles' : ''}</span></h3>
      ${carMilesChart(c)}
      ${c.miles.slice().sort((a, b) => b.date.localeCompare(a.date) || b.miles - a.miles).slice(0, 8).map(m => `<div class="hrow"><span class="t"><b class="mono">${carNum(m.miles)} miles</b><small>${carDate(m.date)} · ${m.src === 'mot' ? 'from the MOT' : 'logged'}</small></span><button class="iconbtn sm" data-c="miles-del" data-m="${m.id}" aria-label="Remove" title="Remove">${ico('trash')}</button></div>`).join('') || '<p class="note" style="margin:0 0 10px">No readings yet. MOT tests bring theirs in too.</p>'}
      <div class="actions" style="margin-top:10px"><button class="btn" data-c="miles">${ico('plus')}Log mileage</button></div>
    </div>`;
}

function renderCars() {
  if (!carWired) { carWired = true; $('carBody').addEventListener('click', carClick); $('carBody').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.cspot')) { e.preventDefault(); carClick(e); } }); }
  const sub = { garage: 'MOT, tax, insurance and jobs', jobs: 'What needs doing to the cars', due: 'Every date, soonest first', mot: 'MOT history, advisories and mileage' }[carTab];
  $('viewSub').textContent = sub;
  $('carBody').innerHTML = !S.cars.length ? carEmpty() : ({ garage: carGarage, jobs: carJobsTab, due: carDueTab, mot: carMotTab })[carTab]();
}
function carBadge() {
  const n = carSoon().length;
  document.querySelectorAll('.cnt-car-a').forEach(e => { e.hidden = !n || (typeof view !== 'undefined' && view === 'cars'); e.textContent = n; });
  document.querySelectorAll('.cnt-car-due').forEach(e => { e.hidden = !n; e.textContent = n; });
}
function goCars(t) {
  if (CAR_TABS.includes(t)) carTab = t;
  try { localStorage.setItem('shop_cartab', carTab); } catch {}
  setView('cars');
}

/* ----- taps ----- */
function carClick(e) {
  const spot = e.target.closest('.cspot, .cbody');
  const b = spot || e.target.closest('[data-c]');
  if (!b) return;
  const holder = b.closest('[data-car]'), c = holder ? carById(holder.dataset.car) : null;
  if (spot) { e.stopPropagation(); return c && carJobSheet(c, null, spot.dataset.spot); }
  const a = b.dataset.c;
  if (a === 'new') return carEditSheet(null);
  if (a === 'ics') return carIcs();
  if (a === 'pick') { carSel = b.dataset.id; return renderCars(); }
  if (!c) return;
  if (a === 'edit') return carEditSheet(c);
  if (a === 'add-job') return carJobSheet(c, null, '');
  if (a === 'job-done') { e.stopPropagation(); const j = c.jobs.find(x => x.id === b.dataset.j); return j && carDoneSheet(c, j); }
  if (a === 'job') { const j = c.jobs.find(x => x.id === b.dataset.j); return j && carJobSheet(c, j); }
  if (a === 'due') return carDueSheet(c, b.dataset.k);
  if (a === 'miles') return carMilesSheet(c);
  if (a === 'costs') return carCostSheet(c);
  if (a === 'go-mot') { carSel = c.id; return goCars('mot'); }
  if (a === 'lookup') return carLookup(c);
  if (a === 'paste') return carPasteSheet(c);
  if (a === 'log-del') { const l = c.log.find(x => x.id === b.dataset.l); return l && withUndo(`Removed ${l.text}`, () => { c.log = c.log.filter(x => x !== l); }); }
  if (a === 'miles-del') return withUndo('Removed that reading', () => { c.miles = c.miles.filter(x => x.id !== b.dataset.m); });
  if (a === 'adv-job') {
    const t = c.mots.find(x => x.id === b.dataset.t), it = t && t.items[+b.dataset.i];
    if (!it) return;
    c.jobs.push(carJobFromMot(t, +b.dataset.i));
    save(); render(); toast(`Added to ${carName(c)}’s jobs`);
  }
}

/* ----- sheets ----- */
function carCostSheet(c) {
  const k = carCosts(c), f = CAR_FUEL[c.fuel];
  const row = (label, sub, v) => `<div class="hrow"><span class="t"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="mono">${v}</span></div>`;
  openSheet({
    title: `Running costs · ${carName(c)}`,
    body: `<p class="note" style="margin:0 0 8px">${k.days >= 330 ? 'The last 12 months.' : `Since ${carDate(k.since)}, ${plural(k.days, 'day')}.`} ${c.fuel === 'electric' ? 'Charging' : 'Fuel'} is an estimate from the mileage you’ve logged (and the MOT readings), the car’s ${c.fuel === 'electric' ? 'miles per kWh' : 'MPG'} and the price you’ve set.</p>
      ${row('Miles driven', k.milesYear && k.days < 330 ? `about ${carNum(k.milesYear)} a year` : '', k.miles ? carNum(k.miles) : '—')}
      ${row(c.fuel === 'electric' ? 'Charging' : 'Fuel', f && c.mpg ? `${c.mpg} ${c.fuel === 'electric' ? 'miles per kWh' : 'mpg'} · ${carPence(k.price)} per ${f.unit}` : `<a href="#" data-c="edit">${c.fuel === 'electric' ? 'Add its miles per kWh' : 'Add its fuel and MPG'}</a>`, k.fuel ? '≈ ' + gbp(k.fuel) : '—')}
      ${row('Jobs and repairs', 'from the work history', k.jobs ? gbp(k.jobs) : '—')}
      ${row('MOT, tax, insurance and so on', 'renewals with a cost', k.renew ? gbp(k.renew) : '—')}
      ${row('<span style="font-size:15px">Total</span>', k.perMile && !k.needMpg ? `${carPence(k.perMile)} a mile` : '', k.total ? '≈ ' + gbp(k.total) : '—')}
      ${k.perYear && k.days < 330 ? `<p class="note">At this rate, about <b>${gbp(k.perYear)} a year</b>.</p>` : ''}
      <p class="note">Log the mileage now and then (or after filling up) and this gets more accurate. Costs only count if you put them in when you tick a job done or renew something.</p>`,
    foot: `<span></span><div class="actions"><button class="btn" id="kEdit">${c.fuel === 'electric' ? 'Charging and miles per kWh' : 'Fuel and MPG'}</button><button class="btn solid" data-close>Done</button></div>`,
    mount: body => {
      $('kEdit').onclick = () => carEditSheet(c);
      body.querySelectorAll('[data-c="edit"]').forEach(a => { a.onclick = e => { e.preventDefault(); carEditSheet(c); }; });
    },
  });
}

function carEditSheet(c) {
  const isNew = !c, x = c || carBlank();
  const dueField = k => `<div class="field"><label for="cd-${k}">${CAR_DUE_NAME[k]} due</label><input class="input" type="date" id="cd-${k}" value="${esc(x.dues[k].date)}"></div>`;
  openSheet({
    title: isNew ? 'Add a car' : `Edit ${carName(x)}`,
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field"><label for="cName">Name</label><input class="input" id="cName" value="${esc(x.name)}" placeholder="e.g. Audi A3" autofocus></div>
      <div class="field"><label for="cReg">Number plate</label><input class="input plate-in" id="cReg" value="${esc(carRegNice(x.reg))}" placeholder="AB12 CDE" autocapitalize="characters" autocomplete="off"></div>
      <div class="field full"><label>Colour (for the picture)</label><div class="cswatch">${CAR_COLOURS.map(([v, n]) => `<button type="button" data-col="${v}" class="${v === x.colour ? 'on' : ''}" style="--sw:${v}" title="${n}" aria-label="${n}"></button>`).join('')}</div></div>
      <div class="field"><label for="cFuel">Fuel</label><select class="input" id="cFuel"><option value="">Not sure</option>${CAR_FUELS.map(([k, n]) => `<option value="${k}"${k === x.fuel ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label for="cMpg" id="cMpgL">${x.fuel === 'electric' ? 'Miles per kWh' : 'Miles per gallon (MPG)'}</label><input class="input" id="cMpg" inputmode="decimal" value="${x.mpg || ''}" placeholder="${x.fuel === 'electric' ? 'e.g. 3.5' : 'e.g. 45'}"></div>
      <div class="field"><label for="cPrice" id="cPriceL">${x.fuel === 'electric' ? 'Price per kWh' : 'Fuel price per litre'}</label><div class="money"><input class="input" id="cPrice" inputmode="decimal" value="${x.fuelPrice || ''}" placeholder="${(CAR_FUEL[x.fuel] || CAR_FUEL.petrol).price.toFixed(2)}"></div></div>
      ${CAR_DUES.map(([k]) => dueField(k)).join('')}
      <div class="field full"><label class="chk" style="margin:0"><input type="checkbox" id="cNoCover"${x.dues.cover.none ? ' checked' : ''}><span class="nm">No breakdown cover</span></label></div>
    </div>
    <p class="note">Leave anything empty if you don’t know it yet. With the number plate, <b>MOT history</b> can fill in the MOT date, fuel and mileage for you. MPG and the fuel price are for estimating what it costs to run: your car’s dashboard usually shows its average MPG (or, for an electric car, miles per kWh: a Nissan Leaf typically does 3.5 to 4.5). For charging, use what you pay per kWh at home (an EV tariff is often 7p to 10p overnight, a standard one about 25p); public rapid chargers are more like 70p to 80p.</p>`,
    foot: `${isNew ? '<span></span>' : `<button class="btn danger" id="cDel">${ico('trash')}Remove car</button>`}<div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="cSave">${isNew ? 'Add car' : 'Save'}</button></div>`,
    mount: body => {
      let col = x.colour;
      // a car called "Nissan Leaf" (or another electric car) gets Electric picked for it
      $('cName').addEventListener('input', () => { if (!$('cFuel').value && carFuelGuess($('cName').value) === 'electric') { $('cFuel').value = 'electric'; $('cFuel').onchange(); } });
      $('cFuel').onchange = () => {
        const e = $('cFuel').value === 'electric', f = CAR_FUEL[$('cFuel').value] || CAR_FUEL.petrol;
        $('cMpgL').textContent = e ? 'Miles per kWh' : 'Miles per gallon (MPG)'; $('cMpg').placeholder = e ? 'e.g. 3.5' : 'e.g. 45';
        $('cPriceL').textContent = e ? 'Price per kWh' : 'Fuel price per litre'; $('cPrice').placeholder = f.price.toFixed(2);
      };
      body.querySelector('.cswatch').onclick = e => { const s = e.target.closest('[data-col]'); if (!s) return; col = s.dataset.col; body.querySelectorAll('.cswatch button').forEach(q => q.classList.toggle('on', q === s)); };
      if ($('cDel')) $('cDel').onclick = () => confirmSheet({ title: `Remove ${carName(x)}?`, text: 'Its dates, jobs, history and mileage go too.', ok: 'Remove', danger: true,
        onOk: () => withUndo(`Removed ${carName(x)}`, () => { S.cars = S.cars.filter(q => q.id !== x.id); }) });
      $('cSave').onclick = () => {
        const name = capFirst($('cName').value), reg = carReg($('cReg').value);
        if (!name && !reg) { toast('Give it a name or a number plate'); return $('cName').focus(); }
        const mpg = $('cMpg').value.trim() ? Number($('cMpg').value) : 0, price = carMoney($('cPrice').value);
        if (!(mpg >= 0 && mpg < 1000)) { toast('That MPG doesn’t look right', { err: true }); return $('cMpg').focus(); }
        if (price === false || price > 20) { toast('That price doesn’t look right', { err: true }); return $('cPrice').focus(); }
        Object.assign(x, { name, reg, colour: col, fuel: $('cFuel').value || (carFuelGuess(name) === 'electric' ? 'electric' : ''), mpg, fuelPrice: price || 0 });
        for (const [k] of CAR_DUES) x.dues[k].date = $('cd-' + k).value || '';
        x.dues.cover.none = $('cNoCover').checked && !x.dues.cover.date;
        if (isNew) { S.cars.push(x); carSel = x.id; }
        save(); closeSheet();
        if (isNew) { carTab = 'garage'; goCars('garage'); toast(`${carName(x)} added`); } else render();
      };
    },
  });
}

function carJobSheet(c, j, spot) {
  const isNew = !j;
  const x = j || { title: '', spot: spot || '', note: '' };
  openSheet({
    title: isNew ? `New job · ${carName(c)}` : 'Edit job',
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field full"><label for="jTitle">What needs doing</label><input class="input" id="jTitle" value="${esc(x.title)}" placeholder="e.g. Brake pad warning light is on" autofocus></div>
      <div class="field"><label for="jSpot">Where</label><select class="input" id="jSpot"><option value="">Not a particular spot</option>${Object.entries(CAR_SPOTS).map(([k, n]) => `<option value="${k}"${k === x.spot ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label for="jNote">Note</label><input class="input" id="jNote" value="${esc(x.note)}" placeholder="e.g. booked in for Tuesday"></div>
    </div>`,
    foot: isNew ? `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="jSave">Add job</button></div>`
      : `<button class="btn danger" id="jDel">${ico('trash')}Delete</button><div class="actions"><button class="btn" id="jDone">${ico('check')}Done</button><button class="btn solid" id="jSave">Save</button></div>`,
    mount: () => {
      $('jSave').onclick = () => {
        const title = capFirst($('jTitle').value);
        if (!title) return $('jTitle').focus();
        Object.assign(x, { title, spot: $('jSpot').value, note: $('jNote').value.trim() });
        if (isNew) c.jobs.push({ id: uid(), added: Date.now(), ...x });
        save(); closeSheet(); render();
      };
      if ($('jDel')) $('jDel').onclick = () => { closeSheet(); withUndo(`Deleted ${j.title}`, () => { c.jobs = c.jobs.filter(q => q.id !== j.id); if (j.mot && !c.skip.some(x => x.id === j.mot)) c.skip.push({ id: j.mot }); }); };
      if ($('jDone')) $('jDone').onclick = () => carDoneSheet(c, j);
    },
  });
}

function carDoneSheet(c, j) {
  const m = carLatestMiles(c);
  openSheet({
    title: 'Job done 🔧',
    body: `<p style="margin:4px 0 14px"><b>${esc(j.title)}</b>${j.spot ? `<br><small class="muted">${esc(CAR_SPOTS[j.spot])}</small>` : ''}</p>
      <div class="fgrid">
        <div class="field"><label for="dDate">When</label><input class="input" type="date" id="dDate" value="${todayIso()}"></div>
        <div class="field"><label for="dCost">Cost (optional)</label><div class="money"><input class="input" id="dCost" inputmode="decimal" placeholder="0.00"></div></div>
        <div class="field full"><label for="dMiles">Mileage (optional)</label><input class="input" id="dMiles" inputmode="numeric" placeholder="${m ? 'last ' + carNum(m.miles) : 'e.g. 45120'}"></div>
      </div>`,
    foot: `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="dSave">${ico('check')}Mark done</button></div>`,
    mount: () => {
      $('dSave').onclick = () => {
        const cost = carMoney($('dCost').value), miles = carMilesIn($('dMiles').value), date = $('dDate').value || todayIso();
        if (cost === false) { toast('That cost doesn’t look right', { err: true }); return $('dCost').focus(); }
        if (miles === false) { toast('That mileage doesn’t look right', { err: true }); return $('dMiles').focus(); }
        closeSheet();
        withUndo(`Done: ${j.title}`, () => {
          c.jobs = c.jobs.filter(q => q.id !== j.id);
          c.log.push({ id: uid(), kind: 'job', date, text: j.title, spot: j.spot || '', cost: cost || 0, miles: miles || 0, ...(j.mot ? { mot: j.mot } : {}) });
          if (miles) c.miles.push({ id: uid(), date, miles, src: 'you' });
        });
      };
    },
  });
}
const carMoney = s => { const v = String(s).replace(/[£,\s]/g, ''); if (!v) return 0; const n = parseFloat(v); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : false; };
const carMilesIn = s => { const v = String(s).replace(/[,\s]|miles?|mi/gi, ''); if (!v) return 0; const n = parseInt(v, 10); return /^\d+$/.test(v) && n > 0 && n < 2e6 ? n : false; };

function carDueSheet(c, k) {
  const d = c.dues[k], label = CAR_DUE_NAME[k], months = k === 'tax' ? [6, 12] : [12];
  const notePh = { mot: 'e.g. garage', service: 'e.g. garage, or every 12,000 miles', tax: 'e.g. direct debit', ins: 'e.g. insurer and policy number', cover: 'e.g. AA, RAC' }[k];
  openSheet({
    title: `${label} · ${carName(c)}`,
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field"><label for="uDate">Due</label><input class="input" type="date" id="uDate" value="${esc(d.date)}"></div>
      <div class="field"><label for="uNote">Note</label><input class="input" id="uNote" value="${esc(d.note)}" placeholder="${notePh}"></div>
      ${k === 'cover' ? `<div class="field full"><label class="chk" style="margin:0"><input type="checkbox" id="uNone"${d.none ? ' checked' : ''}><span class="nm">No breakdown cover</span></label></div>` : ''}
    </div>
    ${carOk(d.date) ? `<div class="renew"><b>Done it?</b><p class="note" style="margin:4px 0 10px">Moves the date on and adds it to the work history.</p>
      <div class="fgrid"><div class="field"><label for="uCost">Cost (optional)</label><div class="money"><input class="input" id="uCost" inputmode="decimal" placeholder="0.00"></div></div>
      <div class="field"><label>&nbsp;</label><div class="actions">${months.map(n => `<button class="btn solid" data-renew="${n}">${ico('check')}${k === 'mot' ? 'Passed' : 'Renewed'}${months.length > 1 ? `, ${n === 6 ? '6 months' : '1 year'}` : ''}</button>`).join('')}</div></div></div></div>` : ''}`,
    foot: `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="uSave">Save</button></div>`,
    mount: body => {
      $('uSave').onclick = () => {
        d.date = $('uDate').value || ''; d.note = $('uNote').value.trim();
        if ($('uNone')) d.none = $('uNone').checked && !d.date;
        save(); closeSheet(); render();
      };
      body.querySelectorAll('[data-renew]').forEach(b => b.onclick = () => {
        const cost = carMoney($('uCost').value);
        if (cost === false) { toast('That cost doesn’t look right', { err: true }); return $('uCost').focus(); }
        const n = +b.dataset.renew, from = $('uDate').value || d.date, next = carAddMonths(from, n);
        d.note = $('uNote').value.trim();
        closeSheet();
        withUndo(`${label} moved on to ${carDate(next)}`, () => {
          d.date = next; d.none = false;
          c.log.push({ id: uid(), kind: 'renew', due: k, date: todayIso(), text: k === 'mot' ? 'MOT passed' : k === 'service' ? 'Serviced' : `${label} renewed`, cost: cost || 0 });
        });
      });
    },
  });
}

function carMilesSheet(c) {
  const m = carLatestMiles(c);
  openSheet({
    title: `Mileage · ${carName(c)}`,
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field"><label for="mMiles">Miles on the clock</label><input class="input" id="mMiles" inputmode="numeric" placeholder="${m ? 'last ' + carNum(m.miles) : 'e.g. 45120'}" autofocus></div>
      <div class="field"><label for="mDate">Date</label><input class="input" type="date" id="mDate" value="${todayIso()}"></div>
    </div>${m ? `<p class="note">Last reading: ${carNum(m.miles)} miles on ${carDate(m.date)}.</p>` : ''}`,
    foot: `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="mSave">Save</button></div>`,
    mount: () => {
      $('mSave').onclick = () => {
        const miles = carMilesIn($('mMiles').value);
        if (!miles) { toast('Type the miles on the clock', { err: miles === false }); return $('mMiles').focus(); }
        c.miles.push({ id: uid(), date: $('mDate').value || todayIso(), miles, src: 'you' });
        save(); closeSheet(); render(); toast(`${carNum(miles)} miles logged`);
      };
    },
  });
}

/* ----- MOT advisories → jobs ----- */
// the bit before the test manual reference, e.g. "Nearside Front Tyre worn close to legal limit (5.2.3 (e))"
const carShort = s => capFirst(String(s).replace(/\s*\(\d+(\.\d+)+[^]*\)\s*$/, '').replace(/\s+/g, ' ').trim()).slice(0, 140);
function carGuessSpot(t) {
  t = String(t).toLowerCase();
  const side = /nearside|n\/s/.test(t) ? 'p' : /offside|o\/s/.test(t) ? 'd' : '';
  const end = /\bfront\b/.test(t) ? 'f' : /\brear\b/.test(t) ? 'r' : '';
  if (/tyre|wheel|brake|disc|pad|caliper|suspension|shock|spring|coil|bush|track rod|ball joint|wishbone|drive shaft|cv /.test(t)) {
    if (side && end) return `wh-${end}${side}`;
    return 'wheels';
  }
  if (/windscreen|wiper|washer/.test(t)) return 'screen';
  if (/seat ?belt|seat/.test(t)) return side === 'p' ? (end === 'r' ? 'rear-p' : 'seat-p') : end === 'r' ? 'rear-d' : 'seat-d';
  if (/exhaust|silencer|number plate|registration plate|tow bar|rear bumper/.test(t)) return 'rear';
  if (/headlamp|headlight|front bumper|fog lamp|front/.test(t) && /lamp|light|bumper/.test(t)) return 'front';
  if (/oil|engine|coolant|battery|belt/.test(t)) return 'bonnet';
  if (/corrosion|corroded|body|door|sill|panel|mirror/.test(t)) return 'body';
  return 'all';
}

/* ----- bringing in MOT history ----- */
const CAR_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "16 April 2026", "16 Apr 2026", "2026-04-16", "2026.04.16"
function carDateIn(s) {
  let m = String(s).match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = String(s).match(/(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})/i);
  if (m) return `${m[3]}-${String(CAR_MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
const carType = s => { s = String(s || '').toUpperCase(); return s.includes('DANGER') ? 'DANGEROUS' : s.includes('MAJOR') ? 'MAJOR' : s.includes('MINOR') ? 'MINOR' : s.includes('PRS') ? 'PRS' : s.includes('FAIL') ? 'FAIL' : s.includes('ADVIS') ? 'ADVISORY' : s.includes('USER') ? 'USER ENTERED' : 'ADVISORY'; };
// The DVSA's own JSON (from the API, or pasted), as the app keeps it
function carFromApi(v) {
  const tests = (v.motTests || v.motTestHistory || []).map(t => ({
    id: String(t.motTestNumber || t.completedDate || uid()),
    date: carDateIn(t.completedDate || t.testDate || ''),
    result: /pass/i.test(t.testResult || '') ? 'PASS' : 'FAIL',
    miles: parseInt(String(t.odometerValue ?? '').replace(/\D/g, ''), 10) || 0,
    unit: /km/i.test(t.odometerUnit || '') ? 'km' : 'mi',
    expiry: carDateIn(t.expiryDate || ''),
    items: (t.defects || t.rfrAndComments || []).filter(d => d && d.text).map(d => ({ type: d.dangerous ? 'DANGEROUS' : carType(d.type), text: String(d.text).trim() })),
  }));
  return { tests, make: v.make || '', model: v.model || '', colour: v.primaryColour || '', fuel: v.fuelType || v.fuel || '', motDue: carDateIn(v.motTestDueDate || v.motTestExpiryDate || '') };
}
// Text copied from gov.uk's "Check MOT history" page. The page's wording has changed
// over the years, so this looks for the parts rather than an exact layout: each test
// starts at "Date tested", then a pass/fail, "Mileage", "MOT test number", "Expiry date",
// and lists of defects and advisories under headings that say what kind they are.
function carParseMot(text) {
  text = String(text || '').trim();
  if (!text) return null;
  if (/^[[{]/.test(text)) {
    try { const j = JSON.parse(text); const v = Array.isArray(j) ? j[0] : j; if (v && (v.motTests || v.motTestHistory)) return carFromApi(v); } catch {}
  }
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const starts = [];
  lines.forEach((l, i) => { if (/^(date tested|test date)\b/i.test(l)) starts.push(i); });
  if (!starts.length) return { tests: [] };
  const LABEL = /^(date tested|test date|test result|mileage|mot test number|test number|expiry date|test location|test centre|odometer|pass|passed|fail|failed|what |if you|check |find out|print|download|view |is (this|there)|help|cookies|accessibility|contact|terms|privacy|crown copyright|support links|get emails|report |how |this |you |your )/i;
  const tests = [];
  starts.forEach((s, n) => {
    const block = lines.slice(s, n + 1 < starts.length ? starts[n + 1] : lines.length);
    const after = (re, take) => { const i = block.findIndex(l => re.test(l)); if (i < 0) return ''; for (let j = i; j < Math.min(block.length, i + 3); j++) { const v = take(j === i ? block[j].replace(re, '') : block[j]); if (v) return v; } return ''; };
    const date = after(/^(date tested|test date):?/i, carDateIn);
    const res = block.slice(0, 6).find(l => /^(pass|passed|fail|failed)\b/i.test(l)) || block.find(l => /\b(passed|failed|PASS|FAIL)\b/.test(l)) || '';
    const mil = after(/^(mileage|odometer reading|odometer):?/i, l => { const m = l.match(/([\d,]{1,9})\s*(miles|mi|km|kilometres)?/i); return m ? m[0] : ''; });
    const mm = mil.match(/([\d,]+)\s*(km|kilometres)?/i);
    const num = after(/^(mot )?test number:?/i, l => (l.match(/[\d ]{6,}/) || [''])[0].replace(/\s/g, ''));
    const expiry = after(/^expiry date:?/i, carDateIn);
    const items = [];
    let type = '';
    for (const l of block) {
      const pre = l.match(/^(advisory|minor|major|dangerous|fail|prs|user entered)\b[:\s-]+(.{6,})$/i);
      if (pre && !/^(notice|items?)\b/i.test(pre[2])) { items.push({ type: carType(pre[1]), text: pre[2] }); continue; }
      const head = l.length < 90 && !/\(\d+\.\d/.test(l) && /(defect|advisor|monitor and repair|repair (immediately|as soon)|do not drive|reason(s|\(s\))? for (rejection|failure)|failure items|repaired during)/i.test(l);
      if (head) { type = /danger|do not drive/i.test(l) ? 'DANGEROUS' : /major/i.test(l) ? 'MAJOR' : /minor/i.test(l) ? 'MINOR' : /advis|monitor/i.test(l) ? 'ADVISORY' : /repaired during|prs/i.test(l) ? 'PRS' : /fail|rejection|repair immediately/i.test(l) ? 'MAJOR' : 'ADVISORY'; continue; }
      if (LABEL.test(l)) { type = ''; continue; }
      if (type && l.length > 6 && !carDateIn(l) && !/\?$/.test(l)) items.push({ type, text: l.replace(/^[•*-]\s*/, '') });
    }
    if (!date) return;
    tests.push({ id: num || date, date, result: /fail/i.test(res) ? 'FAIL' : 'PASS', miles: mm ? parseInt(mm[1].replace(/,/g, ''), 10) || 0 : 0, unit: mm && mm[2] ? 'km' : 'mi', expiry, items });
  });
  const fm = text.match(/fuel type\s*:?\s*\n?\s*([a-z][a-z /()-]*)/i);
  return { tests, fuel: fm ? fm[1].trim() : '' };
}
// Put what came in onto the car: tests, their mileage readings, the next MOT date
// (and tax date and make/model from a lookup). Says what changed.
function carApplyMot(c, got, ves) {
  const said = [];
  let added = 0;
  for (const t of got.tests || []) {
    const i = c.mots.findIndex(x => x.id === t.id || (x.date === t.date && x.miles === t.miles));
    if (i >= 0) c.mots[i] = { ...c.mots[i], ...t, id: c.mots[i].id }; else { c.mots.push(t); added++; }
    if (t.miles && carOk(t.date)) {
      const miles = t.unit === 'km' ? Math.round(t.miles * 0.621371) : t.miles, id = 'mot-' + t.id;
      if (!c.miles.some(m => m.id === id)) c.miles.push({ id, date: t.date, miles, src: 'mot' });
    }
  }
  if (added) said.push(plural(added, 'MOT test'));
  const expiries = (got.tests || []).map(t => t.expiry).filter(carOk).sort();
  const motNext = expiries.pop() || got.motDue || (ves && ves.motExpiry) || '';
  if (carOk(motNext) && (!carOk(c.dues.mot.date) || motNext > c.dues.mot.date)) { c.dues.mot.date = motNext; said.push(`MOT due ${carDate(motNext)}`); }
  if (ves && carOk(ves.taxDue) && ves.taxDue !== c.dues.tax.date) { c.dues.tax.date = ves.taxDue; said.push(`tax due ${carDate(ves.taxDue)}`); }
  const make = [got.make || (ves && ves.make) || '', got.model || ''].filter(Boolean).map(s => s.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase())).join(' ');
  if (!c.name && make) c.name = make;
  const fuel = carFuelGuess(got.fuel || (ves && ves.fuel) || c.name || make);
  if (!c.fuel && fuel) { c.fuel = fuel; said.push(`fuel: ${CAR_FUEL[fuel].name.toLowerCase()}`); }
  const jobs = carAutoJobs(c);
  if (jobs) said.push(`${plural(jobs, 'job')} from the latest MOT`);
  return said;
}
function carPasteSheet(c) {
  openSheet({
    title: `MOT history · ${carName(c)}`, wide: true,
    body: `<ol class="steps">
        <li>Open <a href="https://www.gov.uk/check-mot-history" target="_blank" rel="noopener">Check MOT history on gov.uk</a> and enter <b>${esc(carRegNice(c.reg) || 'the number plate')}</b>.</li>
        <li>Select all the text on the results page and copy it. (On a phone: press and hold some text, choose <b>Select All</b> if it’s offered, or drag to the end, then <b>Copy</b>.)</li>
        <li>Paste it here.</li></ol>
      <textarea class="input" id="pText" style="min-height:180px;font-size:13px" placeholder="Paste the MOT history here"></textarea>
      <p class="note" id="pSaw"></p>`,
    foot: `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="pGo" disabled>Bring it in</button></div>`,
    mount: () => {
      let got = null;
      $('pText').oninput = () => {
        got = carParseMot($('pText').value);
        const t = got ? got.tests : [], adv = t.reduce((n, x) => n + x.items.length, 0);
        $('pSaw').textContent = !$('pText').value.trim() ? '' : t.length
          ? `Found ${plural(t.length, 'test')}, latest ${carOk(t[0].date) ? carDate(t.slice().sort((a, b) => b.date.localeCompare(a.date))[0].date) : ''}, with ${plural(adv, 'advisory or defect', 'advisories and defects')}.`
          : 'Couldn’t find any tests in that. Copy the whole results page, including the “Date tested” parts.';
        $('pGo').disabled = !t.length;
      };
      $('pGo').onclick = () => {
        if (!got || !got.tests.length) return;
        const said = carApplyMot(c, got, null);
        save(); closeSheet(); carSel = c.id; render();
        toast(said.length ? `Brought in ${said.join(', ')}` : 'Up to date already');
      };
    },
  });
}
async function carLookup(c) {
  if (!c.reg) { toast('Add the number plate first'); return carEditSheet(c); }
  if (!Y) return openSheet({ title: 'Look up MOT history', body: `<p>Looking things up goes through your household’s own server, so it needs sharing turned on first: <b>Settings → Share between phones</b>.</p><p class="note">Or paste the MOT history from gov.uk instead. That works without it.</p>`, foot: `<span></span><div class="actions"><button class="btn" data-close>Close</button><button class="btn solid" id="lPaste">Paste instead</button></div>`, mount: () => { $('lPaste').onclick = () => carPasteSheet(c); } });
  toast('Looking up ' + carRegNice(c.reg) + '…');
  let r;
  try {
    const res = await fetch('/api/mot?reg=' + encodeURIComponent(c.reg), { headers: { 'x-household': Y.code }, cache: 'no-store' });
    r = await res.json().catch(() => ({}));
    if (!res.ok && r.setup !== false) throw new Error(r.error || 'The lookup didn’t work');
  } catch (e) { return toast(navigator.onLine ? (e.message || 'The lookup didn’t work') : 'You’re offline', { err: true }); }
  if (r.setup === false) return carSetupSheet(c);
  const mot = r.mot && !r.mot.error && !r.mot.notFound ? r.mot : null, ves = r.ves && !r.ves.error && !r.ves.notFound ? r.ves : null;
  const probs = [r.mot && r.mot.notFound && 'the MOT service doesn’t know that plate', r.ves && r.ves.notFound && 'the DVLA doesn’t know that plate', r.mot && r.mot.error && 'MOT: ' + r.mot.error, r.ves && r.ves.error && 'DVLA: ' + r.ves.error].filter(Boolean);
  const said = carApplyMot(c, mot || { tests: [] }, ves);
  save(); carSel = c.id; render();
  if (probs.length && !said.length) return toast(capFirst(probs.join('; ')), { err: true });
  toast(said.length ? `Updated: ${said.join(', ')}` : 'Already up to date');
}
function carSetupSheet(c) {
  openSheet({
    title: 'Automatic lookups aren’t set up', wide: true,
    body: `<p>Looking up MOT history and road tax by number plate uses two free government services. They need keys, which you apply for once:</p>
      <ol class="steps">
        <li><b>MOT history</b>: apply on the <a href="https://documentation.history.mot.api.gov.uk/" target="_blank" rel="noopener">DVSA MOT history API</a> page. They email a client ID, client secret, API key and token URL (it can take a few days).</li>
        <li><b>Road tax</b> (optional): register for the <a href="https://register-for-ves.driver-vehicle-licensing.api.gov.uk/" target="_blank" rel="noopener">DVLA Vehicle Enquiry Service</a> to get an API key.</li>
        <li>In Netlify, open the <b>shopping-list17</b> project → <b>Project configuration</b> → <b>Environment variables</b> and add <code>MOT_CLIENT_ID</code>, <code>MOT_CLIENT_SECRET</code>, <code>MOT_API_KEY</code>, <code>MOT_TOKEN_URL</code> (and <code>MOT_SCOPE</code> if they give you one), and <code>DVLA_API_KEY</code>. Then redeploy.</li></ol>
      <p class="note">The keys stay on the server; phones never see them. Until then, paste the MOT history from gov.uk: it brings in the same tests, mileage and advisories.</p>`,
    foot: `<span></span><div class="actions"><button class="btn" data-close>Close</button><button class="btn solid" id="sPaste">Paste instead</button></div>`,
    mount: () => { $('sPaste').onclick = () => carPasteSheet(c); },
  });
}

/* ----- calendar ----- */
function carIcs() {
  const ev = carAllDues().filter(x => carOk(x.d.date) && !x.d.none);
  if (!ev.length) return toast('Add some dates first');
  const e = s => String(s).replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Family app//Cars//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const x of ev) {
    const d = x.d.date.replace(/-/g, ''), end = addDays(x.d.date, 1).replace(/-/g, '');
    out.push('BEGIN:VEVENT', `UID:${x.car.id}-${x.k}-${d}@family-app`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${e(`${x.label} due: ${carName(x.car)}${x.car.reg ? ` (${carRegNice(x.car.reg)})` : ''}`)}`, ...(x.d.note ? [`DESCRIPTION:${e(x.d.note)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(`${x.label} due in 2 weeks`)}`, 'TRIGGER:-P14D', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(`${x.label} due tomorrow`)}`, 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT');
  }
  out.push('END:VCALENDAR');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([out.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'car-dates.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ----- the Home card ----- */
function carHomeCard(card) {
  if (!S.cars.length) return card('cars', CAR_ICON, 'Cars', '<div class="lines"><span>MOT, tax and insurance dates, jobs to do and mileage for the family’s cars.</span></div>', '<button class="btn solid" data-home="car:new">Add a car</button>');
  const all = carAllDues().filter(x => x.info.days !== Infinity), next = all[0];
  const jobs = S.cars.reduce((n, c) => n + c.jobs.length, 0), late = all.filter(x => x.info.days <= 0).length;
  const soon = all.filter(x => x.info.days <= 30).slice(next && next.info.days <= 30 ? 1 : 0, 3);
  return card('cars', CAR_ICON, 'Cars',
    `${next ? `<div class="big">${late ? `${late}<small>${late === 1 ? 'date' : 'dates'} late or due today</small>` : next.info.days <= 30 ? `${next.info.days}<small>${next.info.days === 1 ? 'day' : 'days'} to ${esc(next.label.toLowerCase())} · ${esc(carName(next.car))}</small>` : 'All good<small>nothing due for a month</small>'}</div>` : '<div class="big">No dates<small>add MOT, tax and insurance</small></div>'}
     <div class="lines">${soon.map(x => `<span>${esc(x.label)} · ${esc(carName(x.car))}: ${esc(x.info.chip.toLowerCase())}</span>`).join('')}${next && next.info.days > 30 ? `<span>Next: ${esc(next.label)} · ${esc(carName(next.car))}, ${esc(carDate(next.d.date))}</span>` : ''}<span>🔧 ${jobs ? `${plural(jobs, 'job')} to do` : 'No jobs to do'}</span></div>`,
    `<button class="btn solid" data-home="car:garage">${CAR_ICON}Open Cars</button><button class="btn" data-home="car:due">Due dates</button>`);
}
