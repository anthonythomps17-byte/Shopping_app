// Shared by the Shopping and Wealth pages: household codes, the three-way merge
// that lets two phones change things at once, and the call to /api/sync
// (netlify/functions/sync.mts). Each page keeps its own copy of the last version
// it agreed with the server (`base`) and runs its own sync loop.
'use strict';

const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => CODE_ABC[b & 31]).join('');
const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const okCode = c => /^[A-HJ-NP-Z2-9]{16}$/.test(c);
const fmtCode = c => c.match(/.{1,4}/g).join('-');
const clone = x => JSON.parse(JSON.stringify(x));
// A second code made from the household code, so something like Wealth can be kept
// apart from the shopping data (a phone only fetches it if it asks for it)
async function derivedCode(code, label) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${label}:${code}`)));
  return Array.from(h.slice(0, 16), b => CODE_ABC[b & 31]).join('');
}

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
function deq(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deq(x, b[i]));
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deq(a[k], b[k]));
}
// Three-way merge: what changed here (mine) and what changed on the other phone
// (theirs), both compared with the last copy we agreed on (base). Lists of things
// with an id (list items, recipes, snapshots, spends...) are matched by id, so
// adding, ticking and deleting different things on two phones all survive. If both
// phones changed the very same thing, this phone's version wins; if one phone
// deleted something the other was changing, the change wins.
function merge3(base, mine, theirs, key) {
  if (deq(mine, theirs)) return mine;
  if (deq(base, mine)) return theirs;
  if (deq(base, theirs)) return mine;
  if ((key === 'count' || key === 'bought' || key === 'have') && [base, mine, theirs].every(n => typeof n === 'number')) return mine + theirs - base;
  const ids = a => Array.isArray(a) && a.every(x => isObj(x) && typeof x.id === 'string');
  if (ids(mine) && ids(theirs)) return mergeById(ids(base) ? base : [], mine, theirs);
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs), ...Object.keys(b)])) {
      if (k === '__proto__') continue;
      const v = merge3(own(b, k), own(mine, k), own(theirs, k), k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return mine;
}
function mergeById(base, mine, theirs) {
  const B = new Map(base.map(x => [x.id, x])), M = new Map(mine.map(x => [x.id, x])), T = new Map(theirs.map(x => [x.id, x]));
  const out = [];
  for (const m of mine) {
    const b = B.get(m.id), t = T.get(m.id);
    if (t) out.push(merge3(b, m, t));
    else if (!b || !deq(b, m)) out.push(m); // new here, or changed here after the other phone deleted it
  }
  theirs.forEach((t, i) => {
    if (M.has(t.id)) return;
    const b = B.get(t.id);
    if (b && deq(b, t)) return; // deleted here, untouched there
    // new there: put it after the same neighbour it has on the other phone
    let at = 0;
    for (let j = i - 1; j >= 0 && !at; j--) at = out.findIndex(x => x.id === theirs[j].id) + 1;
    out.splice(at, 0, t);
  });
  return out;
}

async function syncFetch(code, rev, data) {
  const body = data ? JSON.stringify({ rev, data }) : undefined;
  const res = await fetch('/api/sync' + (data ? '' : '?rev=' + rev), {
    method: data ? 'PUT' : 'GET', cache: 'no-store', body,
    // lets a save finish even if the phone is being locked (browsers cap this at 64KB)
    keepalive: !!body && body.length < 60000 && document.visibilityState === 'hidden',
    headers: { 'x-household': code, ...(body ? { 'content-type': 'application/json' } : {}) },
  });
  let out = null;
  try { out = await res.json(); } catch {}
  if ((res.ok || res.status === 409) && out && typeof out.rev === 'number') return { ...out, conflict: res.status === 409 };
  throw new Error((out && out.error) || (res.status === 404 ? 'this site doesn’t have the sync server' : `the server said ${res.status}`));
}
