'use strict';
/* Working without internet.
   base  = the shop as the database last sent it, kept on this device.
   queue = changes made here that the database has not confirmed yet, kept in localStorage in the order they were made.
   What the screens show = base with the queue applied on top. */

// ---------- keeping things on the device ----------
const idb = (mode, fn) => new Promise((ok, no) => { const o = indexedDB.open('duka', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error); o.onsuccess = () => { const db = o.result, t = db.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => { db.close(); ok(r?.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; }; });
let base = null, ver = 0, flying = 0, syncing = false;
const keepBase = () => { if (base) idb('readwrite', (s) => s.put(base, 'base')).catch(() => {}); };
const dropBase = () => { base = null; ver++; idb('readwrite', (s) => s.delete('base')).catch(() => {}); };
const loadBase = async () => { try { const b = await idb('readonly', (s) => s.get('base')); return b && b.token === S.token ? b : null; } catch { return null; } };
const queue = () => store.get('queue') || [];
// The Android app writes the queue to a file at once (a phone may shut the app before the browser part has written it).
const phone = window.DukaApp; try { const q = phone && phone.load(); if (q) localStorage.setItem('duka.queue', q); } catch { /* keep what localStorage has */ }
const saveQueue = (q) => { try { if (phone && !phone.keep(JSON.stringify(q))) throw 0; localStorage.setItem('duka.queue', JSON.stringify(q)); } catch { throw new Error('This device has no space left, so the change was not saved. Free some space and try again.'); } };
const waiting = () => queue().filter((o) => !o.bad), urgent = () => waiting().filter((o) => o.fn !== 'pos_save_photo'), // photos never hold up sales
  refused = () => queue().filter((o) => o.bad);

// Things made offline get a temporary negative number until the database gives the real one.
let lastTmp = 0; const tmpId = () => { lastTmp = Math.max(lastTmp + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000)); return -lastTmp; };
const isTmp = (n) => typeof n === 'number' && n < -1e12;
const swapIds = (o, m) => { if (typeof o === 'number') return m.has(o) ? m.get(o) : o; if (Array.isArray(o)) return o.map((x) => swapIds(x, m)); if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [m.has(Number(k)) ? m.get(Number(k)) : k, swapIds(v, m)])); return o; };
const hasTmp = (o) => isTmp(o) || (o && typeof o === 'object' && Object.values(o).some(hasTmp));
function realIds(op, res) {
  const m = new Map(), t = op.tmp || {}; if (!res) return m;
  if (isTmp(t.id)) m.set(t.id, res.id); if (isTmp(t.customer) && res.customer) m.set(t.customer, res.customer); if (isTmp(t.level)) m.set(t.level, res.level);
  (t.sizes || []).forEach((x, i) => { if (isTmp(x)) m.set(x, res.sizes[i]); });
  return m;
}
const known = new Map(), real = (id) => known.get(id) ?? id;
const refOf = (key) => 'T-' + key.slice(0, 6).toUpperCase();

// ---------- applying one change to a copy of the shop ----------
const eachItem = (d, f) => d.groups.forEach((g) => g.levels.forEach((l) => l.items.forEach((it) => f(it, l, g))));
// An item worn by several schools is listed in each, but is one object, so its stock changes everywhere at once.
const oneObject = (d) => { const m = new Map(); d.groups.forEach((g) => g.levels.forEach((l) => { l.items = l.items.map((it) => { if (!m.has(it.id)) m.set(it.id, it); return m.get(it.id); }); })); return d; };
const sizeIn = (d, id, lv) => { let r = null; eachItem(d, (it, l, g) => it.sizes.forEach((z) => { if (z.id === id && (!r || l.id === lv)) r = { z, it, l, g }; })); return r; };
const dayOf = (at) => new Date(at).toLocaleDateString('en-CA', { timeZone: TZ }), hourOf = (at) => Number(new Date(at).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit' }).slice(0, 2));
const salesIn = (D, id) => [...(D.recent || []), ...(D.customers || []).flatMap((c) => c.sales)].filter((s) => s.id === id);
const inReports = (D, at, f) => { const d = dayOf(at); Object.values(D.reps || {}).forEach((x) => { if (d >= x.p_from && d <= x.p_to) f(x.r, d); }); };
const addTo = (list, name, make, f) => { let x = list.find((y) => y.name === name); if (!x) list.push(x = { name, ...make }); f(x); };
const countPay = (D, op, at, amount, method) => inReports(D, at, (r) => { const k = method === 'Cash' ? 'cash' : 'mpesa'; r[k] += amount; addTo(r.staff, op.who, { cash: 0, mpesa: 0 }, (x) => { x[k] += amount; }); });

const dropFrom = (d, id) => d.groups.forEach((g) => g.levels.forEach((l) => { l.items = l.items.filter((y) => y.id !== id); }));
const APPLY = {
  pos_sell(D, op, res) {
    const x = op.args, found = x.p_lines.map((l) => ({ ...l, f: sizeIn(D.data, l.v, l.l) })), phone = normPhone(x.p_phone);
    let s = res && structuredClone(res);
    if (!s) {
      const total = x.p_lines.reduce((a, l) => a + l.q * l.p, 0), due = total - x.p_discount, paid = x.p_installment ? x.p_paid : due;
      s = { id: op.tmp.id, no: refOf(op.key), at: op.at, name: x.p_name.trim() || null, phone, customer: null, by: op.who, total, discount: x.p_discount, due, installment: x.p_installment, status: x.p_installment ? 'held' : 'given', paid, waiting: true,
        lines: found.map((l) => ({ v: l.v, item: l.f?.it.name || 'Item', detail: l.f ? l.f.g.short + (l.f.g.levels.length > 1 ? ' ' + l.f.l.name : '') + ', ' + sizeText(l.f.z) : '', qty: l.q, price: l.p })),
        payments: [{ at: op.at, amount: paid, method: x.p_method, code: x.p_method === 'M-Pesa' ? cleanCode(x.p_code) : null, cancelled: false }] };
    }
    if (salesIn(D, s.id).length) return;
    found.forEach((l) => { if (l.f) l.f.z[x.p_installment ? 'held' : 'stock'] += x.p_installment ? l.q : -l.q; });
    if (phone && D.customers) {
      let c = D.customers.find((y) => y.phone === phone);
      if (!c) D.customers.push(c = { id: s.customer || op.tmp.customer, name: s.name || 'Customer', phone, balance: 0, sales: [] });
      if (s.name) c.name = s.name; else s.name = c.name;
      s.customer = c.id; c.sales.unshift(structuredClone(s)); if (s.status === 'held') c.balance += s.due - s.paid;
    }
    D.recent?.unshift(s);
    inReports(D, s.at, (r, d) => { const hr = hourOf(s.at); r.sold += s.due; r.count++; r.discounts += s.discount; r.hours[hr] = (r.hours[hr] || 0) + s.due; r.days[d] = (r.days[d] || 0) + s.due;
      found.forEach((l, i) => { const g = l.f?.g.short || 'Other'; addTo(r.groups, g, { total: 0 }, (y) => { y.total += l.q * s.lines[i].price; }); addTo(r.best, g + ': ' + s.lines[i].item, { qty: 0 }, (y) => { y.qty += l.q; }); });
      r.groups.sort((a, b) => b.total - a.total); r.best.sort((a, b) => b.qty - a.qty); });
    if (s.status === 'held') Object.values(D.reps || {}).forEach((y) => { y.r.owed += s.due - s.paid; });
    countPay(D, op, s.at, s.paid, x.p_method);
  },
  pos_pay(D, op, res) {
    const x = op.args, list = salesIn(D, x.p_sale), done = list[0] && list[0].status === 'held' && list[0].paid + x.p_amount >= list[0].due;
    if (done) list[0].lines.forEach((l) => { const f = sizeIn(D.data, l.v); if (f) { f.z.stock -= l.qty; f.z.held -= l.qty; } });
    list.forEach((s) => { if (res) Object.assign(s, structuredClone(res)); else { s.payments.push({ at: op.at, amount: x.p_amount, method: x.p_method, code: x.p_method === 'M-Pesa' ? cleanCode(x.p_code) : null, cancelled: false, waiting: true }); s.paid += x.p_amount; if (done) s.status = 'given'; } });
    D.customers?.forEach((c) => { if (c.sales.some((s) => s.id === x.p_sale)) c.balance -= x.p_amount; });
    Object.values(D.reps || {}).forEach((y) => { y.r.owed -= x.p_amount; }); countPay(D, op, op.at, x.p_amount, x.p_method);
  },
  pos_cancel(D, op, res) {
    const list = salesIn(D, op.args.p_sale), a = list[0]; if (!a || a.status === 'cancelled') return; const was = a.status, bal = a.due - a.paid;
    a.lines.forEach((l) => { const f = sizeIn(D.data, l.v); if (f) f.z[was === 'held' ? 'held' : 'stock'] += was === 'held' ? -l.qty : l.qty; });
    inReports(D, a.at, (r) => { r.sold -= a.due; r.count--; r.discounts -= a.discount; }); a.payments.forEach((p) => inReports(D, p.at, (r) => { r[p.method === 'Cash' ? 'cash' : 'mpesa'] -= p.amount; }));
    list.forEach((s) => { if (res) Object.assign(s, structuredClone(res)); else { s.status = 'cancelled'; s.reason = op.args.p_reason; s.paid = 0; s.payments.forEach((p) => { p.cancelled = true; }); } });
    if (was === 'held') { D.customers?.forEach((c) => { if (c.sales.some((s) => s.id === a.id)) c.balance -= bal; }); Object.values(D.reps || {}).forEach((y) => { y.r.owed -= bal; }); }
  },
  pos_add_stock(D, op) { op.args.p_lines.forEach((l) => { const f = sizeIn(D.data, l.v); if (f) f.z.stock += l.q; }); },
  pos_correct_stock(D, op) { const f = sizeIn(D.data, op.args.p_variant); if (f) f.z.stock += op.args.p_count - op.args.p_was; },
  pos_save_group(D, op) {
    const x = op.args, gs = D.data.groups, i = gs.findIndex((g) => g.id === op.tmp.id);
    if (!x.p_active) { if (i >= 0) gs.splice(i, 1); eachItem(D.data, (it) => { it.sizes = it.sizes.filter((z) => z.logo !== op.tmp.id); }); return; }
    const v = { name: x.p_name.trim(), short: (x.p_short || '').trim() || x.p_name.trim(), c1: x.p_c1, c2: x.p_c2 };
    if (i >= 0) Object.assign(gs[i], v); else gs.push({ id: op.tmp.id, ...v, levels: [{ id: op.tmp.level, name: 'All', items: [] }] });
  },
  pos_save_level(D, op) {
    const x = op.args, g = D.data.groups.find((y) => y.id === x.p_group); if (!g) return; const i = g.levels.findIndex((l) => l.id === op.tmp.id);
    if (!x.p_active) { if (i >= 0) g.levels.splice(i, 1); } else if (i >= 0) g.levels[i].name = x.p_name.trim(); else g.levels.push({ id: op.tmp.id, name: x.p_name.trim(), items: [] });
  },
  pos_save_item(D, op) {
    const x = op.args; let l, old; D.data.groups.forEach((g) => g.levels.forEach((y) => { if (y.id === x.p_level) l = y; old ||= y.items.find((z) => z.id === op.tmp.id); }));
    if (!x.p_active) return dropFrom(D.data, op.tmp.id);
    const it = { id: op.tmp.id, name: x.p_name.trim(), kind: x.p_kind, photo: old?.photo || null, sizes: x.p_sizes.map((z, k) => { const o = old?.sizes.find((y) => y.id === z.id); return { id: op.tmp.sizes[k], label: z.label.trim(), price: z.price, logo: z.logo || null, stock: o?.stock || 0, held: o?.held || 0 }; }) };
    if (old) Object.assign(old, it); else l?.items.push(it);
  },
  pos_share_item(D, op) {
    const x = op.args, find = (id) => { let r; eachItem(D.data, (y) => { if (y.id === id) r = y; }); return r; }, it = find(x.p_item); if (!it) return;
    (x.p_join || []).forEach((j) => { const o = find(j.item); if (!o) return;
      o.sizes.forEach((w) => { const z = it.sizes.find((y) => y.label.trim().toLowerCase() === w.label.trim().toLowerCase() && (y.logo || null) === (w.logo || null)); if (!z) it.sizes.push(w); else { z.held += w.held; if (j.add) z.stock += w.stock; } });
      if (it.sizes.every((y) => /^\d{1,6}$/.test(y.label.trim()))) it.sizes.sort((a, b) => a.label - b.label || (a.logo || 0) - (b.logo || 0)); it.photo ||= o.photo; dropFrom(D.data, o.id); });
    D.data.groups.forEach((g) => g.levels.forEach((l) => { const has = l.items.includes(it), want = x.p_levels.includes(l.id); if (want && !has) l.items.push(it); if (has && !want) l.items.splice(l.items.indexOf(it), 1); }));
    const use = D.data.groups.filter((g) => g.levels.some((l) => l.items.includes(it))).map((g) => g.id); it.sizes = it.sizes.filter((z) => !z.logo || use.includes(z.logo));
  },
  pos_save_photo(D, op) { eachItem(D.data, (it) => { if (it.id === op.args.p_item) it.photo = op.args.p_photo; }); },
  pos_save_settings(D, op) { const more = (op.args.p.logo_price ?? logoPrice(D.data)) - logoPrice(D.data), seen = new Set(); if (more) eachItem(D.data, (it) => it.sizes.forEach((z) => { if (z.logo && z.price && !seen.has(z)) { seen.add(z); z.price = Math.max(0, z.price + more); } })); Object.assign(D.data.settings, op.args.p); }
};
const emptyReport = (D) => ({ sold: 0, count: 0, discounts: 0, cash: 0, mpesa: 0, owed: (D.customers || []).reduce((a, c) => a + c.balance, 0), hours: {}, days: {}, groups: [], best: [], staff: [] });
const freshReports = (D) => { D.reps ||= {}; PERIODS.forEach((k) => { const p = period(k), x = D.reps[k]; if (!x || x.p_from !== p.p_from || x.p_to !== p.p_to) D.reps[k] = { ...p, r: emptyReport(D), partial: true }; }); };

// Works out what the screens show.
function rebuild() {
  if (!base) return;
  const D = structuredClone(base); freshReports(D);
  waiting().forEach((op) => { try { APPLY[op.fn](D, op); } catch (e) { console.error(op.fn, e); } });
  S.data = D.data; S.customers = D.customers || null; S.recent = D.recent || null; S.log = D.log || null; S.reps = D.reps;
  S.customers?.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  if (S.receipt) S.receipt = salesIn(D, S.receipt.id)[0] || S.receipt;
  if (!S.data.groups.some((g) => g.id === S.g)) S.g = S.data.groups[0]?.id;
  loadPhotos();
}

// ---------- talking to the database ----------
// Errors with .net = true mean the database could not be reached, so nothing is known about the result.
async function post(fn, args, ms = 20000, quiet) { // quiet: a slow photo does not mean the shop is offline
  const net = () => { if (!quiet) S.offline = true; return Object.assign(new Error('No internet. Check the connection and try again.'), { net: true }); };
  if (navigator.onLine === false) throw net();
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms); let r, j;
  try {
    r = await fetch(DUKA.URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: DUKA.KEY }, body: JSON.stringify(args), signal: c.signal });
    const x = await r.text(); j = x ? JSON.parse(x) : null;
  } catch { throw net(); } finally { clearTimeout(t); }
  if (r.status >= 500 || r.status === 429 || r.status === 408) throw net();
  S.offline = false;
  if (!r.ok) throw new Error(j?.message || 'Something went wrong. Try again.');
  return j;
}
const sendPhoto = async (op) => {
  const id = op.args.p_photo, [t, f] = id ? [await kvGet('th:' + id), await kvGet('ph:' + id)] : [];
  if (id && !(t && f)) throw new Error('The photo is no longer on this device. Add it again.');
  return post('pos_sync', { p_token: op.token, p_key: op.key, p_fn: op.fn, p_args: { ...op.args, p_thumb: t, p_full: f }, p_at: op.at }, 60000, true);
};
const send = (op, at) => op.fn === 'pos_save_photo' ? sendPhoto(op) : post('pos_sync', { p_token: op.token, p_key: op.key, p_fn: op.fn, p_args: op.args, p_at: at }, at ? 20000 : 9000);
function confirmed(op, res) { // the database has it: move the change from the queue into base, with its real numbers
  const m = realIds(op, res); ver++; m.forEach((v, k) => known.set(k, v));
  saveQueue(queue().filter((o) => o.key !== op.key).map((o) => (m.size ? { ...swapIds(o, m), key: o.key, token: o.token } : o)));
  if (base) { APPLY[op.fn](base, swapIds(op, m), res); keepBase(); }
  if (m.size) {
    ['ed', 'gr', 'payF', 'st', 'sale'].forEach((k) => { if (S[k]) S[k] = swapIds(S[k], m); }); ['g', 'l', 'pick', 'pickL', 'size'].forEach((k) => { if (m.has(S[k])) S[k] = m.get(S[k]); }); saveSale();
    if (S.receipt && m.has(S.receipt.id)) S.receipt = res;
    const { v, id } = route(); if (m.has(id)) history.replaceState(null, '', '#' + v + '-' + m.get(id));
  }
  rebuild();
}

// Saves a change. With internet the database checks it first; without, it is kept here and sent later.
// Returns { res } when the database confirmed it, or {} when it is waiting. op.tmp holds the numbers to use meanwhile.
async function change(fn, args, tmp = {}, key = uid()) {
  const op = { key, fn, args: swapIds(args, known), tmp: swapIds(tmp, known), at: new Date().toISOString(), token: S.token, who: S.data.me.name };
  if (!S.offline && !urgent().length && fn !== 'pos_save_photo') {
    flying++; ver++;
    try { const res = await send(op, null); confirmed(op, res); later(); return { res, id: res?.id }; }
    catch (e) { if (!e.net) { if (/^LOGIN:/.test(e.message)) { signOut(); throw new Error('Please log in again.'); } throw e; } } finally { flying--; }
  }
  saveQueue([...queue().filter((o) => o.key !== key), op]); rebuild(); setTimeout(sync, 0);
  return { id: op.tmp.id };
}

// Sends what is waiting, oldest first. One tab at a time; a change sent twice is recorded once.
async function sync() {
  if (syncing || !waiting().length) return; syncing = true; let sent = 0;
  const work = async () => {
    for (let op; (op = urgent()[0] || waiting()[0]);) {
      const photo = op.fn === 'pos_save_photo';
      const fail = (msg) => { saveQueue(queue().map((o) => (o.key === op.key ? { ...o, bad: msg } : o))); ver++; rebuild(); };
      if (hasTmp(op.args)) { fail('It belongs to an earlier change that was not accepted.'); continue; }
      if (!photo) { flying++; ver++; }
      try { confirmed(op, await send(op, op.at)); sent++; render(); }
      catch (e) {
        if (e.net) break;
        if (/^LOGIN:/.test(e.message)) {
          if (!S.token || S.token === op.token) { if (S.token) { signOut(); toast('Please log in again to send your saved changes.'); } break; }
          if (S.data?.me.name === op.who) { saveQueue(queue().map((o) => (o.key === op.key ? { ...o, token: S.token } : o))); continue; }
          fail(op.who + "'s login has ended. Send it again to record it under your name."); continue;
        }
        fail(e.message);
      } finally { if (!photo) flying--; }
    }
  };
  try { if (navigator.locks) await navigator.locks.request('duka-sync', { ifAvailable: true }, (l) => l && work()); else await work(); } catch (e) { toast(e.message); }
  syncing = false;
  const bye = store.get('bye') || []; for (const t of bye) if (!queue().some((o) => o.token === t)) { post('pos_logout', { p_token: t }).then(() => store.set('bye', (store.get('bye') || []).filter((x) => x !== t)), () => {}); }
  if (sent) { if (!waiting().length && S.data) toast(refused().length ? 'Some changes were not accepted. See the list.' : 'All changes sent'); later(); }
  render();
}

// Fetches fresh figures. Dropped if a change was being saved meanwhile, because the answer could be half old.
const PERIODS = ['Today', 'Last 7 days', 'This month'];
const SOURCES = { data: () => ['pos_boot'], customers: () => ['pos_customers'], recent: () => ['pos_recent'], log: () => ['pos_log'] };
async function pull(parts, first) {
  if (!S.token || (!first && (flying || urgent().length))) return false;
  const v = ver, tok = S.token, got = {};
  try {
    await Promise.all(parts.map(async (p) => { const rep = p.startsWith('rep:') && period(p.slice(4)), [fn, a] = rep ? ['pos_report', rep] : SOURCES[p](); got[p] = rep ? { ...rep, r: await post(fn, { p_token: tok, ...a }) } : await post(fn, { p_token: tok }); }));
  } catch (e) { if (/^LOGIN:/.test(e.message) && S.token === tok) { signOut(); throw new Error('Please log in again.'); } throw e; }
  if (S.token !== tok || v !== ver) return false;
  if (got.data) oneObject(got.data); base ||= { token: tok }; for (const p in got) { if (p.startsWith('rep:')) (base.reps ||= {})[p.slice(4)] = got[p]; else base[p] = got[p]; }
  keepBase(); rebuild(); return true;
}
const everything = () => ['data', 'customers', 'recent', ...(S.data?.me.role === 'admin' ? [...PERIODS.map((p) => 'rep:' + p), 'log'] : [])];
let laterT; const later = () => { clearTimeout(laterT); laterT = setTimeout(() => pull(everything()).then(render, render), 400); };
