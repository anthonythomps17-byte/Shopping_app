'use strict';
/* ================= Reminders =================
   Notifications on this phone: birthdays, renewals and car dates in the morning, and
   chores (what's left today on a child's phone; ticks to check on a parent's). The
   server works out what's due from the household's shared data and sends it, so
   reminders need sharing turned on. See netlify/functions/push.mts and remind.mts.

   On an iPhone, reminders only work from the app on the Home Screen (iOS 16.4 or
   later), not in Safari itself.

   What this phone gets is kept on the phone (shop_push) and on the server.
   This file only defines things; index.html's script calls them once it has loaded. */

const PUSH_KEY = 'shop_push';
const PUSH_DEFAULTS = { morning: '08:00', dates: true, renew: true, cars: true, chores: true, choresAt: '17:00', check: true, checkAt: '19:00', kidLeft: false };
let pushState = null;
try { pushState = JSON.parse(localStorage.getItem(PUSH_KEY)); } catch {}
if (!pushState || typeof pushState !== 'object') pushState = { on: false, endpoint: '', prefs: {}, at: 0 };
pushState.prefs = { ...PUSH_DEFAULTS, ...(pushState.prefs || {}) };
let pushBusy = false, pushMsg = '';
const pushSave = () => { try { localStorage.setItem(PUSH_KEY, JSON.stringify(pushState)); } catch {} };

const pushCan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushPrefs = () => ({ ...pushState.prefs, kid: !!pkKid });
async function pushApi(method, body, query = '') {
  const res = await fetch('/api/push' + query, { method, headers: { 'content-type': 'application/json', ...(Y ? { 'x-household': Y.code } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'The reminders server didn’t answer');
  return out;
}
const pushKeyBytes = b64 => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
async function pushSub(create) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) {
    const { key } = await pushApi('GET');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(key) });
  }
  return sub;
}
// Tell the server about this phone and what it wants
async function pushSend(sub) {
  await pushApi('POST', { sub: sub.toJSON(), prefs: pushPrefs() });
  Object.assign(pushState, { on: true, endpoint: sub.endpoint, at: Date.now(), kid: !!pkKid });
  pushSave();
}
async function pushOn() {
  if (pushBusy) return;
  if (!Y) { pushMsg = 'Reminders come from your household’s shared data, so turn on <b>Share between phones</b> first.'; return renderPushCard(); }
  pushBusy = true; pushMsg = ''; renderPushCard();
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked for this app. Allow them in your phone’s Settings, then try again.' : 'You’ll need to allow notifications for reminders to show.');
    await pushSend(await pushSub(true));
    toast('Reminders on 🔔');
  } catch (e) { pushMsg = esc(e.message || 'That didn’t work'); }
  pushBusy = false; renderPushCard();
}
async function pushOff(quiet) {
  const endpoint = pushState.endpoint;
  Object.assign(pushState, { on: false, endpoint: '' }); pushSave();
  try { const sub = await pushSub(false); if (sub) await sub.unsubscribe(); } catch {}
  if (endpoint && Y) try { await pushApi('DELETE', { endpoint }); } catch {}
  if (!quiet) { toast('Reminders off on this phone'); renderPushCard(); }
}
async function pushTest() {
  try { await pushApi('POST', { endpoint: pushState.endpoint }, '?test=1'); toast('Sent: it should pop up in a moment'); }
  catch (e) { toast(e.message, { err: true }); }
}
let pushPrefT;
function pushPrefsChanged() {
  pushSave(); renderPushCard();
  clearTimeout(pushPrefT);
  pushPrefT = setTimeout(async () => { try { const sub = await pushSub(false); if (sub) await pushSend(sub); } catch (e) { toast(e.message, { err: true }); } }, 600);
}
// Each time the app opens: keep the server's copy fresh (the phone's push address can
// change, and whether it's a child's phone is set in Pocket money), at most once a day
// unless something changed.
async function pushCheck() {
  if (!pushState.on || !pushCan() || !Y) return;
  try {
    if (Notification.permission !== 'granted') { Object.assign(pushState, { on: false }); pushSave(); return; }
    const sub = await pushSub(false);
    if (!sub) { Object.assign(pushState, { on: false }); pushSave(); return; }
    if (sub.endpoint !== pushState.endpoint || pushState.kid !== !!pkKid || Date.now() - (pushState.at || 0) > DAY) await pushSend(sub);
  } catch {}
}

function pushRow(k, label, sub, timeKey) {
  const p = pushState.prefs;
  return `<div class="prow"><label class="chk"><input type="checkbox" data-pp="${k}"${p[k] ? ' checked' : ''}><span class="nm">${label}${sub ? `<small>${sub}</small>` : ''}</span></label>${timeKey ? `<input type="time" class="input ptime" data-pt="${timeKey}" value="${p[timeKey]}" aria-label="${label} time"${p[k] ? '' : ' disabled'}>` : ''}</div>`;
}
function renderPushCard() {
  const el = $('pushBody');
  if (!el) return;
  const who = (S.pocket.name || '').trim() || 'your child';
  if (!pushCan()) {
    el.innerHTML = isIOS() && !isInstalled()
      ? '<p class="note" style="margin:0">On an iPhone, reminders work from the app on your Home Screen. Tap <b>Share</b> → <b>Add to Home Screen</b> in Safari, open the app from there, and turn them on here.</p>'
      : '<p class="note" style="margin:0">This browser can’t show reminders. Try the app from your Home Screen, or in Chrome or Safari.</p>';
    return;
  }
  if (!pushState.on) {
    el.innerHTML = `<p class="note" style="margin:0 0 12px">${pkKid
      ? `Reminds ${esc(who)} about the jobs still to tick today.`
      : 'Birthdays, renewals and car dates in the morning, and pocket money ticks to check in the evening. You choose what and when.'} Each phone turns them on for itself.</p>
      ${pushMsg ? `<p class="note warn" style="margin:0 0 12px">${pushMsg}</p>` : ''}
      <button class="btn solid" id="pushOn"${pushBusy ? ' disabled' : ''}>${ico('flag')}${pushBusy ? 'Turning on…' : 'Turn on reminders'}</button>`;
    $('pushOn').onclick = pushOn;
    return;
  }
  el.innerHTML = `${pkKid
      ? `<p class="note" style="margin:0 0 6px">This is ${esc(who)}’s phone, so it only gets chores.</p>${pushRow('chores', 'Jobs still to tick today', 'Only if there are some left', 'choresAt')}`
      : `<div class="prow"><span class="nm"><b>Morning reminders at</b></span><input type="time" class="input ptime" data-pt="morning" value="${pushState.prefs.morning}" aria-label="Morning reminders time"></div>
         ${pushRow('dates', 'Birthdays and other dates', 'A week before, the day before and on the day')}
         ${pushRow('renew', 'Renewals', 'A month, a week and a day before, and on the day')}
         ${pushRow('cars', 'Car dates', 'MOT, tax, insurance: 2 weeks and a day before, and on the day')}
         ${pushRow('check', `Ticks to check for ${esc(who)}`, 'Only if there are some waiting', 'checkAt')}
         ${pushRow('kidLeft', `${esc(capFirst(who))}’s jobs not done yet`, 'Only if there are some left', 'choresAt')}`}
    <div class="actions" style="margin-top:12px"><button class="btn" id="pushTest">Send a test</button><button class="btn" id="pushOff">Turn off</button></div>`;
  el.querySelectorAll('[data-pp]').forEach(i => { i.onchange = () => { pushState.prefs[i.dataset.pp] = i.checked; pushPrefsChanged(); }; });
  el.querySelectorAll('[data-pt]').forEach(i => { i.onchange = () => { if (/^\d\d:\d\d$/.test(i.value)) { pushState.prefs[i.dataset.pt] = i.value; pushPrefsChanged(); } }; });
  $('pushTest').onclick = pushTest;
  $('pushOff').onclick = () => pushOff(false);
}
