'use strict';
/* ================= Family =================
   Birthdays and other yearly dates (anniversaries and so on), gift ideas for each
   person, and the household's renewals: passports, driving licences, home
   insurance, the boiler service, broadband and phone contracts, the TV licence,
   subscriptions. Kept in S.family, so it's shared between the household's phones
   like everything else. Not shown on a child's phone (gift ideas are secret).

   Reminders for these (and for Cars and chores) come from the server: see
   push.js and netlify/functions/remind.mts.

   This file only defines things; index.html's script calls them once it has loaded.
   Everything here is named fam… / FAM… so it can't clash with index.html's names. */

const FAM_TABS = ['soon', 'people', 'renew'];
const FAM_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// [kind, name, how often it comes round in months (0 = once)]
const FAM_KINDS = [
  ['passport', 'Passport', 120], ['licence', 'Driving licence', 120], ['home', 'Home insurance', 12], ['boiler', 'Boiler service', 12],
  ['broadband', 'Broadband', 12], ['phone', 'Phone contract', 24], ['tv', 'TV licence', 12], ['energy', 'Energy deal', 12],
  ['sub', 'Subscription', 12], ['pet', 'Pet insurance', 12], ['life', 'Life insurance', 12], ['other', 'Something else', 12],
];
const FAM_KIND = Object.fromEntries(FAM_KINDS.map(([k, n, e]) => [k, { name: n, every: e }]));
const FAM_EVERY = [[1, 'Every month'], [3, 'Every 3 months'], [6, 'Every 6 months'], [12, 'Every year'], [24, 'Every 2 years'], [36, 'Every 3 years'], [60, 'Every 5 years'], [120, 'Every 10 years'], [0, 'Just once']];
const FAM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M2.5 9h19v3.5h-19zM12 9v11.5"/><path d="M12 9c-1.6-3.6-5.6-4.4-5.6-1.8C6.4 9 12 9 12 9zM12 9c1.6-3.6 5.6-4.4 5.6-1.8C17.6 9 12 9 12 9z"/></svg>';

let famTab = 'soon', famWired = false;
try { const t = localStorage.getItem('shop_famtab'); if (FAM_TABS.includes(t)) famTab = t; } catch {}

/* ----- data ----- */
const famObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const famStr = (v, max = 200) => String(v ?? '').slice(0, max);
const famNum = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
const famMd = s => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s || '');
const famYear = v => { const n = Number(v); return Number.isInteger(n) && n > 1900 && n < 2200 ? n : null; };
const famIds = a => (Array.isArray(a) ? a : []).filter(x => famObj(x) && typeof x.id === 'string');
function famFix(f) {
  f = famObj(f) ? f : {};
  return {
    ...f,
    people: famIds(f.people).map(p => ({ ...p, name: famStr(p.name, 80), rel: famStr(p.rel, 60), bday: famMd(p.bday) ? p.bday : '', year: famYear(p.year),
      budget: famNum(p.budget), note: famStr(p.note, 400), ideas: famIds(p.ideas).map(i => ({ ...i, text: famStr(i.text), price: famNum(i.price), got: famYear(i.got), added: Number(i.added) || 0 })) })),
    dates: famIds(f.dates).map(d => ({ ...d, name: famStr(d.name, 80), md: famMd(d.md) ? d.md : '', year: famYear(d.year), note: famStr(d.note, 400) })),
    renew: famIds(f.renew).map(r => ({ ...r, name: famStr(r.name, 80), kind: FAM_KIND[r.kind] ? r.kind : 'other', date: carOk(r.date) ? r.date : '',
      every: FAM_EVERY.some(([m]) => m === Number(r.every)) ? Number(r.every) : 12, cost: famNum(r.cost), who: famStr(r.who, 80), note: famStr(r.note, 400),
      hist: famIds(r.hist).map(h => ({ ...h, date: carOk(h.date) ? h.date : '', cost: famNum(h.cost) })) })),
  };
}
const famPerson = id => S.family.people.find(p => p.id === id);
const famDate = id => S.family.dates.find(d => d.id === id);
const famRenewal = id => S.family.renew.find(r => r.id === id);

// The next time a day-and-month comes round, today included (29 Feb is 28 Feb in other years)
function famNext(md, from = todayIso()) {
  const y0 = +from.slice(0, 4);
  for (const y of [y0, y0 + 1]) {
    let [m, d] = md.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    if (d > last) d = last;
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (iso >= from) return iso;
  }
}
const famMdNice = md => { const [m, d] = md.split('-').map(Number); return `${d} ${FAM_MONTHS[m - 1]}`; };
const famDays = iso => Math.round((fromIso(iso) - fromIso(todayIso())) / DAY);
function famWhen(days) {
  if (days === 0) return { cls: 'late', chip: 'Today 🎉' };
  if (days === 1) return { cls: 'soon', chip: 'Tomorrow' };
  if (days <= 14) return { cls: 'soon', chip: `In ${days} days` };
  if (days <= 60) return { cls: 'info', chip: `In ${days} days` };
  return { cls: 'plain', chip: `In ${days} days` };
}
const famOrd = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// Everything with a date, soonest first: birthdays, other yearly dates and renewals
function famAll() {
  const out = [];
  for (const p of S.family.people) if (p.bday) {
    const on = famNext(p.bday), age = p.year ? +on.slice(0, 4) - p.year : null;
    out.push({ t: 'bday', id: p.id, on, days: famDays(on), title: `${p.name}’s birthday`, sub: `${famMdNice(p.bday)}${age ? ` · turns ${age}` : ''}`, age, p });
  }
  for (const d of S.family.dates) if (d.md) {
    const on = famNext(d.md), n = d.year ? +on.slice(0, 4) - d.year : null;
    out.push({ t: 'date', id: d.id, on, days: famDays(on), title: d.name, sub: `${famMdNice(d.md)}${n ? ` · ${famOrd(n)}` : ''}`, d });
  }
  for (const r of S.family.renew) if (r.date) {
    out.push({ t: 'renew', id: r.id, on: r.date, days: famDays(r.date), title: r.name, sub: [r.who, r.cost ? gbp(r.cost) : '', `due ${carDate(r.date)}`].filter(Boolean).join(' · '), r });
  }
  return out.sort((a, b) => a.days - b.days || a.title.localeCompare(b.title));
}
const famChip = x => x.t === 'renew' ? carDueInfo('', { date: x.on }) : famWhen(x.days);
// for the badge and Home: birthdays and dates in the next week, renewals late or in the next fortnight
const famSoon = () => famAll().filter(x => x.t === 'renew' ? x.days <= 14 : x.days <= 7);
const famYearCost = () => S.family.renew.reduce((a, r) => a + (r.cost && r.every ? r.cost * 12 / r.every : 0), 0);

/* ----- drawing ----- */
const famRow = x => {
  const c = famChip(x), ic = x.t === 'bday' ? '🎂' : x.t === 'date' ? '💍' : '📄';
  return `<button class="crow" data-f="${x.t}" data-id="${x.id}"><span class="fic">${ic}</span><span class="t"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span><span class="cdue ${c.cls}">${esc(c.chip)}</span></button>`;
};
function famEmpty() {
  return `<div class="card empty"><div class="emoji">🎁</div><h3>Birthdays, gifts and renewals</h3>
    <p class="muted">Everyone’s birthday with gift ideas for each, other yearly dates like anniversaries, and things that need renewing, like passports, home insurance and the boiler service.</p>
    <div class="actions" style="justify-content:center"><button class="btn solid" data-f="new-person">${ico('plus')}Add a person</button><button class="btn" data-f="new-renew">${ico('plus')}Add a renewal</button></div></div>`;
}
function famSoonTab() {
  const all = famAll();
  if (!all.length && !S.family.people.length) return famEmpty();
  const next = all.filter(x => x.days <= 60), later = all.filter(x => x.days > 60);
  return `<div class="card"><h3>Coming up<span class="sub">next 2 months</span></h3>
      ${next.map(famRow).join('') || '<p class="note" style="margin:0 0 6px">Nothing in the next two months. 🌤️</p>'}
      ${later.length ? `<details class="chist"><summary>Later (${later.length})</summary>${later.map(famRow).join('')}</details>` : ''}
      <div class="actions" style="margin-top:12px"><button class="btn" data-f="new-person">${ico('plus')}Person</button><button class="btn" data-f="new-date">${ico('plus')}Other date</button><button class="btn" data-f="new-renew">${ico('plus')}Renewal</button></div>
      ${all.length ? `<div class="actions" style="margin-top:6px"><button class="btn" data-f="ics">${ico('calendar')}Add to calendar</button></div><p class="note">Puts birthdays and dates in your phone’s calendar every year, and renewals on their due date, with reminders. To keep your calendar up to date by itself, see <b>Settings → Calendar</b>; for reminders from the app, <b>Settings → Reminders</b>.</p>` : ''}
    </div>`;
}
function famPersonCard(p) {
  const x = p.bday ? famAll().find(y => y.t === 'bday' && y.id === p.id) : null, c = x && famWhen(x.days), yr = new Date().getFullYear();
  const open = p.ideas.filter(i => !i.got), got = p.ideas.filter(i => i.got).sort((a, b) => b.got - a.got);
  const spent = got.filter(i => i.got === yr).reduce((a, i) => a + i.price, 0);
  return `<div class="card fperson" data-person="${p.id}">
    <div class="ctop"><div><h3>${esc(p.name)}${p.rel ? ` <span class="muted fsub">${esc(p.rel)}</span>` : ''}</h3>
      <small class="muted">${p.bday ? `🎂 ${esc(famMdNice(p.bday))}${x.age ? ` · turns ${x.age}` : ''}` : 'No birthday yet'}</small></div>
      <div class="factions">${c ? `<span class="cdue ${c.cls}">${esc(c.chip)}</span>` : ''}<button class="btn sm" data-f="edit-person">Edit</button></div></div>
    ${p.note ? `<p class="note" style="margin:0">${esc(p.note)}</p>` : ''}
    <div><div class="ch fch"><b>Gift ideas</b><span>${p.budget ? `budget ${gbp(p.budget)}${spent ? ` · ${gbp(spent)} spent this year` : ''}` : spent ? `${gbp(spent)} spent this year` : ''}</span></div>
      ${open.map(i => `<div class="hrow fidea"><button class="fbox" data-f="got" data-i="${i.id}" role="checkbox" aria-checked="false" aria-label="Bought ${esc(i.text)}" title="Mark bought"></button><span class="t"><b>${esc(i.text)}</b>${i.price ? `<small>${gbp(i.price)}</small>` : ''}</span><button class="iconbtn sm" data-f="idea" data-i="${i.id}" aria-label="Edit" title="Edit">${ico('edit')}</button></div>`).join('') || '<p class="note" style="margin:0 0 6px">No ideas yet. Jot them down whenever you think of one.</p>'}
      <button class="linkbtn" data-f="new-idea">+ Add an idea</button>
      ${got.length ? `<details class="chist" style="margin-top:8px"><summary>Bought and given (${got.length})</summary>${got.map(i => `<div class="hrow"><button class="fbox on" data-f="unget" data-i="${i.id}" role="checkbox" aria-checked="true" aria-label="Not bought" title="Not bought after all">${ico('check')}</button><span class="t"><b>${esc(i.text)}</b><small>${i.got}${i.price ? ' · ' + gbp(i.price) : ''}</small></span><button class="iconbtn sm" data-f="idea-del" data-i="${i.id}" aria-label="Remove" title="Remove">${ico('trash')}</button></div>`).join('')}</details>` : ''}
    </div>
    ${p.bday && x.days <= 30 ? `<div class="actions"><button class="btn" data-f="card">${ico('basket')}Card on the shopping list</button></div>` : ''}
  </div>`;
}
function famPeopleTab() {
  const ps = S.family.people.slice().sort((a, b) => {
    const da = a.bday ? famDays(famNext(a.bday)) : 999, db = b.bday ? famDays(famNext(b.bday)) : 999;
    return da - db || a.name.localeCompare(b.name);
  });
  const ds = S.family.dates.slice().sort((a, b) => famDays(famNext(a.md || '12-31')) - famDays(famNext(b.md || '12-31')));
  return `${ps.map(famPersonCard).join('') || famEmpty()}
    <div class="card"><h3>Other dates<span class="sub">anniversaries and so on</span></h3>
      ${ds.map(d => famRow(famAll().find(x => x.t === 'date' && x.id === d.id) || { t: 'date', id: d.id, days: 999, title: d.name, sub: 'No date' })).join('') || '<p class="note" style="margin:0 0 6px">Wedding anniversary, the day you got the dog… anything that comes round every year.</p>'}
      <div class="actions" style="margin-top:10px"><button class="btn" data-f="new-person">${ico('plus')}Person</button><button class="btn" data-f="new-date">${ico('plus')}Other date</button></div></div>`;
}
function famRenewTab() {
  const rs = famAll().filter(x => x.t === 'renew'), none = S.family.renew.filter(r => !r.date), yc = famYearCost();
  return `<div class="card"><h3>Renewals${yc ? `<span class="sub">about ${gbp(yc)} a year</span>` : ''}</h3>
      ${rs.map(famRow).join('')}${none.map(r => famRow({ t: 'renew', id: r.id, days: 999, title: r.name, sub: 'No date yet', on: '' })).join('')}
      ${!rs.length && !none.length ? '<p class="note" style="margin:0 0 6px">Passports, driving licences, home insurance, the boiler service, broadband and phone contracts, the TV licence, subscriptions… Contracts that roll over usually go up, so it pays to know when they end.</p>' : ''}
      <div class="actions" style="margin-top:12px"><button class="btn solid" data-f="new-renew">${ico('plus')}Add a renewal</button></div>
      <p class="note">Car dates (MOT, tax, insurance) live in <a href="#cars" data-f="go-cars">Cars</a>.</p>
    </div>`;
}
function renderFamily() {
  if (!famWired) {
    famWired = true;
    $('famBody').addEventListener('click', famClick);
  }
  $('viewSub').textContent = { soon: 'Birthdays, dates and renewals, soonest first', people: 'Birthdays and gift ideas', renew: 'Passports, insurance, contracts and the rest' }[famTab];
  $('famBody').innerHTML = { soon: famSoonTab, people: famPeopleTab, renew: famRenewTab }[famTab]();
}
function famBadge() {
  const n = famSoon().length;
  document.querySelectorAll('.cnt-fam-a').forEach(e => { e.hidden = !n || (typeof view !== 'undefined' && view === 'family'); e.textContent = n; });
  document.querySelectorAll('.cnt-fam').forEach(e => { e.hidden = !n; e.textContent = n; });
}
function goFamily(t) {
  if (FAM_TABS.includes(t)) famTab = t;
  try { localStorage.setItem('shop_famtab', famTab); } catch {}
  setView('family');
}

/* ----- taps ----- */
function famClick(e) {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  const a = b.dataset.f, holder = b.closest('[data-person]'), p = holder ? famPerson(holder.dataset.person) : null;
  const idea = p && b.dataset.i ? p.ideas.find(i => i.id === b.dataset.i) : null;
  if (a === 'new-person') return famPersonSheet(null);
  if (a === 'new-date') return famDateSheet(null);
  if (a === 'new-renew') return famRenewSheet(null);
  if (a === 'ics') return famIcs();
  if (a === 'go-cars') { e.preventDefault(); return goCars('due'); }
  if (a === 'bday') { const x = famPerson(b.dataset.id); return x && famPersonSheet(x); }
  if (a === 'date') { const x = famDate(b.dataset.id); return x && famDateSheet(x); }
  if (a === 'renew') { const x = famRenewal(b.dataset.id); return x && famRenewSheet(x); }
  if (!p) return;
  if (a === 'edit-person') return famPersonSheet(p);
  if (a === 'new-idea') return famIdeaSheet(p, null);
  if (a === 'idea' && idea) return famIdeaSheet(p, idea);
  if (a === 'got' && idea) { idea.got = new Date().getFullYear(); save(); render(); return toast(`Bought for ${p.name} 🎁`); }
  if (a === 'unget' && idea) { idea.got = null; save(); return render(); }
  if (a === 'idea-del' && idea) return withUndo(`Removed ${idea.text}`, () => { p.ideas = p.ideas.filter(i => i !== idea); });
  if (a === 'card') {
    const r = addEntries(S.lists[0], [{ name: `Birthday card for ${p.name}`, cat: 'other' }], '');
    save(); render();
    return toast(r.added ? `Card added to ${S.lists[0].name}` : `A card for ${p.name} is already on ${S.lists[0].name}`);
  }
}

/* ----- sheets ----- */
// Day and month, and the year if you know it
function famMdFields(md, year, label, yearLabel) {
  const [m, d] = famMd(md) ? md.split('-').map(Number) : [0, 0];
  return `<div class="field full"><label for="fDay">${label}</label><div class="fmd">
      <select class="input" id="fDay" aria-label="Day"><option value="">Day</option>${Array.from({ length: 31 }, (_, i) => `<option${i + 1 === d ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>
      <select class="input" id="fMonth" aria-label="Month"><option value="">Month</option>${FAM_MONTHS.map((n, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <input class="input" id="fYear" inputmode="numeric" maxlength="4" placeholder="${yearLabel}" value="${year || ''}" aria-label="${yearLabel}"></div></div>`;
}
function famReadMd() {
  const d = +$('fDay').value, m = +$('fMonth').value, yRaw = $('fYear').value.trim(), y = famYear(yRaw);
  if (!d && !m) return { md: '', year: null };
  if (!d || !m || d > new Date(2024, m, 0).getDate()) return { err: 'Pick a day and a month' };
  if (yRaw && !y) return { err: 'That year doesn’t look right' };
  return { md: `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, year: y };
}
function famPersonSheet(p) {
  const isNew = !p, x = p || { name: '', rel: '', bday: '', year: null, budget: 0, note: '' };
  openSheet({
    title: isNew ? 'Add a person' : `Edit ${x.name}`,
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field"><label for="fName">Name</label><input class="input" id="fName" value="${esc(x.name)}" placeholder="e.g. Mum" autofocus></div>
      <div class="field"><label for="fRel">Who they are (optional)</label><input class="input" id="fRel" value="${esc(x.rel)}" placeholder="e.g. Nan, Robyn’s best friend"></div>
      ${famMdFields(x.bday, x.year, 'Birthday', 'Year born (optional)')}
      <div class="field"><label for="fBudget">Gift budget (optional)</label><div class="money"><input class="input" id="fBudget" inputmode="decimal" placeholder="0.00" value="${x.budget || ''}"></div></div>
      <div class="field full"><label for="fNote">Note (optional)</label><input class="input" id="fNote" value="${esc(x.note)}" placeholder="e.g. sizes, likes, allergies"></div>
    </div>`,
    foot: isNew ? `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="fSave">Add</button></div>`
      : `<button class="btn danger" id="fDel">${ico('trash')}Remove</button><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="fSave">Save</button></div>`,
    mount: () => {
      $('fSave').onclick = () => {
        const name = capFirst($('fName').value);
        if (!name) return $('fName').focus();
        const md = famReadMd(), budget = carMoney($('fBudget').value);
        if (md.err) return toast(md.err, { err: true });
        if (budget === false) return toast('That budget doesn’t look right', { err: true });
        Object.assign(x, { name, rel: $('fRel').value.trim(), bday: md.md, year: md.year, budget: budget || 0, note: $('fNote').value.trim() });
        if (isNew) S.family.people.push({ id: uid(), ideas: [], added: Date.now(), ...x });
        save(); closeSheet();
        if (isNew && famTab === 'renew') famTab = 'people';
        render();
      };
      if ($('fDel')) $('fDel').onclick = () => { closeSheet(); withUndo(`Removed ${p.name}`, () => { S.family.people = S.family.people.filter(q => q !== p); }); };
    },
  });
}
function famDateSheet(d) {
  const isNew = !d, x = d || { name: '', md: '', year: null, note: '' };
  openSheet({
    title: isNew ? 'Add a yearly date' : 'Edit date',
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field full"><label for="fName">What it is</label><input class="input" id="fName" value="${esc(x.name)}" placeholder="e.g. Our wedding anniversary" autofocus></div>
      ${famMdFields(x.md, x.year, 'When', 'Year it started (optional)')}
      <div class="field full"><label for="fNote">Note (optional)</label><input class="input" id="fNote" value="${esc(x.note)}"></div>
    </div>`,
    foot: isNew ? `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="fSave">Add</button></div>`
      : `<button class="btn danger" id="fDel">${ico('trash')}Remove</button><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="fSave">Save</button></div>`,
    mount: () => {
      $('fSave').onclick = () => {
        const name = capFirst($('fName').value);
        if (!name) return $('fName').focus();
        const md = famReadMd();
        if (md.err || !md.md) return toast(md.err || 'Pick a day and a month', { err: true });
        Object.assign(x, { name, md: md.md, year: md.year, note: $('fNote').value.trim() });
        if (isNew) S.family.dates.push({ id: uid(), ...x });
        save(); closeSheet(); render();
      };
      if ($('fDel')) $('fDel').onclick = () => { closeSheet(); withUndo(`Removed ${d.name}`, () => { S.family.dates = S.family.dates.filter(q => q !== d); }); };
    },
  });
}
function famIdeaSheet(p, i) {
  const isNew = !i, x = i || { text: '', price: 0 };
  openSheet({
    title: isNew ? `Gift idea for ${p.name}` : 'Edit idea',
    body: `<div class="fgrid" style="margin-top:6px">
      <div class="field full"><label for="iText">Idea</label><input class="input" id="iText" value="${esc(x.text)}" placeholder="e.g. The new Lego set she mentioned" autofocus></div>
      <div class="field"><label for="iPrice">Price (optional)</label><div class="money"><input class="input" id="iPrice" inputmode="decimal" placeholder="0.00" value="${x.price || ''}"></div></div>
    </div>`,
    foot: isNew ? `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="iSave">Add</button></div>`
      : `<button class="btn danger" id="iDel">${ico('trash')}Remove</button><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="iSave">Save</button></div>`,
    mount: () => {
      $('iSave').onclick = () => {
        const text = capFirst($('iText').value), price = carMoney($('iPrice').value);
        if (!text) return $('iText').focus();
        if (price === false) return toast('That price doesn’t look right', { err: true });
        Object.assign(x, { text, price: price || 0 });
        if (isNew) p.ideas.push({ id: uid(), got: null, added: Date.now(), ...x });
        save(); closeSheet(); render();
      };
      if ($('iDel')) $('iDel').onclick = () => { closeSheet(); withUndo(`Removed ${i.text}`, () => { p.ideas = p.ideas.filter(q => q !== i); }); };
    },
  });
}
function famRenewSheet(r) {
  const isNew = !r, x = r || { name: '', kind: 'home', date: '', every: 12, cost: 0, who: '', note: '', hist: [] };
  const info = r && r.date ? carDueInfo('', { date: r.date }) : null;
  openSheet({
    title: isNew ? 'Add a renewal' : x.name,
    body: `${info ? `<p style="margin:2px 0 12px"><span class="cdue ${info.cls}">${esc(info.chip)}</span> <small class="muted">${esc(info.text)}</small></p>` : ''}
      <div class="fgrid" style="margin-top:6px">
      <div class="field"><label for="rKind">What it is</label><select class="input" id="rKind">${FAM_KINDS.map(([k, n]) => `<option value="${k}"${k === x.kind ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label for="rName">Name</label><input class="input" id="rName" value="${esc(x.name)}" placeholder="e.g. Home insurance"></div>
      <div class="field"><label for="rDate">Due, ends or expires</label><input class="input" type="date" id="rDate" value="${esc(x.date)}"></div>
      <div class="field"><label for="rEvery">Comes round</label><select class="input" id="rEvery">${FAM_EVERY.map(([m, n]) => `<option value="${m}"${m === x.every ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label for="rCost">Cost each time (optional)</label><div class="money"><input class="input" id="rCost" inputmode="decimal" placeholder="0.00" value="${x.cost || ''}"></div></div>
      <div class="field"><label for="rWho">Whose, or who with (optional)</label><input class="input" id="rWho" value="${esc(x.who)}" placeholder="e.g. Robyn, or Aviva"></div>
      <div class="field full"><label for="rNote">Note (optional)</label><input class="input" id="rNote" value="${esc(x.note)}" placeholder="e.g. policy number, renew online"></div>
    </div>
    ${!isNew && x.date && x.every ? `<div class="renew"><b>Renewed it?</b><p class="note" style="margin:4px 0 10px">Moves the date on ${esc(FAM_EVERY.find(([m]) => m === x.every)[1].toLowerCase().replace('every ', 'by '))} and keeps a note of it.</p>
      <div class="fgrid"><div class="field"><label for="rPaid">Cost this time (optional)</label><div class="money"><input class="input" id="rPaid" inputmode="decimal" placeholder="${x.cost ? x.cost.toFixed(2) : '0.00'}"></div></div></div>
      <div class="actions" style="margin-top:10px"><button class="btn solid" id="rDone">${ico('check')}Renewed</button></div></div>` : ''}
    ${!isNew && x.hist.length ? `<details class="chist" style="margin-top:14px"><summary>Renewed before (${x.hist.length})</summary>${x.hist.slice().sort((a, b) => b.date.localeCompare(a.date)).map(h => `<div class="hrow"><span class="t"><b>${carOk(h.date) ? carDate(h.date) : 'Renewed'}</b></span>${h.cost ? `<span class="mono">${gbp(h.cost)}</span>` : ''}</div>`).join('')}</details>` : ''}`,
    foot: isNew ? `<span></span><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="rSave">Add</button></div>`
      : `<button class="btn danger" id="rDel">${ico('trash')}Remove</button><div class="actions"><button class="btn" data-close>Cancel</button><button class="btn solid" id="rSave">Save</button></div>`,
    mount: () => {
      let named = !!x.name;
      $('rName').oninput = () => { named = !!$('rName').value.trim(); };
      $('rKind').onchange = () => {
        const k = FAM_KIND[$('rKind').value];
        if (!named) $('rName').value = $('rKind').value === 'other' ? '' : k.name;
        $('rEvery').value = String(k.every);
      };
      if (isNew && !named) $('rName').value = FAM_KIND[x.kind].name;
      const read = () => {
        const name = capFirst($('rName').value), cost = carMoney($('rCost').value);
        if (!name) { $('rName').focus(); return null; }
        if (cost === false) { toast('That cost doesn’t look right', { err: true }); return null; }
        return { name, kind: $('rKind').value, date: $('rDate').value, every: +$('rEvery').value, cost: cost || 0, who: $('rWho').value.trim(), note: $('rNote').value.trim() };
      };
      $('rSave').onclick = () => {
        const v = read();
        if (!v) return;
        Object.assign(x, v);
        if (isNew) S.family.renew.push({ id: uid(), ...x });
        save(); closeSheet(); render();
      };
      if ($('rDel')) $('rDel').onclick = () => { closeSheet(); withUndo(`Removed ${r.name}`, () => { S.family.renew = S.family.renew.filter(q => q !== r); }); };
      if ($('rDone')) $('rDone').onclick = () => {
        const v = read(), paid = carMoney($('rPaid').value);
        if (!v) return;
        if (paid === false) return toast('That cost doesn’t look right', { err: true });
        Object.assign(x, v);
        const cost = paid || x.cost, next = carOk(x.date) ? carAddMonths(x.date, x.every) : '';
        x.hist.push({ id: uid(), date: todayIso(), cost });
        if (paid) x.cost = paid;
        if (next) x.date = next;
        save(); closeSheet(); render();
        toast(next ? `${x.name}: next due ${carDate(next)}` : `${x.name} renewed`);
      };
    },
  });
}

/* ----- calendar ----- */
function famIcs() {
  const all = famAll();
  if (!all.length) return toast('Add some dates first');
  const e = s => String(s).replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Family app//Family//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const alarm = (when, text) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(text)}`, `TRIGGER:${when}`, 'END:VALARM'];
  for (const x of all) {
    const d = x.on.replace(/-/g, ''), end = addDays(x.on, 1).replace(/-/g, ''), yearly = x.t !== 'renew';
    out.push('BEGIN:VEVENT', `UID:fam-${x.id}${yearly ? '' : '-' + d}@family-app`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${end}`,
      ...(yearly ? ['RRULE:FREQ=YEARLY'] : []), `SUMMARY:${e(x.t === 'renew' ? `${x.title} due` : x.title)}`,
      ...alarm(yearly ? '-P7D' : '-P14D', `${x.title} ${yearly ? 'in a week' : 'due in 2 weeks'}`), ...alarm('-P1D', `${x.title} tomorrow`), 'END:VEVENT');
  }
  out.push('END:VCALENDAR');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([out.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'family-dates.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ----- the Home card ----- */
function famHomeCard(card) {
  const all = famAll();
  if (!all.length) return card('family', FAM_ICON, 'Family', '<div class="lines"><span>Birthdays with gift ideas, anniversaries, and renewals like passports, home insurance and the boiler service.</span></div>', '<button class="btn solid" data-home="fam:new">Add a birthday</button>');
  const next = all[0], late = all.filter(x => x.t === 'renew' && x.days < 0).length;
  const more = all.slice(1).filter(x => x.days <= 30).slice(0, 2);
  const big = late ? `${late}<small>${late === 1 ? 'renewal' : 'renewals'} overdue</small>`
    : next.days === 0 ? `Today<small>${esc(next.title)}${next.age ? ` · ${next.age} 🎉` : ''}</small>`
    : `${next.days}<small>${next.days === 1 ? 'day' : 'days'} to ${esc(next.t === 'bday' ? next.title : next.t === 'renew' ? next.title + ' renewal' : next.title)}${next.age ? ` (${next.age})` : ''}</small>`;
  return card('family', FAM_ICON, 'Family', `<div class="big">${big}</div>
    <div class="lines">${(late ? all.filter(x => x.days <= 30).slice(0, 3) : more).map(x => `<span>${x.t === 'bday' ? '🎂' : x.t === 'date' ? '💍' : '📄'} ${esc(x.title)}: ${esc(famChip(x).chip.toLowerCase())}</span>`).join('')}</div>`,
    `<button class="btn solid" data-home="fam:soon">${FAM_ICON}Open Family</button><button class="btn" data-home="fam:people">Gift ideas</button>`);
}
