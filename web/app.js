'use strict';
/* Supa Duka. Every number that matters (prices, discount limit, stock, balances) is checked again in the database. */

// ---------- small tools ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const flat = (v) => v == null || v === false ? '' : Array.isArray(v) ? v.map(flat).join('') : v instanceof Raw ? v.s : esc(v);
const h = (s, ...v) => new Raw(s.reduce((a, x, i) => a + flat(v[i - 1]) + x));
const num = (v) => Math.floor(Number(String(v ?? '').replace(/[^0-9.]/g, ''))) || 0;
const n = (v) => Number(v || 0).toLocaleString('en-US');
const kes = (v) => 'KES ' + n(v);
const TZ = 'Africa/Nairobi';
const day = (d, o) => new Date(d).toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', ...o });
const time = (d) => new Date(d).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (iso, k) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
const uid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const showPhone = (p) => p ? '0' + p.slice(3, 6) + ' ' + p.slice(6, 9) + ' ' + p.slice(9) : '';
const store = { get(k) { try { return JSON.parse(localStorage.getItem('duka.' + k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('duka.' + k) : localStorage.setItem('duka.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

const ic = (p, s = 20) => new Raw(`<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex:none">${p}</svg>`);
const I = { sell: '<path d="M4 7h16l-1.4 9H6.2L4 4H2"/><circle cx="8" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>', customers: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-4 3-6 6.5-6s5.900 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500"/>', stock: '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>', products: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.500" cy="8.500" r="1.300"/>', reports: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>', pdf: '<path d="M6 3h8l4 4v14H6zM12 10v7M9 14l3 3 3-3"/>', wa: '<path d="M4 20l1.300-4A8 8 0 1 1 8 18.800z"/><path d="M9 9c0 3.500 2.500 6 6 6"/>', lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>', plus: '<path d="M12 5v14M5 12h14"/>', share: '<path d="M12 15V4M8 7l4-4 4 4M5 13v7h14v-7"/>' };
// garment drawings: body, trim, lines
const G = {
  sweater: ['M22 8L10 14L4 44L13 46L17 28V58H47V28L51 46L60 44L54 14L42 8L32 24Z', 'M22 8L32 24L42 8L38 7L32 17L26 7ZM17 53H47V58H17ZM5 39L14.500 41L13 46L4 44ZM59 39L49.500 41L51 46L60 44Z', 'M17 28L18 20M47 28L46 20', 'Sweater'],
  shirt: ['M22 8L10 14L4 44L13 46L17 28V58H47V28L51 46L60 44L54 14L42 8L32 16Z', 'M22 8L32 16L27 23L18 10ZM42 8L32 16L37 23L46 10Z', 'M32 17V58M17 28L18 20M47 28L46 20M36 30H43V37H36Z', 'Shirt'],
  tshirt: ['M23 9L9 15L4 29L14 33L17 27V57H47V27L50 33L60 29L55 15L41 9Q32 19 23 9Z', 'M23 9Q32 19 41 9L45 11Q32 25 19 11Z', 'M17 27L18 21M47 27L46 21', 'T-shirt'],
  trousers: ['M19 6H45L50 58H36L32 25L28 58H14Z', 'M19 6H45L45.500 11H18.500Z', 'M32 11V25M24 14L21 55M40 14L43 55', 'Trousers'],
  shorts: ['M17 12H47L54 48H35L32 32L29 48H10Z', 'M17 12H47L48 18H16Z', 'M32 18V32M23 20L21 28M41 20L43 28', 'Shorts'],
  skirt: ['M21 10H43L57 54H7Z', 'M21 10H43L44.800 16H19.200Z', 'M25 16L17 54M32 16V54M39 16L47 54', 'Skirt'],
  dress: ['M23 6H27Q32 16 37 6H41L46 15L42 21V28L54 58H10L22 28V21L18 15Z', 'M22 25H42V30H21Z', 'M27 30L21 58M32 30V58M37 30L43 58', 'Dress'],
  book: ['M14 8H46Q50 8 50 12V56H14Z', 'M14 8H21V56H14Z', 'M27 20H43M27 27H43M27 34H37', 'Book'],
  tie: ['M27 6H37L35 15L42 46L32 58L22 46L29 15Z', 'M28 24L36.500 19L38 26L26.500 32ZM25 39L40 31L41.500 39L23.500 48Z', '', 'Tie'],
  socks: ['M20 6H34V34L50 44Q56 50 50 56Q46 59 40 56L20 44Z', 'M20 6H34V14H20Z', '', 'Socks'],
  bag: ['M14 22Q14 10 32 10Q50 10 50 22V56H14Z', 'M20 36H44V52H20Z', 'M26 10Q26 4 32 4Q38 4 38 10M14 30H50', 'Bag'],
  other: ['M8 20L32 8L56 20V46L32 58L8 46Z', 'M8 20L32 32L56 20L32 8Z', 'M32 32V58', 'Something else'] };
const pic = (kind, g, s = 64) => { const k = G[kind] || G.other, white = kind === 'shirt' || kind === 'socks', a = white ? '#ffffff' : kind === 'trousers' ? '#6d7079' : kind === 'tshirt' ? g.c2 : g.c1, b = kind === 'shirt' ? '#ffffff' : white ? g.c1 : kind === 'trousers' ? '#565962' : kind === 'tshirt' ? g.c1 : g.c2;
  return new Raw(`<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 64 64" style="flex:none"><path d="${k[0]}" fill="${esc(a)}" stroke="#211a1d" stroke-opacity=".35"/><path d="${k[1]}" fill="${esc(b)}"/><path d="${k[2]}" fill="none" stroke="${white ? '#211a1d44' : '#ffffff77'}" stroke-width="1.2"/></svg>`); };
const stripe = (g) => h`<span class="stripe" style="background:repeating-linear-gradient(115deg,${g.c1} 0 9px,${g.c2} 9px 12px)"></span>`;

// ---------- state ----------
const newSale = () => ({ key: uid(), cart: [], disc: '', pay: 'Cash', how: 'M-Pesa', paid: '', cash: '', code: '', name: '', phone: '' });
const S = { code: store.get('code') || '', codeIn: store.get('code') || '', token: store.get('token'), start: null, who: null, pin: '', err: '', busy: false, offline: false,
  data: null, customers: null, recent: null, sale: store.get('sale') || newSale(), g: null, l: null, q: '', pick: null, size: null, qty: 1,
  filter: 'All', cq: '', payF: { amt: '', how: 'M-Pesa', code: '', key: uid() }, st: { item: null, add: {}, key: uid(), fix: null }, ed: null, gr: null, set: null, person: null, per: 'Today', rep: null, log: null, receipt: null, cancel: null };
const app = document.getElementById('app'), toastEl = document.getElementById('toast');
let toastT; const toast = (t) => { toastEl.textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.textContent = ''; }, 4500); };
const admin = () => S.data?.me.role === 'admin';
const route = () => { const m = /^#([a-z]*)(?:-(-?\d+))?/.exec(location.hash) || []; return { v: m[1] || 'sell', id: m[2] ? Number(m[2]) : null }; };
const go = (to) => { if (location.hash === '#' + to) render(); else location.hash = to; };

// ---------- talking to the database ----------
async function rpc(fn, args = {}) {
  try { return await post(fn, args); } catch (e) {
    if (e.message.startsWith('LOGIN:')) { signOut(); throw new Error('Please log in again.'); }
    if (e.message.startsWith('CODE:')) { S.code = ''; store.set('code', null); throw new Error('That shop code is not right.'); }
    throw e; }
}
const call = (fn, a) => rpc(fn, { p_token: S.token, ...a });
const boot = () => pull(['data'], true);
async function run(fn) { if (S.busy) return; S.busy = true; S.err = ''; render(); try { await fn(); } catch (e) { S.err = e.message; if (S.data) toast(e.message); } S.busy = false; render(); }
function signOut() { S.token = null; dropBase(); S.data = S.customers = S.recent = S.reps = S.log = S.set = S.ed = S.gr = S.receipt = null; S.pin = ''; store.set('token', null); setTimeout(() => { if (!S.token && !S.start && !S.busy) run(begin); }, 0); }
async function load() { // fresh figures for this page; what is on the device shows meanwhile
  const { v, id } = route(); if (!S.token || !S.data) return;
  const parts = { customers: ['customers'], recent: ['recent'], reports: ['rep:' + S.per], log: ['log'] }[v];
  try {
    if (v === 'receipt') { const s = salesIn(S, id)[0]; if (s) { S.receipt = s; if (id > 0) { render(); await pull(['recent']); } } else if (id > 0) S.receipt = await call('pos_sale', { p_sale: id }); }
    else if (parts && (admin() || !/reports|log/.test(v))) await pull(parts);
  } catch (e) { if (!e.net || !S.data) { S.err = e.message; toast(e.message); } }
  render();
}
const period = (k = S.per) => { const t = today(); return k === 'Today' ? { p_from: t, p_to: t } : k === 'Last 7 days' ? { p_from: addDays(t, -6), p_to: t } : { p_from: t.slice(0, 8) + '01', p_to: t }; };

// ---------- looking things up ----------
const all = () => S.data.groups.flatMap((g) => g.levels.flatMap((l) => l.items.map((it) => ({ ...it, raw: it, sizes: it.sizes.filter((z) => !z.logo || z.logo === g.id), g, l, where: g.short + (g.levels.length > 1 ? ', ' + l.name : '') }))));
const normPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return /^0[17]\d{8}$/.test(d) ? '254' + d.slice(1) : /^254[17]\d{8}$/.test(d) ? d : /^[17]\d{8}$/.test(d) ? '254' + d : null; };
const cleanCode = (c) => String(c || '').toUpperCase().replace(/\s/g, '');
const codeWhy = (c) => { const x = cleanCode(c); return !/^[A-Z0-9]{8,12}$/.test(x) ? 'Type the M-Pesa code' : [...(S.recent || []), ...(S.customers || []).flatMap((y) => y.sales)].some((y) => y.payments.some((p) => p.code === x && !p.cancelled)) ? 'That M-Pesa code was already used' : ''; };
// The item as shown for the school being looked at (an item can belong to several).
const itemAt = (id, lv = curL()?.id) => { const a = all().filter((x) => x.id === id); return a.find((x) => x.l.id === lv) || a[0]; };
const places = (id) => all().filter((x) => x.id === id), others = (it) => places(it.id).filter((x) => x.l.id !== it.l.id).map((x) => x.where).join('; ');
const findV = (id, lv) => { const a = all().filter((it) => it.sizes.some((x) => x.id === id)), it = a.find((x) => x.l.id === lv) || a[0]; return it ? { it, z: it.sizes.find((x) => x.id === id) } : null; };
const free = (z) => z.stock - z.held;
const logoPrice = (d = S.data) => d.settings.logo_price ?? 100;
const sizeText = (z) => sizeName(z.label) + (z.logo ? ', with logo' : ''), sizeTag = (z) => z.label + (z.logo ? ' with logo' : '');
const sizeName = (l) => /^\d+$/.test(l) ? 'size ' + l : l;
const range = (it) => { const p = it.sizes.map((z) => z.price).filter(Boolean); if (!p.length) return 'No price yet'; const a = Math.min(...p), b = Math.max(...p); return a === b ? kes(a) : kes(a) + ' to ' + n(b); };
const cap = (t, s = S.data.settings) => { const raw = t * s.discount_pct / 100; return raw < 50 ? 0 : Math.round(raw / s.discount_step) * s.discount_step; };
function sums() {
  const s = S.sale, lines = s.cart.map((c) => ({ ...c, f: findV(c.v, c.l) })).filter((c) => c.f), total = lines.reduce((a, c) => a + c.q * c.f.z.price, 0), max = cap(total), d = num(s.disc), over = d > max, due = total - (over ? 0 : d), inst = s.pay === 'Installment', paid = num(s.paid);
  const phoneOk = !s.phone.trim() || /^(0|254|\+254)?[17]\d{8}$/.test(s.phone.replace(/[\s-]/g, '')), needCode = s.pay === 'M-Pesa' || (inst && s.how === 'M-Pesa');
  const why = !lines.length ? 'Add items first' : over ? 'Lower the discount first' : !phoneOk ? 'Check the phone number' : inst && !(s.name.trim() && s.phone.trim()) ? 'Installments need a name and phone' : inst && !paid ? 'Type the amount paid now' : inst && paid >= due ? 'Paid in full: choose Cash or M-Pesa' : s.pay === 'Cash' && s.cash && num(s.cash) < due ? 'Cash is less than the amount to pay' : needCode ? codeWhy(s.code) : '';
  return { lines, total, max, d, over, due, inst, paid, needCode, why, count: lines.reduce((a, c) => a + c.q, 0) };
}
const saveSale = () => store.set('sale', S.sale);

// ---------- pieces ----------
const chips = (key, list, cls = 'wrap') => h`<div class="${cls}">${list.map((x) => { const v = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return h`<button class="chip ${getP(key) === v ? 'on' : ''}" aria-pressed="${String(getP(key) === v)}" data-a="set" data-k="${key}" data-v="${v}">${t}</button>`; })}</div>`;
const inp = (key, label, o = {}) => h`<label class="f">${label}<input id="i-${key.replace(/\W/g, '-')}" data-i="${key}" value="${getP(key) ?? ''}" placeholder="${o.ph || ''}" inputmode="${o.num ? 'numeric' : o.dec ? 'decimal' : o.tel ? 'tel' : 'text'}" autocomplete="off" ${o.type ? h`type="${o.type}"` : ''} ${o.max ? h`maxlength="${o.max}"` : ''}></label>`;
const getP = (k) => k.split('.').reduce((o, x) => o?.[x], S);
const setP = (k, v) => { const p = k.split('.'), last = p.pop(); p.reduce((o, x) => o[x], S)[last] = v; };
const groupChips = (fn = 'group') => h`<div class="wrap groups">${S.data.groups.map((g) => h`<button class="chip ${!S.q && g.id === S.g ? 'on' : ''}" aria-pressed="${String(g.id === S.g)}" data-a="${fn}" data-v="${g.id}">${stripe(g)}${g.short}</button>`)}</div>`;
const curG = () => S.data.groups.find((g) => g.id === S.g) || S.data.groups[0];
const curL = () => { const g = curG(); return g?.levels.find((l) => l.id === S.l) || g?.levels[0]; };
const levelChips = () => { const g = curG(); return g && g.levels.length > 1 ? h`<div class="wrap">${g.levels.map((l) => h`<button class="chip ${l === curL() ? 'on' : ''}" aria-pressed="${String(l === curL())}" data-a="level" data-v="${l.id}">${l.name}</button>`)}</div>` : ''; };
const stepper = (v, q) => h`<div class="qty"><button class="sq" aria-label="One less" data-a="less" data-v="${v}">−</button><span class="n">${q}</span><button class="sq" aria-label="One more" data-a="more" data-v="${v}">+</button></div>`;
const cartLines = (c) => c.lines.map((x) => h`<div class="line"><div class="row"><div><b>${x.f.it.name}</b><div class="mut sm">${x.f.it.where}, ${sizeText(x.f.z)} at ${n(x.f.z.price)}</div></div><b class="n nw">${n(x.q * x.f.z.price)}</b></div>${stepper(x.v, x.q)}</div>`);

// ---------- pages ----------
function vSell() {
  const q = S.q.trim().toLowerCase(), c = sums(), items = q ? all().filter((x) => (x.name + ' ' + x.where + ' ' + x.g.name).toLowerCase().includes(q)) : all().filter((x) => x.l.id === curL()?.id);
  return { t: 'New sale', act: h`<button class="btn alt s" data-a="go" data-v="recent">Recent sales</button>`, bar: c.count > 0, body: h`<div class="cols"><div class="a stack"><input id="q" data-i="q" type="search" aria-label="Search products" placeholder="Search all products" value="${S.q}">${groupChips()}${q ? '' : levelChips()}
    <div class="grid">${items.map((it) => h`<button class="tile" data-a="open" data-v="${it.id}-${it.l.id}"><span class="pic ${small.has(it.photo) ? 'shot' : ''}">${look(it, it.g, 100)}</span><span class="t">${it.name}</span><span class="mut sm">${it.where}</span><span class="p n">${range(it)}</span></button>`)}</div>
    ${items.length ? '' : h`<p class="mut">${q ? 'Nothing matches that search.' : 'No items here yet.'}</p>`}</div>
    <section class="b card nop"><div class="row"><h2>This sale</h2>${c.count ? h`<button class="link" data-a="clear">Clear</button>` : ''}</div>${c.count ? cartLines(c) : h`<p class="mut" style="padding:24px 0">Tap a product to start a sale.</p>`}
      <div class="row line n" style="font-size:22px;font-weight:800;padding:16px 0"><span>Total</span><span>${kes(c.total)}</span></div>${c.count ? h`<button class="btn big full" data-a="go" data-v="pay">Go to payment</button>` : ''}</section></div>
    ${c.count ? h`<button class="btn cartbar" data-a="go" data-v="pay"><span class="n">${c.count} ${c.count === 1 ? 'item' : 'items'}, ${kes(c.total)}</span><span>Go to payment</span></button>` : ''}` };
}
function vPick() {
  const it = itemAt(S.pick, S.pickL); if (!it) return '';
  const both = it.sizes.some((x) => x.logo) && it.sizes.some((x) => !x.logo), logo = both ? !!S.pickLogo : it.sizes.some((x) => x.logo), z = it.sizes.find((x) => x.id === S.size), inCart = (id) => S.sale.cart.find((c) => c.v === id)?.q || 0, room = z ? free(z) - inCart(z.id) : 0;
  return h`<div class="over" data-a="closeBg"><section class="sheet" role="dialog" aria-label="Choose size"><div class="row">${it.photo && small.has(it.photo) ? h`<button class="zoom" data-a="big" aria-label="Larger photo">${look(it, it.g, 64)}</button>` : pic(it.kind, it.g)}<div style="flex:1"><h2>${it.name}</h2><p class="mut">${it.where}</p></div><button class="sq" aria-label="Close" data-a="close">${ic(I.x)}</button></div>${S.big && it.photo ? h`<img class="photo" src="${largeOf(it.photo)}" alt="Photo of ${it.name}">` : ''}
    ${both ? h`<div class="eq"><button class="chip ${logo ? '' : 'on'}" aria-pressed="${String(!logo)}" data-a="logo" data-v="0">Without logo</button><button class="chip ${logo ? 'on' : ''}" aria-pressed="${String(logo)}" data-a="logo" data-v="1">With logo, +${logoPrice()}</button></div>` : logo ? h`<p class="mut">With ${it.g.short} logo</p>` : ''}
    <div class="sizes">${it.sizes.filter((x) => !!x.logo === logo).map((x) => h`<button class="${x.id === S.size ? 'on' : ''}" aria-pressed="${String(x.id === S.size)}" data-a="size" data-v="${x.id}" ${free(x) - inCart(x.id) < 1 || !x.price ? 'disabled' : ''}><b>${x.label}</b><span class="n">${x.price ? kes(x.price) : 'No price'}</span><span class="sm">${free(x) < 1 ? 'Out of stock' : free(x) + ' left'}</span></button>`)}</div>
    <div class="row"><b>Quantity</b><div class="qty"><button class="sq" aria-label="One less" data-a="qless">−</button><span class="n">${S.qty}</span><button class="sq" aria-label="One more" data-a="qmore">+</button></div></div>
    <button class="btn big" data-a="add" ${z && room >= S.qty ? '' : 'disabled'}>${z ? h`Add to sale${z.logo ? ' with logo' : ''}, ${kes(z.price * S.qty)}` : 'Choose a size'}</button></section></div>`;
}
function vPay() {
  const s = S.sale, c = sums(), quick = c.max ? [...new Set([0, c.max > 50 ? 50 : 0, c.max])] : [];
  if (!c.count) return { t: 'Payment', back: 'sell', body: h`<p>The sale is empty.</p><button class="btn" data-a="go" data-v="sell">Choose items</button>` };
  return { t: 'Payment', back: 'sell', body: h`<div class="cols"><div class="stack h"><section class="card"><div class="row"><h2>Items</h2><button class="link" data-a="go" data-v="sell">Add more</button></div>${cartLines(c)}</section>
    <section class="card stack"><h2>Customer <span class="mut sm">${c.inst ? 'needed for installments' : 'optional'}</span></h2><div class="wrap">${inp('sale.name', 'Name')}${inp('sale.phone', 'Phone for WhatsApp', { tel: 1 })}</div></section></div>
    <div class="stack h"><section class="card tight"><div class="row"><h2>Discount</h2><span class="mut">${c.max ? 'Up to ' + kes(c.max) + ' on this sale' : 'This sale is too small for a discount'}</span></div>
      ${c.max ? h`<div class="wrap">${quick.map((x) => h`<button class="chip ${c.d === x ? 'on' : ''}" data-a="disc" data-v="${x}">${x || 'None'}</button>`)}<input id="disc" data-i="sale.disc" aria-label="Discount in shillings" inputmode="numeric" placeholder="Other" value="${s.disc}" style="flex:1 1 80px;width:80px"></div>` : ''}${c.over ? h`<p class="note" role="alert">Too high. The most you can give is ${kes(c.max)}.</p>` : ''}</section>
    <section class="card stack"><h2>Payment</h2>${chips('sale.pay', ['Cash', 'M-Pesa', 'Installment'], 'eq')}
      ${c.inst ? h`${inp('sale.paid', 'Paying now', { num: 1 })}${chips('sale.how', ['Cash', 'M-Pesa'], 'eq')}<p class="note">Keep the items in the shop. They are held for this customer until the balance is paid.</p>` : ''}
      ${s.pay === 'Cash' ? inp('sale.cash', 'Cash received (to work out change)', { num: 1 }) : ''}${c.needCode ? inp('sale.code', 'M-Pesa code', { ph: 'From the M-Pesa message', max: 12 }) : ''}</section>
    <section class="total n"><div class="row"><span>Items total</span><span>${n(c.total)}</span></div><div class="row"><span>Discount</span><span>${c.over || !c.d ? '0' : '-' + n(c.d)}</span></div><div class="row big"><span>To pay</span><span>${kes(c.due)}</span></div>
      ${c.inst ? h`<div class="row bal"><span>Balance left</span><span>${kes(Math.max(0, c.due - c.paid))}</span></div>` : ''}${s.pay === 'Cash' && num(s.cash) >= c.due ? h`<div class="row bal"><span>Change to give</span><span>${kes(num(s.cash) - c.due)}</span></div>` : ''}
      <button class="btn big" data-a="sell" ${c.why || S.busy ? 'disabled' : ''}>${S.busy ? 'Saving...' : c.why || 'Complete sale'}</button></section></div></div>` };
}
const state = (s) => s.status === 'cancelled' ? ['Cancelled', 'mut'] : s.status === 'held' ? [kes(s.due - s.paid) + ' owed', 'or'] : ['Paid', 'gr'];
function vReceipt(id) {
  const s = S.receipt; if (s?.id !== id) return { t: 'Receipt', back: 'recent', body: h`<p>Loading...</p>` };
  const x = S.data.settings, bal = s.due - s.paid, held = s.status === 'held';
  return { t: 'Receipt ' + s.no, back: 'recent', body: h`<div class="cols"><div class="h"><section class="paper n"><div><div style="text-align:center"><div style="font-size:23px;font-weight:800">${x.shop_name}</div><div class="mut">${x.shop_phone}${x.till ? h`<br>M-Pesa ${x.till}` : ''}</div></div>
    <div class="row" style="align-items:flex-start"><div>Receipt ${s.no}${s.ref && s.ref !== s.no ? h`<br><span class="mut sm">Made offline as ${s.ref}</span>` : ''}<br>${day(s.at, { year: 'numeric' })}, ${time(s.at)}</div><div class="r">${s.name || 'Walk-in customer'}<br>Served by ${s.by}</div></div>
    <div class="dash tight">${s.lines.map((l) => h`<div class="row" style="align-items:flex-start"><div><b>${l.item}</b><div class="mut sm">${l.detail}, ${l.qty} x ${n(l.price)}</div></div><span>${n(l.qty * l.price)}</span></div>`)}</div>
    <div class="dash"><div class="row"><span>Items total</span><span>${n(s.total)}</span></div>${s.discount ? h`<div class="row"><span>Discount</span><span>-${n(s.discount)}</span></div>` : ''}<div class="row" style="font-size:20px;font-weight:800"><span>Total</span><span>${kes(s.due)}</span></div>
    ${s.payments.filter((p) => !p.cancelled).map((p) => h`<div class="row"><span>${p.method} ${day(p.at)}${p.code ? ' ' + p.code : ''}</span><span>${n(p.amount)}</span></div>`)}</div>
    ${s.status === 'cancelled' ? h`<p class="note">CANCELLED: ${s.reason}</p>` : held ? h`<div class="note row" style="font-size:17px"><span>Balance to pay</span><span>${kes(bal)}</span></div><p class="mut" style="text-align:center">Items are kept at the shop until the balance is paid.</p>` : h`<p class="mut" style="text-align:center">Fully paid. Thank you.</p>`}</div></section></div>
    <div class="h stack">${s.waiting ? h`<p class="note">Saved on this device. It gets its SD number when the internet is back.</p>` : ''}${s.status === 'cancelled' ? '' : held ? h`<section class="card tight"><h2 class="or">Keep these items in the shop</h2><p>They are set aside for ${s.name}. Hand them over when the balance of ${kes(bal)} is paid.</p><button class="link" style="align-self:flex-start" data-a="go" data-v="customers-${s.customer}">Open the customer's account</button></section>` : h`<p class="note ok">Paid in full. Give the customer their items.</p>`}
    <section class="card tight"><h2>Send the receipt</h2><button class="btn go big" data-a="wa">${ic(I.wa)}<span>WhatsApp message${s.phone ? h` to <span class="nw">${showPhone(s.phone)}</span>` : ''}</span></button>${canShare() ? h`<button class="btn alt big" data-a="sharePdf">${ic(I.share)}Share the PDF</button>` : ''}<button class="btn alt big" data-a="pdf">${ic(I.pdf)}Save as PDF</button><button class="btn alt" data-a="go" data-v="sell">Start a new sale</button></section>
    ${admin() && s.status !== 'cancelled' ? h`<section class="card tight">${S.cancel == null ? h`<button class="link" style="align-self:flex-start" data-a="askCancel">Cancel this sale</button>` : h`<h2>Cancel this sale?</h2><p>The items go back on sale and its payments stop counting. Give the customer back ${kes(s.paid)}. This cannot be undone.</p>${inp('cancel', 'Reason')}<div class="wrap"><button class="btn" data-a="cancelSale" ${S.cancel.trim() && !S.busy ? '' : 'disabled'}>Cancel the sale</button><button class="btn alt" data-a="keepSale">Keep it</button></div>`}</section>` : ''}</div></div>` };
}
function vRecent() {
  return { t: 'Recent sales', back: 'sell', body: !S.recent ? h`<p>Loading...</p>` : S.recent.length ? h`<div class="card list">${S.recent.map((s) => h`<button class="pick" data-a="go" data-v="receipt-${s.id}"><span><b>${s.no} ${s.name || 'Walk-in customer'}</b><br><span class="mut sm">${day(s.at)}, ${time(s.at)}, ${s.by}</span></span><span class="r n"><b>${kes(s.due)}</b><br><span class="sm ${state(s)[1]}">${state(s)[0]}</span></span></button>`)}</div>` : h`<p class="mut">No sales yet.</p>` };
}
function vCustomers(id) {
  const cs = S.customers; if (!cs) return { t: 'Customers', body: h`<p>Loading...</p>` };
  const owing = cs.filter((c) => c.balance > 0), q = S.cq.trim().toLowerCase(), show = cs.filter((c) => (S.filter === 'All' || c.balance > 0) && (!q || (c.name + ' ' + c.phone + ' ' + showPhone(c.phone).replace(/ /g, '')).toLowerCase().includes(q))), c = cs.find((x) => x.id === id);
  const list = h`<div class="a stack ${c ? 'nop' : ''}"><div class="note row" style="border-radius:14px;padding:16px 18px"><div>Customers owe you<div class="n" style="font-size:30px;font-weight:800;line-height:1.1">${kes(owing.reduce((a, x) => a + x.balance, 0))}</div></div><span>${owing.length} ${owing.length === 1 ? 'customer' : 'customers'}</span></div>
    <div class="wrap">${chips('filter', ['All', 'Owing'])}<input id="cq" data-i="cq" type="search" aria-label="Search customers" placeholder="Name or phone" value="${S.cq}" style="flex:1 1 160px;width:160px"></div>
    ${show.length ? h`<div class="card list">${show.map((x) => h`<button class="pick ${x === c ? 'on' : ''}" data-a="cust" data-v="${x.id}"><span><b>${x.name}</b><br><span class="mut sm">${showPhone(x.phone)}</span></span><b class="n nw ${x.balance ? 'or' : 'gr'}">${x.balance ? kes(x.balance) : 'Paid up'}</b></button>`)}</div>` : h`<p class="mut">${cs.length ? 'Nobody matches.' : 'Customers appear here when you type their phone on a sale.'}</p>`}</div>`;
  return { t: 'Customers and balances', back: c ? 'customers' : null, body: h`<div class="cols">${list}${c ? h`<div class="h stack"><section class="card row"><div><h2 style="font-size:21px">${c.name}</h2><span class="mut">${showPhone(c.phone)}</span></div><div class="r"><span class="mut sm">Balance</span><div class="n ${c.balance ? 'or' : 'gr'}" style="font-size:22px;font-weight:800">${kes(c.balance)}</div></div></section>${c.sales.map(custSale)}</div>` : h`<div class="h nop"><p class="mut">Choose a customer to see their sales or record a payment.</p></div>`}</div>` };
}
function custSale(s) {
  const bal = s.due - s.paid, f = S.payF, open = f.sale === s.id, a = num(f.amt), bad = !a ? 'Type the amount' : a > bal ? 'More than the balance' : f.how === 'M-Pesa' ? codeWhy(f.code) : '';
  return h`<section class="card tight"><div class="row"><div><b>${s.no}</b><div class="mut sm">${day(s.at)}</div></div><b class="${state(s)[1]} n">${state(s)[0]}</b></div>
    <div class="mut">${s.lines.map((l) => l.qty + ' ' + l.item + ' (' + l.detail + ')').join('; ')}</div>
    <div class="n"><div class="row line"><span>To pay</span><b>${n(s.due)}</b></div>${s.payments.map((p) => h`<div class="row line"><span>${p.method}${p.code ? ' ' + p.code : ''}<span class="mut sm"> ${day(p.at)}${p.cancelled ? ', cancelled' : ''}</span></span><b class="gr">-${n(p.amount)}</b></div>`)}</div>
    ${s.status === 'held' ? open ? h`<div class="stack line"><h2>Record a payment</h2>${inp('payF.amt', 'Amount', { num: 1 })}${chips('payF.how', ['Cash', 'M-Pesa'], 'eq')}${f.how === 'M-Pesa' ? inp('payF.code', 'M-Pesa code', { ph: 'From the M-Pesa message', max: 12 }) : ''}
      <div class="row str n"><span>Balance after this</span><span>${kes(Math.max(0, bal - a))}</span></div>${a === bal ? h`<p class="note ok">This finishes the balance. Hand over the items after saving.</p>` : ''}<button class="btn" data-a="payBal" ${bad || S.busy ? 'disabled' : ''}>${S.busy ? 'Saving...' : bad || 'Save payment'}</button></div>` : h`<p class="note">Items held in the shop</p><button class="btn" data-a="openPay" data-v="${s.id}">Record a payment</button>` : ''}
    <button class="link" style="align-self:flex-start" data-a="go" data-v="receipt-${s.id}">Receipt</button></section>`;
}
function vStock(id) {
  const low = S.data.settings.low_stock, it = id && itemAt(id), t = S.st, tot = it ? it.sizes.reduce((a, z) => a + num(t.add[z.id]), 0) : 0, fz = it?.sizes.find((z) => z.id === t.fix?.v);
  const items = all().filter((x) => x.l.id === curL()?.id);
  return { t: 'Stock', back: it ? 'stock' : null, body: h`<div class="cols"><div class="a stack ${it ? 'nop' : ''}">${groupChips('groupStock')}${levelChips()}<p class="mut sm">Numbers are pieces you can sell. Orange means ${low} or fewer. Pieces held for installment customers are shown apart.</p>
    ${items.map((x) => { const held = x.sizes.reduce((a, z) => a + z.held, 0); return h`<section class="card tight" ${x === it ? h`style="border-color:var(--m)"` : ''}><div class="row"><div class="row">${look(x, x.g, 46)}<div><b>${x.name}</b><div class="mut">${x.sizes.reduce((a, z) => a + z.stock, 0)} in the shop${held ? ', ' + held + ' held' : ''}</div>${others(x) ? h`<div class="mut sm">Same pieces as ${others(x)}</div>` : ''}</div></div><button class="btn alt s nw" style="flex:none" data-a="stock" data-v="${x.id}">Add stock</button></div>
      <div class="cells">${x.sizes.map((z) => h`<div class="cell ${free(z) < 1 ? 'out' : free(z) <= low ? 'low' : ''}"><span>${z.label}</span>${z.logo ? h`<span class="lg">logo</span>` : ''}<b class="n">${free(z)}</b>${z.held ? h`<span>${z.held} held</span>` : ''}</div>`)}</div></section>`; })}</div>
    ${it ? h`<div class="h stack"><section class="card tight"><div><h2 style="font-size:20px">Add stock: ${it.name}</h2><p class="mut">${it.where}${others(it) ? '; ' + others(it) : ''}. Type how many arrived.${others(it) ? ' They count for all these schools.' : ''}</p></div><div>${it.sizes.map((z) => h`<label class="adds line n"><b>${sizeTag(z)}</b><span class="mut">${z.stock} now</span><input id="add-${z.id}" data-i="st.add.${z.id}" inputmode="numeric" placeholder="0" value="${t.add[z.id] || ''}"><b class="r">${z.stock + num(t.add[z.id])}</b></label>`)}</div>
      <button class="btn" data-a="addStock" ${tot && !S.busy ? '' : 'disabled'}>${S.busy ? 'Saving...' : tot ? 'Add ' + n(tot) + (tot === 1 ? ' piece' : ' pieces') : 'Type the pieces received'}</button></section>
      ${admin() ? h`<section class="card tight">${t.fix ? h`<h2>Correct a count</h2><p class="mut">Use this when the shelf and the app disagree. It is written in the activity log.</p><div class="wrap">${it.sizes.map((z) => h`<button class="chip ${fz === z ? 'on' : ''}" data-a="fixV" data-v="${z.id}">${sizeTag(z)}</button>`)}</div>${fz ? h`<div class="wrap">${inp('st.fix.n', 'Pieces on the shelf now (app says ' + fz.stock + ')', { num: 1 })}${inp('st.fix.why', 'Reason')}</div><button class="btn" data-a="fixSave" ${t.fix.n !== '' && t.fix.why.trim() && !S.busy ? '' : 'disabled'}>Save the count</button>` : ''}` : h`<button class="link" style="align-self:flex-start" data-a="fix">Correct a count</button>`}</section>` : ''}</div>` : h`<div class="h nop"><p class="mut">Choose an item to add stock.</p></div>`}</div>` };
}
const adminTabs = (cur) => h`<div class="eq onlyp">${[['products', 'Products'], ['settings', 'Settings']].map(([v, t]) => h`<button class="chip ${v === cur ? 'on' : ''}" data-a="go" data-v="${v}">${t}</button>`)}</div>`;
// Which schools use this item. Where a school already has it as an item of its own, the two are joined into one.
const spots = () => S.data.groups.flatMap((g) => g.levels.map((l) => ({ g, l, where: g.short + (g.levels.length > 1 ? ', ' + l.name : '') })));
const pieces = (it) => it.sizes.reduce((a, z) => a + z.stock, 0);
// On the edit page a size is one row; kinds says which pieces exist: 0 = plain, otherwise the school whose logo is on it.
const sizeRows = (sizes) => { const m = new Map(); sizes.forEach((z) => { const k = z.label.trim().toLowerCase(), base = z.price ? Math.max(0, z.price - (z.logo ? logoPrice() : 0)) : 0; if (!m.has(k)) m.set(k, { label: z.label, price: String(base || ''), kinds: {} }); const r = m.get(k); r.kinds[z.logo || 0] = { id: z.id }; if (!z.logo) r.price = String(z.price || ''); }); return [...m.values()]; };
const flatSizes = (rows) => rows.flatMap((z) => Object.entries(z.kinds).map(([k, x]) => ({ id: x.id, label: z.label, price: num(z.price) ? num(z.price) + (Number(k) ? logoPrice() : 0) : 0, logo: Number(k) || null })).sort((a, b) => (a.logo ? 1 : 0) - (b.logo ? 1 : 0)));
const joined = (e) => [...new Set(Object.values(e.join).map((j) => j.item).filter(Boolean))];
const joinsReady = (e) => Object.values(e.join).every((j) => !j.item || j.add !== null);
function shareBox(e, l) {
  const more = spots().filter((x) => x.l.id !== l.id); if (!more.length) return '';
  return h`<div class="tight line"><h2>Other schools with the same item</h2><p class="mut sm">Tick every school that uses these same clothes. They share one stock, so a sale for one school takes the piece off for all. They also share sizes, prices and the photo.</p>
    <div class="wrap">${more.map((x) => h`<button class="chip ${e.levels.includes(x.l.id) ? 'on' : ''}" aria-pressed="${String(e.levels.includes(x.l.id))}" data-a="share" data-v="${x.l.id}">${x.where}</button>`)}</div>
    ${more.filter((x) => e.join[x.l.id]).map((x) => { const j = e.join[x.l.id], o = j.item && x.l.items.find((y) => y.id === j.item), first = Object.entries(e.join).find(([, y]) => y.item === j.item)?.[0] === String(x.l.id);
    return h`<div class="tight card"><label class="f">Is it already on the list of ${x.where}?<select id="jn${x.l.id}" data-i="ed.join.${x.l.id}.pick"><option value="0">No, add it there</option>${x.l.items.filter((y) => y.id !== e.id).map((y) => h`<option value="${y.id}" ${y.id === j.item ? 'selected' : ''}>Yes, it is ${y.name}</option>`)}</select></label>
      ${o && first ? h`<p class="sm">${o.name} there has ${n(pieces(o))} pieces and will become one with this item.${pieces(o) ? ' Are those pieces counted here already?' : ''}</p>${pieces(o) ? h`<div class="eq"><button class="chip ${j.add === true ? 'on' : ''}" data-a="joinAdd" data-v="${x.l.id}">No, add ${n(pieces(o))}</button><button class="chip ${j.add === false ? 'on' : ''}" data-a="joinSame" data-v="${x.l.id}">Yes, same pieces</button></div>` : ''}` : ''}</div>`; })}</div>`;
}
const setJoin = (e, lv, id) => { const s = spots().find((x) => x.l.id === lv), o = s.l.items.find((y) => y.id === id), same = Object.values(e.join).find((j) => j.item === id); e.join[lv] = { item: o ? id : 0, pick: String(id || 0), add: !o ? true : same ? same.add : pieces(o) ? null : true }; if (o) places(id).forEach((x) => { if (!e.levels.includes(x.l.id)) { e.levels.push(x.l.id); e.join[x.l.id] = { ...e.join[lv] }; } }); };
const setAdd = (e, lv, add) => { const id = e.join[lv].item; Object.values(e.join).forEach((j) => { if (j.item === id) j.add = add; }); };
function vProducts() {
  const g = curG(), l = curL(), e = S.ed, d = S.gr, ready = e && e.name.trim() && e.sizes.length && e.sizes.every((z) => z.label.trim());
  const left = h`<section class="card tight h ${e ? 'nop' : ''}"><h2>Schools and groups</h2>${S.data.groups.map((x) => h`<button class="pick ${x === g ? 'on' : ''}" data-a="group" data-v="${x.id}">${stripe(x)}<b>${x.name}</b></button>`)}<button class="btn alt s" data-a="newGroup">${ic(I.plus)}Add a school or group</button></section>`;
  const mid = g ? h`<section class="card tight h ${e ? 'nop' : ''}"><div class="row"><h2>${g.short}</h2><button class="link" data-a="editGroup">Edit</button></div>${levelChips()}${(l?.items || []).map((x) => h`<button class="pick ${e?.id === x.id ? 'on' : ''}" data-a="editItem" data-v="${x.id}">${look(x, g, 40)}<span><b>${x.name}</b><br><span class="sm n">${range(x)}</span>${x.photo ? '' : h`<br><span class="sm addph">Add photo</span>`}${places(x.id).length > 1 ? h`<br><span class="sm mut">Shared with ${others({ id: x.id, l })}</span>` : ''}</span></button>`)}<button class="btn alt s" data-a="newItem">${ic(I.plus)}Add an item</button></section>` : '';
  const right = e ? h`<section class="card stack h"><div class="row"><div class="row">${pic(e.kind, g, 56)}<div><h2>${e.id ? 'Edit item' : 'New item'}</h2><span class="mut">${g.short}${g.levels.length > 1 ? ', ' + l.name : ''}</span></div></div><button class="sq bare" aria-label="Close" data-a="closeItem">${ic(I.x)}</button></div>
    ${inp('ed.name', 'Item name')}${photoBox(e)}<label class="f">Drawing, shown when there is no photo<select id="kind" data-i="ed.kind">${Object.entries(G).map(([k, v]) => h`<option value="${k}" ${k === e.kind ? 'selected' : ''}>${v[3]}</option>`)}</select></label>
    <div class="tight"><b>School logo</b><div class="eq"><button class="chip ${e.logo ? '' : 'on'}" aria-pressed="${String(!e.logo)}" data-a="useLogo" data-v="0">No logo</button><button class="chip ${e.logo ? 'on' : ''}" aria-pressed="${String(e.logo)}" data-a="useLogo" data-v="1">Sold with a logo too</button></div>${e.logo ? h`<p class="mut sm">Under each size, tick what you sell. With logo costs ${kes(logoPrice())} more and has its own stock. The price you type is without logo.${e.levels.length > 1 ? ' Pieces with the ' + g.short + ' logo are only for ' + g.short + '.' : ''}</p>` : ''}</div>
    <div class="tight"><div class="prices str sm"><span>Size</span><span>Price (KES)</span></div>${e.sizes.map((z, i) => h`<div class="prices"><input id="zl${i}" data-i="ed.sizes.${i}.label" aria-label="Size" value="${z.label}"><input id="zp${i}" data-i="ed.sizes.${i}.price" aria-label="Price" inputmode="numeric" placeholder="0" value="${z.price || ''}"><button class="sq bare" aria-label="Remove size" data-a="delSize" data-v="${i}">${ic(I.x)}</button></div>${e.logo ? h`<div class="eq kinds"><button class="chip ${z.kinds[0] ? 'on' : ''}" aria-pressed="${String(!!z.kinds[0])}" data-a="kind" data-v="${i}_0">Without logo</button><button class="chip ${z.kinds[g.id] ? 'on' : ''}" aria-pressed="${String(!!z.kinds[g.id])}" data-a="kind" data-v="${i}_1">With logo${num(z.price) ? ', ' + n(num(z.price) + logoPrice()) : ''}</button></div>` : ''}`)}</div>
    <div class="eq"><button class="btn alt s" data-a="addSize">Add a size</button><button class="btn alt s" data-a="samePrice">Same price for all</button></div>${shareBox(e, l)}<button class="btn" data-a="saveItem" ${ready && !S.busy && joinsReady(e) ? '' : 'disabled'}>${S.busy ? 'Saving...' : 'Save'}</button>${e.id ? h`<button class="link" data-a="dropItem">${e.sure ? 'Tap again to remove it' : places(e.id).length > 1 ? 'Remove from ' + g.short + (g.levels.length > 1 ? ', ' + l.name : '') + ' only' : 'Remove this item'}</button>` : ''}</section>` : h`<div class="h nop"><p class="mut">Choose an item to change its sizes and prices.</p></div>`;
  const sheet = d ? h`<div class="over" data-a="closeBg"><section class="sheet" role="dialog" aria-label="School or group"><div class="row"><h2>${d.id ? 'Edit' : 'Add a school or group'}</h2><button class="sq" aria-label="Close" data-a="closeGroup">${ic(I.x)}</button></div>${inp('gr.name', 'Full name')}${inp('gr.short', 'Short name for buttons and receipts')}
    <div class="row" style="justify-content:flex-start">${inp('gr.c1', 'Main colour', { type: 'color' })}${inp('gr.c2', 'Second colour', { type: 'color' })}</div>${d.levels.length > 1 ? '' : h`<div class="tight"><span class="sm str">School sections</span>${chips('gr.split', [['no', 'No sections'], ['yes', 'Primary and Junior']], 'eq')}${d.split === 'yes' ? h`<p class="mut sm">${curCount(d) ? 'The items already here will move to Primary. Add the Junior items after saving.' : 'Primary and Junior will each have their own items, sizes and prices.'}</p>` : ''}</div>`}<button class="btn" data-a="saveGroup" ${d.name.trim() && !S.busy ? '' : 'disabled'}>Save</button>
    ${d.id && d.levels.length > 1 ? h`<div class="tight line"><h2>Sections</h2><p class="mut sm">Rename, remove or add a section.</p>${d.levels.map((x, i) => h`<div class="row"><input id="lv${i}" aria-label="Section name" data-i="gr.levels.${i}.name" value="${x.name}"><button class="btn alt s" data-a="saveLevel" data-v="${i}">Save</button>${d.levels.length > 1 ? h`<button class="sq bare" aria-label="Remove section" data-a="dropLevel" data-v="${i}">${ic(I.x)}</button>` : ''}</div>`)}<div class="row"><input id="lvn" aria-label="New section" placeholder="New section" data-i="gr.nl" value="${d.nl}"><button class="btn alt s" data-a="saveLevel" data-v="new">Add</button></div></div>` : ''}
    ${d.id ? h`<button class="link" data-a="dropGroup">${d.sure ? 'Tap again to remove ' + d.name : 'Remove this school or group'}</button>` : ''}</section></div>` : '';
  return { t: 'Products and prices', back: e ? 'products' : null, body: h`${e ? '' : adminTabs('products')}<div class="cols">${left}${mid}${right}</div>${sheet}` };
}
function vSettings() {
  const x = S.data.settings, s = S.set ||= { shop_name: x.shop_name, shop_phone: x.shop_phone, till: x.till, discount_pct: String(x.discount_pct), discount_step: x.discount_step, low_stock: String(x.low_stock), logo_price: String(logoPrice()) }, p = S.person, pct = parseFloat(s.discount_pct) || 0, link = location.origin + location.pathname + '#shop-' + x.shop_code;
  return { t: 'Settings', body: h`${adminTabs('settings')}<div class="cols"><div class="h stack"><section class="card stack"><div><h2>Discount limit</h2><p class="mut">The most a cashier can take off a sale. They can give less.</p></div>${inp('set.discount_pct', 'Percent of the sale', { dec: 1 })}<div class="tight"><span class="sm">Round to the nearest</span>${chips('set.discount_step', [[50, 'KES 50'], [100, 'KES 100']], 'eq')}</div>
    <div class="n"><div class="row str sm"><span>If the sale is</span><span>Highest discount</span></div>${[1000, 2500, 5000, 10000, 20000].map((t) => { const c = cap(t, { discount_pct: pct, discount_step: s.discount_step }); return h`<div class="row line"><span>${kes(t)}</span><b>${c ? kes(c) : 'None'}</b></div>`; })}</div><p class="note">${pct ? 'Sales below ' + kes(Math.ceil(5000 / pct)) + ' get no discount, because ' + pct + '% of them is under KES 50.' : 'No discounts can be given.'}</p></section>
    <section class="card stack"><h2>Shop details for receipts</h2>${inp('set.shop_name', 'Shop name')}<div class="wrap">${inp('set.shop_phone', 'Shop phone', { tel: 1, ph: 'Add number' })}${inp('set.till', 'M-Pesa till or paybill', { ph: 'Add number' })}</div>${inp('set.low_stock', 'Warn when a size has this many or fewer', { num: 1 })}${inp('set.logo_price', 'Extra for a school logo (KES)', { num: 1 })}<button class="btn" data-a="saveSet" ${S.busy ? 'disabled' : ''}>Save settings</button></section></div>
    <div class="h stack"><section class="card tight"><h2>People who can log in</h2><div>${S.data.staff.map((u) => h`<div class="row line"><div><b>${u.name}</b><div class="mut sm">${u.role === 'admin' ? 'Admin' : 'Cashier'}${u.active ? '' : ', switched off'}</div></div><button class="btn alt s" data-a="person" data-v="${u.id}">Edit</button></div>`)}</div><button class="btn alt" data-a="person" data-v="new">${ic(I.plus)}Add a person</button></section>
    <section class="card tight"><h2>Add another phone or computer</h2><p>Open this link once on each device you use for the shop. Keep it private: only people with the link reach the login page.</p><p class="card sm" style="padding:10px;overflow-wrap:anywhere">${link}</p><div class="wrap"><button class="btn alt s" data-a="copyLink">Copy link</button><a class="btn alt s" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Supa Duka shop app: ' + link)}">Send on WhatsApp</a></div><button class="link" style="align-self:flex-start" data-a="newCode">${S.sureCode ? 'Tap again. Every other device must open the new link' : 'Lost a phone? Change the link'}</button></section>
    <section class="card tight"><h2>Activity log</h2><p class="mut">Stock added or corrected, price changes and cancelled sales, with who did it.</p><button class="btn alt s" data-a="go" data-v="log">Open the log</button></section></div></div>
    ${p ? h`<div class="over" data-a="closeBg"><section class="sheet" role="dialog" aria-label="Person"><div class="row"><h2>${p.id ? 'Edit ' + p.old : 'Add a person'}</h2><button class="sq" aria-label="Close" data-a="closePerson">${ic(I.x)}</button></div>${inp('person.name', 'Name')}${p.id === S.data.me.id ? '' : chips('person.role', [['cashier', 'Cashier'], ['admin', 'Admin']], 'eq')}${inp('person.pin', p.id ? 'New 4-digit PIN (leave empty to keep the old one)' : '4-digit PIN', { num: 1, max: 4 })}
      <button class="btn" data-a="savePerson" ${p.name.trim() && (p.id && !p.pin || /^\d{4}$/.test(p.pin)) && !S.busy ? '' : 'disabled'}>Save</button>${p.id && p.id !== S.data.me.id ? h`<button class="btn alt" data-a="flipPerson">${p.active ? 'Switch off this login' : 'Switch on this login'}</button>` : ''}</section></div>` : ''}` };
}
const li = (t, rows, to) => h`<section class="card h"><div class="row" style="padding-bottom:6px"><h2>${t}</h2>${to ? h`<button class="link" data-a="go" data-v="${to}">Open</button>` : ''}</div>${rows.length ? rows.map((r) => h`<div class="row line n"><span>${r[0]}</span><b class="nw">${r[1]}</b></div>`) : h`<p class="mut line">Nothing to show.</p>`}</section>`;
function vReports() {
  const rp = S.reps?.[S.per], r = rp && (!rp.partial || S.offline || urgent().length) ? rp.r : null, tabs = chips('per', ['Today', 'Last 7 days', 'This month']); if (!r) return { t: 'Reports', act: tabs, body: h`<p>Loading...</p>` };
  const p = period(); let bars = [];
  if (S.per === 'Today') { const hs = Object.keys(r.hours).map(Number), a = Math.min(8, ...hs), b = Math.max(17, ...hs); for (let i = a; i <= b; i += 2) bars.push([i + '-' + (i + 2), (r.hours[i] || 0) + (r.hours[i + 1] || 0)]); }
  else if (S.per === 'Last 7 days') for (let i = 0; i < 7; i++) { const d = addDays(p.p_from, i); bars.push([new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }), r.days[d] || 0]); }
  else { const m = p.p_from.slice(0, 8), last = Number(p.p_to.slice(8)); for (let a = 1; a <= last; a += 7) { const b = Math.min(a + 6, last); let t = 0; for (let i = a; i <= b; i++) t += r.days[m + String(i).padStart(2, '0')] || 0; bars.push([a === b ? String(a) : a + '-' + b, t]); } }
  const top = Math.max(1, ...bars.map((b) => b[1])), gt = Math.max(1, ...r.groups.map((x) => x.total)), short = (v) => v >= 10000 ? (v / 1000).toFixed(1) + 'k' : n(v);
  const seen = new Set(), low = all().flatMap((it) => it.sizes.filter((z) => !seen.has(z.id) && seen.add(z.id) && free(z) <= S.data.settings.low_stock).map((z) => [(z.logo ? it.g.short : [...new Set(places(it.id).map((x) => x.g.short))].join(', ')) + ': ' + it.name + ' ' + sizeTag(z), free(z) < 1 ? 'Out' : free(z) + ' left', free(z)])).sort((a, b) => a[2] - b[2]);
  return { t: 'Reports', act: tabs, body: h`<div class="onlyp">${chips('per', ['Today', 'Last 7 days', 'This month'])}</div><section class="kpi n"><div><small>Total sold, ${r.count} ${r.count === 1 ? 'sale' : 'sales'}</small><b>${kes(r.sold)}</b></div><div><small>Cash received</small><b>${kes(r.cash)}</b></div><div><small>M-Pesa received</small><b>${kes(r.mpesa)}</b></div><div><small>Discounts given</small><b>${kes(r.discounts)}</b></div><div><small>Customers owe now</small><b>${kes(r.owed)}</b></div></section>
    ${S.offline || urgent().length ? h`<p class="note">These are the last figures from the internet plus what was done on this device. Other devices' sales show when you are online.</p>` : ''}<p class="mut sm">Money received includes deposits and balances paid in this period, so it can differ from the total sold.</p>
    <div class="cols"><section class="card a tight"><h2>${S.per === 'Today' ? 'Sales by hour' : S.per === 'Last 7 days' ? 'Sales by day' : 'Sales by dates'}</h2><div class="bars n">${bars.map((b) => h`<div title="${b[0]}: ${kes(b[1])}"><b>${b[1] ? short(b[1]) : ''}</b><i style="height:${Math.round(b[1] / top * 150)}px"></i><em>${b[0]}</em></div>`)}</div></section>
    <section class="card h tight"><h2>Sales by school and group</h2>${r.groups.length ? r.groups.map((x) => h`<div><div class="row n"><span>${x.name}</span><b>${kes(x.total)}</b></div><div class="meter"><i style="width:${(x.total / gt * 100).toFixed(1)}%"></i></div></div>`) : h`<p class="mut">No sales in this period.</p>`}<p class="mut sm">Before discounts.</p></section></div>
    <div class="cols">${li('Money received by', r.staff.map((x) => [x.name, h`${n(x.cash)} cash, ${n(x.mpesa)} M-Pesa`]))}${li('Best sellers', r.best.slice(0, 5).map((x) => [x.name, x.qty + ' sold']))}${li('Running low (' + low.length + ')', low.slice(0, 6), 'stock')}</div>` };
}
const vLog = () => ({ t: 'Activity log', back: 'settings', body: !S.log ? h`<p>Loading...</p>` : h`<section class="card">${S.log.length ? S.log.map((x) => h`<div class="line"><div>${x.what}</div><div class="mut sm">${x.who}, ${day(x.at)}, ${time(x.at)}</div></div>`) : h`<p class="mut">Nothing yet.</p>`}</section>` });

const describe = (o) => { const x = o.args; return { pos_sell: () => 'Sale ' + refOf(o.key) + ' of ' + kes(x.p_lines.reduce((a, l) => a + l.q * l.p, 0) - x.p_discount) + (x.p_name ? ', ' + x.p_name : ''), pos_pay: () => 'Payment of ' + kes(x.p_amount) + ' by ' + x.p_method + (x.p_code ? ' ' + cleanCode(x.p_code) : ''), pos_cancel: () => 'Cancelled sale: ' + x.p_reason, pos_add_stock: () => 'Added ' + n(x.p_lines.reduce((a, l) => a + l.q, 0)) + ' pieces of stock', pos_correct_stock: () => 'Corrected a count from ' + x.p_was + ' to ' + x.p_count, pos_save_settings: () => 'Changed settings', pos_share_item: () => 'Schools that use ' + o.tmp.name, pos_save_photo: () => (x.p_photo ? 'Photo of ' : 'Removed the photo of ') + o.tmp.name }[o.fn]?.() || (x.p_active ? 'Saved ' : 'Removed ') + x.p_name; };
const syncBar = () => { const w = waiting().length, b = refused().length; if (!S.offline && !w && !b) return ''; return h`<button class="note syncbar" data-a="go" data-v="sync"><span>${b ? b + (b === 1 ? ' change was' : ' changes were') + ' not accepted' : S.offline ? 'Offline. Keep working, everything is saved on this device' : 'Sending your saved changes'}</span>${w ? h`<b class="nw">${w} to send</b>` : ''}</button>`; };
function vSync() {
  const w = waiting(), b = refused(), row = (o, extra) => h`<div class="line tight"><div><b>${describe(o)}</b><div class="mut sm">${o.who}, ${day(o.at)}, ${time(o.at)}</div></div>${extra}</div>`;
  return { t: 'Saved on this device', back: 'sell', body: h`${b.length ? h`<section class="card tight"><h2 class="or">Not accepted</h2><p class="mut">The database refused these, so they are not counted anywhere. Fix the cause, then send again.</p>${b.map((o) => row(o, h`<p class="note">${o.bad}</p><div class="wrap"><button class="btn alt s" data-a="resend" data-v="${o.key}">Send again</button>${admin() ? h`<button class="btn alt s" data-a="dropOp" data-v="${o.key}">${S.sureOp === o.key ? 'Tap again to delete it for good' : 'Delete'}</button>` : ''}</div>`))}</section>` : ''}
    <section class="card tight"><h2>Waiting to be sent</h2>${w.length ? h`<p class="mut">They are sent by themselves, oldest first, when the internet is back and this app is open. Do not clear this browser's data before that.</p>${w.map((o) => row(o, ''))}<button class="btn" data-a="syncNow">${syncing ? 'Sending...' : 'Try now'}</button>` : h`<p class="mut">Nothing is waiting.${b.length ? '' : ' Everything is in the database.'}</p>`}</section>` };
}
function vLogin() {
  const demo = { c1: '#22386f', c2: '#d9a92b' }, red = { c1: '#a3322b', c2: '#ffffff' }, green = { c1: '#1d6146', c2: '#e9e4d2' }, blue = { c1: '#22386f', c2: '#172850' }, st = S.start;
  const pad = h`<div class="dots" aria-label="${S.pin.length} of 4 digits typed">${[0, 1, 2, 3].map((i) => h`<i class="${i < S.pin.length ? 'on' : ''}"></i>`)}</div><div class="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Delete'].map((k) => h`<button type="button" class="${k.length > 1 ? 'w' : ''}" data-a="key" data-v="${k}" ${S.busy ? 'disabled' : ''}>${k}</button>`)}</div>`;
  const err = S.err ? h`<p class="note" role="alert">${S.err}</p>` : '';
  const form = !DUKA.URL ? h`<div class="box"><h2>Not connected yet</h2><p>The database address is missing from config.js.</p></div>`
    : S.code && !st && !S.busy && S.offline ? h`<div class="box"><h2 style="font-size:24px">No internet</h2><p>Logging in needs the internet. After that you can keep selling without it.</p>${waiting().length ? h`<p class="note">${waiting().length} saved on this device, to be sent when the internet is back.</p>` : ''}<button class="btn big" data-a="retry">Try again</button></div>`
    : !S.code || (!st && !S.busy) ? h`<form data-f="code"><h2 style="font-size:24px">Connect this device</h2><p>Open the shop link on this device, or type the shop code. An admin finds both in Settings.</p>${inp('codeIn', 'Shop code')}${err}<button class="btn big">Continue</button></form>`
    : !st ? h`<div class="box"><p>Opening the shop...</p></div>`
    : st.setup ? h`<div class="box"><h2 style="font-size:24px">Set up the shop</h2><p>You will be the admin. Type your name and choose a 4-digit PIN that is hard to guess.</p>${inp('who', 'Your name')}${pad}${err}<button class="btn big" data-a="setup" ${S.pin.length === 4 && String(S.who || '').trim() && !S.busy ? '' : 'disabled'}>${S.busy ? 'Saving...' : 'Start using the shop'}</button></div>`
    : h`<div class="box"><h2 style="font-size:24px">Who is selling?</h2><div class="wrap">${st.staff.map((u) => h`<button class="chip ${u.id === S.who ? 'on' : ''}" style="flex:1 1 100px;min-height:58px;flex-direction:column;gap:0" aria-pressed="${String(u.id === S.who)}" data-a="who" data-v="${u.id}">${u.name}<span class="sm" style="font-weight:500">${u.role === 'admin' ? 'Admin' : 'Cashier'}</span></button>`)}</div><p style="text-align:center;font-weight:500">${S.busy ? 'Checking...' : S.who ? 'Enter your 4-digit PIN' : 'Tap your name, then type your PIN'}</p>${pad}${err}</div>`;
  return h`<div class="login"><div class="art"><div><h1>Supa Duka <br>Enterprise</h1><p style="margin-top:14px;font-size:18px">School uniforms, books and accessories</p></div><div class="rail">${[['sweater', demo], ['dress', red], ['sweater', green], ['shirt', demo], ['trousers', demo], ['skirt', blue]].map(([k, g]) => pic(k, g, 150))}</div></div><div class="in">${form}</div></div>`;
}

// ---------- drawing ----------
// Changes only what differs, so a phone keyboard stays open while someone is typing.
function morph(a, b) {
  const kids = [...b.childNodes];
  kids.forEach((y, i) => {
    let x = a.childNodes[i];
    if (y.id && x?.id !== y.id) { const f = [...a.children].find((k) => k.id === y.id); if (f) { while (a.childNodes[i] !== f) a.childNodes[i].remove(); x = f; } }
    if (!x) return a.append(y);
    if (x.nodeName !== y.nodeName || (x.id || '') !== (y.id || '')) return x.replaceWith(y);
    if (x.nodeType !== 1) { if (x.data !== y.data) x.data = y.data; return; }
    for (const t of [...x.attributes]) if (!y.hasAttribute(t.name)) x.removeAttribute(t.name);
    for (const t of y.attributes) if (x.getAttribute(t.name) !== t.value) x.setAttribute(t.name, t.value);
    morph(x, y);
    if (x.nodeName === 'INPUT' && x.value !== y.value || x.nodeName === 'SELECT' && x.value !== y.value) x.value = y.value;
  });
  while (a.childNodes.length > kids.length) a.lastChild.remove();
}
const draw = (html) => { const t = document.createElement('div'); t.innerHTML = html; morph(app, t); };
const TABS = [['sell', 'Sell'], ['customers', 'Customers'], ['stock', 'Stock']], ATABS = [['products', 'Products'], ['reports', 'Reports'], ['settings', 'Settings']];
const PARENT = { pay: 'sell', receipt: 'sell', recent: 'sell', log: 'settings', sync: 'sell' };
function render() {
  const a = document.activeElement, fid = a?.id, sel = fid && a.type !== 'color' ? [a.selectionStart, a.selectionEnd] : null, sheetTop = app.querySelector('.sheet')?.scrollTop || 0;
  if (!S.token || !S.data) draw(S.token && !S.err ? '<p style="padding:24px">Opening the shop...</p>' : flat(vLogin()));
  else {
    let { v, id } = route(); if (!admin() && ['products', 'reports', 'settings', 'log'].includes(v)) v = 'sell';
    const p = ({ sell: vSell, pay: vPay, receipt: vReceipt, recent: vRecent, customers: vCustomers, stock: vStock, products: vProducts, settings: vSettings, reports: vReports, log: vLog, sync: vSync }[v] || vSell)(id), cur = PARENT[v] || v, nav = (t, k = cur) => t.map(([x, l]) => h`<button class="${x === k ? 'on' : ''}" ${x === k ? h`aria-current="page"` : ''} data-a="go" data-v="${x}">${ic(I[x], 22)}${l}</button>`);
    draw(flat(h`<div class="shell"><nav class="side" aria-label="Main"><b>${S.data.settings.shop_name}</b>${nav(TABS)}${admin() ? h`<small style="padding-top:16px">Admin</small>${nav(ATABS)}` : ''}<span class="sp"></span><small>${S.offline ? 'Offline' : 'Connected'}</small><button data-a="lock">${ic(I.lock)}${S.data.me.name}: lock</button></nav>
      <header class="phead">${p.back ? h`<button aria-label="Back" data-a="go" data-v="${p.back}">${ic(I.back, 24)}</button>` : ''}<h1>${p.t}</h1><button data-a="lock" aria-label="Lock">${ic(I.lock)}${S.data.me.name}</button></header>
      <main class="main ${p.bar ? 'bar' : ''}"><div class="top ${p.act ? (v === 'sell' ? '' : 'nop') : 'nop'}"><h1>${p.back ? h`<button class="sq nop" style="display:inline-flex;vertical-align:middle;margin-right:10px" aria-label="Back" data-a="go" data-v="${p.back}">${ic(I.back)}</button>` : ''}${p.t}</h1>${p.act || ''}</div>${syncBar()}${p.body}</main>
      <nav class="tabs" aria-label="Main">${nav([...TABS, ...(admin() ? [['reports', 'Reports'], ['products', 'Admin']] : [])], cur === 'settings' ? 'products' : cur)}</nav></div>${v === 'sell' && S.pick ? vPick() : ''}`));
  }
  if (fid) { const e = document.getElementById(fid); if (e && e !== document.activeElement) { e.focus({ preventScroll: true }); try { if (sel) e.setSelectionRange(...sel); } catch { /* not a text field */ } } }
  const sh = app.querySelector('.sheet'); if (sh) sh.scrollTop = sheetTop;
}

// ---------- receipts ----------
let pdfReady; const loadPdf = () => pdfReady ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'jspdf.min.js'; s.onload = ok; s.onerror = () => { pdfReady = null; no(new Error('Could not load the PDF maker. Try again.')); }; document.head.append(s); });
const pdf64 = () => makePdf(S.receipt).output('datauristring').split(',').pop();
const canShare = () => { try { return !!phone || !!navigator.canShare?.({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; } };
function makePdf(s) {
  const x = S.data.settings, W = 90, L = 7, R = W - 7, draw = (d) => {
    let y = 13; const line = (a, b, o = {}) => { d.setFont('helvetica', o.b ? 'bold' : 'normal'); d.setFontSize(o.s || 9.5); d.setTextColor(o.g ? 100 : 25); const rows = d.splitTextToSize(String(a), b ? R - L - 24 : R - L); d.text(rows, L, y); if (b) d.text(String(b), R, y, { align: 'right' }); y += rows.length * (o.s || 9.5) * 0.42 + 0.8; }, mid = (t, o = {}) => { d.setFont('helvetica', o.b ? 'bold' : 'normal'); d.setFontSize(o.s || 9); d.setTextColor(o.g ? 100 : 25); const rows = d.splitTextToSize(String(t), R - L); d.text(rows, W / 2, y, { align: 'center' }); y += rows.length * (o.s || 9) * 0.42 + 1; }, rule = () => { d.setDrawColor(150); d.setLineDashPattern([1, 1], 0); d.line(L, y - 1.5, R, y - 1.5); y += 3; };
    d.setFillColor(123, 20, 50); d.rect(0, 0, W, 4, 'F'); d.setFillColor(217, 169, 43); d.rect(0, 4, W, 1, 'F');
    mid(x.shop_name, { b: 1, s: 15 }); y += 1; if (x.shop_phone) mid(x.shop_phone, { g: 1 }); if (x.till) mid('M-Pesa ' + x.till, { g: 1 }); y += 2;
    line('Receipt ' + s.no, day(s.at, { year: 'numeric' }), { b: 1 }); if (s.ref && s.ref !== s.no) line('Made offline as ' + s.ref, '', { g: 1 }); line(s.name || 'Walk-in customer', time(s.at)); line('Served by ' + s.by, '', { g: 1 }); y += 1; rule();
    s.lines.forEach((l) => { line(l.item, n(l.qty * l.price), { b: 1 }); line(l.detail + ', ' + l.qty + ' x ' + n(l.price), '', { g: 1, s: 8.5 }); y += 1; }); rule();
    line('Items total', n(s.total)); if (s.discount) line('Discount', '-' + n(s.discount)); y += 2; line('Total', kes(s.due), { b: 1, s: 13 }); s.payments.filter((p) => !p.cancelled).forEach((p) => line(p.method + ' ' + day(p.at) + (p.code ? ' ' + p.code : ''), n(p.amount)));
    y += 1; if (s.status === 'cancelled') mid('CANCELLED', { b: 1, s: 13 }); else if (s.status === 'held') { line('Balance to pay', kes(s.due - s.paid), { b: 1, s: 12 }); y += 1; mid('Items are kept at the shop until the balance is paid.', { g: 1 }); } else mid('Fully paid. Thank you.', { g: 1 });
    return y + 4; };
  const { jsPDF } = window.jspdf, H = draw(new jsPDF({ unit: 'mm', format: [W, 400] })), d = new jsPDF({ unit: 'mm', format: [W, Math.max(H, W + 1)] }); draw(d); return d;
}
const receiptText = (s) => { const x = S.data.settings, bal = s.due - s.paid; return [`*${x.shop_name}*`, `Receipt ${s.no}, ${day(s.at, { year: 'numeric' })}`, s.name || null, '', ...s.lines.map((l) => `${l.qty} x ${l.item} (${l.detail}): ${n(l.qty * l.price)}`), '', s.discount ? `Discount: -${n(s.discount)}` : null, `*Total: ${kes(s.due)}*`, `Paid: ${kes(s.paid)}`, s.status === 'cancelled' ? '*This sale was cancelled*' : bal > 0 ? `*Balance: ${kes(bal)}*\nYour items are kept at the shop until the balance is paid.` : 'Fully paid. Thank you.', x.till && bal > 0 ? `M-Pesa: ${x.till}` : null, x.shop_phone ? `Call: ${x.shop_phone}` : null].filter((r) => r !== null).join('\n'); };

// ---------- what buttons do ----------
const cartSet = (v, q, l) => { const f = findV(v), m = f ? free(f.z) : 0, c = S.sale.cart; if (q > m) toast('Only ' + m + ' left.'); q = Math.min(q, m); const i = c.findIndex((x) => x.v === v); if (i < 0) { if (q > 0) c.push({ v, q, l }); } else if (q < 1) c.splice(i, 1); else c[i].q = q; saveSale(); };
const inCartQ = (v) => S.sale.cart.find((c) => c.v === v)?.q || 0;
const saved = (msg) => toast(urgent().length ? 'Saved on this device' : msg);
const openStock = (id) => { S.st = { item: id, add: {}, key: uid(), fix: null }; };
const enter = async (token) => { S.token = token; store.set('token', token); S.pin = ''; await boot(); setTimeout(sync, 0); later(); navigator.storage?.persist?.().catch(() => {}); if (/^#shop-/.test(location.hash)) history.replaceState(null, '', location.pathname); go(admin() && !all().some((i) => i.sizes.some((z) => z.price)) ? 'products' : 'sell'); };
const tryPin = () => run(async () => { const r = await rpc('pos_login', { p_code: S.code, p_staff: S.who, p_pin: S.pin }); S.pin = ''; if (r.error) throw new Error(r.error); await enter(r.token); });
const A = {
  go: (v) => { S.err = ''; go(v); }, set: (v, el) => { const k = el.dataset.k; setP(k, k === 'set.discount_step' ? Number(v) : v); if (k.startsWith('sale.')) saveSale(); if (k === 'per') load(); },
  who: (v) => { S.who = Number(v); S.pin = ''; S.err = ''; }, key: (k) => { S.err = ''; S.pin = k === 'Clear' ? '' : k === 'Delete' ? S.pin.slice(0, -1) : (S.pin + k).slice(0, 4); if (S.pin.length === 4 && !S.start.setup) { if (S.who) tryPin(); else { S.pin = ''; S.err = 'Tap your name first.'; } } },
  setup: () => run(async () => { try { await enter(await rpc('pos_setup', { p_code: S.code, p_name: S.who, p_pin: S.pin })); } finally { S.pin = ''; } }),
  lock: () => { if ((S.offline || navigator.onLine === false) && !S.sureLock) { S.sureLock = true; setTimeout(() => { S.sureLock = false; }, 6000); return toast('You are offline, so you could not log back in until the internet returns. Tap lock again to lock anyway.'); }
    S.sureLock = false; run(async () => { store.set('bye', [...(store.get('bye') || []), S.token]); signOut(); S.who = S.start = null; setTimeout(sync, 0); if (!queue().length) goodbye(); await begin(); }); },
  retry: () => run(begin), syncNow: () => { sync(); }, resend: (v) => { saveQueue(queue().map((o) => (o.key === v ? { ...o, bad: undefined, token: o.who === S.data.me.name || /login has ended/.test(o.bad) ? S.token : o.token } : o))); rebuild(); sync(); }, dropOp: (v) => { if (S.sureOp !== v) { S.sureOp = v; return; } S.sureOp = null; saveQueue(queue().filter((o) => o.key !== v)); rebuild(); },
  group: (v) => { S.g = Number(v); S.l = null; S.q = ''; S.ed = null; }, groupStock: (v) => { S.g = Number(v); S.l = null; openStock(null); if (route().id) go('stock'); }, level: (v) => { S.l = Number(v); S.ed = null; if (route().v === 'stock' && route().id) go('stock'); },
  open: (v) => { S.big = false; [S.pick, S.pickL] = v.split(/(?<=\d)-/).map(Number); S.size = null; S.pickLogo = false; S.qty = 1; const it = itemAt(S.pick, S.pickL); if (it.sizes.length === 1 && free(it.sizes[0]) > inCartQ(it.sizes[0].id) && it.sizes[0].price) S.size = it.sizes[0].id; }, close: () => { S.pick = null; },
  closeBg: (v, el, e) => { if (e.target === el) S.pick = S.gr = S.person = null; },
  logo: (v) => { S.pickLogo = v === '1'; const o = S.size && findV(S.size, S.pickL), t = o && o.it.sizes.find((z) => z.label === o.z.label && !!z.logo === S.pickLogo); S.size = t && t.price && free(t) - inCartQ(t.id) >= 1 ? t.id : null; S.qty = 1; },
  size: (v) => { S.size = Number(v); S.qty = 1; }, qless: () => { S.qty = Math.max(1, S.qty - 1); }, qmore: () => { const f = S.size && findV(S.size); S.qty = f ? Math.min(S.qty + 1, Math.max(1, free(f.z) - inCartQ(S.size))) : S.qty; },
  add: () => { cartSet(S.size, inCartQ(S.size) + S.qty, S.pickL); S.pick = null; toast('Added to the sale'); }, less: (v) => cartSet(Number(v), inCartQ(Number(v)) - 1), more: (v) => cartSet(Number(v), inCartQ(Number(v)) + 1), clear: () => { S.sale = newSale(); saveSale(); },
  disc: (v) => { S.sale.disc = v === '0' ? '' : v; saveSale(); },
  sell: () => run(async () => { const s = S.sale, c = sums(); if (c.why) return;
    const tmp = { id: tmpId(), customer: tmpId() }, r = await change('pos_sell', { p_lines: c.lines.map((x) => ({ v: x.v, q: x.q, p: x.f.z.price, l: x.f.it.l.id })), p_discount: c.d, p_installment: c.inst, p_paid: c.inst ? c.paid : null, p_method: c.inst ? s.how : s.pay, p_code: c.needCode ? s.code : null, p_name: s.name, p_phone: s.phone }, tmp, s.key)
      .catch(async (e) => { if (S.token) await boot().catch(() => {}); throw e; });
    S.receipt = r.res || salesIn(S, tmp.id)[0]; S.sale = newSale(); saveSale(); S.cancel = null; go('receipt-' + S.receipt.id); }),
  wa: () => { const s = S.receipt, u = 'https://wa.me/' + (s.phone || '') + '?text=' + encodeURIComponent(receiptText(s)); if (phone) phone.open(u); else window.open(u, '_blank', 'noopener'); },
  pdf: () => run(async () => { await loadPdf(); if (phone) return phone.savePdf('Receipt ' + S.receipt.no + '.pdf', pdf64()); makePdf(S.receipt).save('Receipt ' + S.receipt.no + '.pdf'); }),
  sharePdf: async () => { try { await loadPdf(); if (phone) return phone.sharePdf('Receipt ' + S.receipt.no + '.pdf', pdf64()); const f = new File([makePdf(S.receipt).output('blob')], 'Receipt ' + S.receipt.no + '.pdf', { type: 'application/pdf' }); await navigator.share({ files: [f], title: 'Receipt ' + S.receipt.no }); } catch (e) { if (e.name !== 'AbortError') toast('Could not open sharing. Use Save as PDF.'); } },
  askCancel: () => { S.cancel = ''; }, keepSale: () => { S.cancel = null; }, cancelSale: () => run(async () => { const id = S.receipt.id, r = await change('pos_cancel', { p_sale: id, p_reason: S.cancel }); S.receipt = r.res || salesIn(S, id)[0]; S.cancel = null; saved('Sale cancelled'); }),
  cust: (v) => { S.payF = { amt: '', how: 'M-Pesa', code: '', key: uid() }; go('customers-' + v); },
  openPay: (v) => { S.payF = { sale: Number(v), amt: '', how: 'M-Pesa', code: '', key: uid() }; },
  payBal: () => run(async () => { const f = S.payF, q = await change('pos_pay', { p_sale: f.sale, p_amount: num(f.amt), p_method: f.how, p_code: f.how === 'M-Pesa' ? f.code : null }, {}, f.key), r = q.res || salesIn(S, f.sale)[0]; S.payF = { amt: '', how: 'M-Pesa', code: '', key: uid() }; S.receipt = r; S.cancel = null; if (r.status === 'given') go('receipt-' + r.id); else toast('Payment saved. Balance ' + kes(r.due - r.paid)); }),
  stock: (v) => { openStock(Number(v)); go('stock-' + v); },
  addStock: () => run(async () => { const it = itemAt(route().id); await change('pos_add_stock', { p_lines: it.sizes.filter((z) => num(S.st.add[z.id])).map((z) => ({ v: z.id, q: num(S.st.add[z.id]) })) }, {}, S.st.key); openStock(it.id); saved('Stock updated'); }),
  fix: () => { S.st.fix = { v: null, n: '', why: '' }; }, fixV: (v) => { S.st.fix.v = Number(v); }, fixSave: () => run(async () => { const f = S.st.fix, z = findV(f.v).z; if (num(f.n) < z.held) throw new Error(z.held + ' pieces are held for installment customers, so the count cannot be lower.'); await change('pos_correct_stock', { p_variant: f.v, p_count: num(f.n), p_was: z.stock, p_reason: f.why }); S.st.fix = null; saved('Count corrected'); }),
  editItem: (v) => { const it = itemAt(Number(v)); S.ed = { levels: places(it.id).map((x) => x.l.id), join: {}, id: it.id, name: it.name, kind: it.kind, photo: it.photo || null, logo: it.sizes.some((z) => z.logo), sizes: sizeRows(it.raw.sizes) }; scrollTo(0, 0); }, newItem: () => { S.ed = { levels: [curL().id], join: {}, id: null, name: '', kind: 'other', logo: false, sizes: [{ label: 'One size', price: '', kinds: { 0: { id: null } } }] }; scrollTo(0, 0); }, closeItem: () => { S.ed = null; },
  noPhoto: () => { S.ed.shot = S.ed.photo = null; }, big: () => { S.big = !S.big; },
  share: (v) => { const e = S.ed, lv = Number(v), i = e.levels.indexOf(lv); if (i >= 0) { e.levels.splice(i, 1); delete e.join[lv]; return; }
    e.levels.push(lv); const items = spots().find((x) => x.l.id === lv).l.items.filter((y) => y.id !== e.id); if (items.length && !items.some((y) => joined(e).includes(y.id))) setJoin(e, lv, items.find((y) => y.name.trim().toLowerCase() === e.name.trim().toLowerCase())?.id || 0); },
  joinAdd: (v) => setAdd(S.ed, Number(v), true), joinSame: (v) => setAdd(S.ed, Number(v), false),
  useLogo: (v) => { const e = S.ed, g = curG().id; if (e.logo === (v === '1')) return; e.logo = v === '1'; e.sizes.forEach((z) => { if (e.logo) z.kinds[g] ||= { id: z.was?.[g] || null }; else { (z.was ||= {})[g] = z.kinds[g]?.id; delete z.kinds[g]; if (!Object.keys(z.kinds).length) z.kinds[0] = { id: z.was[0] || null }; } }); },
  kind: (v) => { const [i, k] = v.split(/(?<=\d)_/), z = S.ed.sizes[i], g = k === '1' ? curG().id : 0; z.was ||= {}; if (z.kinds[g]) { if (Object.keys(z.kinds).length < 2) return toast('Keep at least one: with or without logo.'); z.was[g] = z.kinds[g].id; delete z.kinds[g]; } else z.kinds[g] = { id: z.was[g] || null }; },
  addSize: () => { const z = S.ed.sizes.at(-1); S.ed.sizes.push({ kinds: S.ed.logo ? { 0: { id: null }, [curG().id]: { id: null } } : { 0: { id: null } }, label: z && /^\d+$/.test(z.label) ? String(Number(z.label) + 2) : '', price: z?.price || '' }); }, delSize: (v) => { S.ed.sizes.splice(Number(v), 1); }, samePrice: () => { const p = S.ed.sizes.find((z) => num(z.price))?.price; if (!p) return toast('Type the first price, then tap this.'); S.ed.sizes.forEach((z) => { z.price = p; }); },
  saveItem: () => saveItem(true), dropItem: () => { if (!S.ed.sure) { S.ed.sure = true; return; } saveItem(false); },
  newGroup: () => { S.gr = { id: null, name: '', short: '', c1: '#22386f', c2: '#d9a92b', levels: [], nl: '', split: 'no' }; }, editGroup: () => { const g = curG(); S.gr = { id: g.id, name: g.name, short: g.short, c1: g.c1, c2: g.c2, levels: g.levels.map((l) => ({ id: l.id, name: l.name })), nl: '', split: 'no' }; }, closeGroup: () => { S.gr = null; },
  saveGroup: () => saveGroup(true), dropGroup: () => { if (!S.gr.sure) { S.gr.sure = true; return; } saveGroup(false); },
  saveLevel: (v) => run(async () => { const d = S.gr, x = v === 'new' ? { id: null, name: d.nl } : d.levels[v]; if (!x.name.trim()) throw new Error('Type a name.'); await saveLevel(x.id, d.id, x.name, true); saved('Saved'); A.editGroup(); }),
  dropLevel: (v) => run(async () => { const x = S.gr.levels[v]; if (curG().levels.find((l) => l.id === x.id)?.items.length) throw new Error('Remove its items first.'); await saveLevel(x.id, S.gr.id, x.name, false); S.l = null; saved('Removed'); A.editGroup(); }),
  saveSet: () => run(async () => { const s = S.set, pct = parseFloat(s.discount_pct) || 0; if (!s.shop_name.trim()) throw new Error('Type the shop name.'); if (pct > 50) throw new Error('The discount must be between 0 and 50 percent.'); await change('pos_save_settings', { p: { ...s, discount_pct: pct, low_stock: num(s.low_stock), logo_price: num(s.logo_price) } }); S.set = null; saved('Settings saved'); }),
  person: (v) => { const u = S.data.staff.find((x) => x.id === Number(v)); S.person = u ? { id: u.id, old: u.name, name: u.name, role: u.role, active: u.active, pin: '' } : { id: null, name: '', role: 'cashier', active: true, pin: '' }; }, closePerson: () => { S.person = null; }, savePerson: () => savePerson(S.person.active), flipPerson: () => savePerson(!S.person.active),
  copyLink: () => navigator.clipboard.writeText(location.origin + location.pathname + '#shop-' + S.data.settings.shop_code).then(() => toast('Link copied'), () => toast('Could not copy. Press and hold the link instead.')),
  newCode: () => { if (!S.sureCode) { S.sureCode = true; return; } S.sureCode = false; run(async () => { if (waiting().length) throw new Error('Wait until your saved changes are sent, then try again.'); S.code = await call('pos_new_code'); store.set('code', S.code); await boot(); toast('The old link no longer works'); }); }
};
const saveLevel = async (id, group, name, on) => (await change('pos_save_level', { p_id: id, p_group: group, p_name: name, p_active: on }, { id: id || tmpId() })).id;
const heldIn = (items) => items.some((it) => it.sizes.some((z) => z.held > 0));
const saveItem = (on) => run(async () => {
  if (!on && places(S.ed.id).length > 1) { // other schools keep it
    const e = S.ed, here = curL().id; await change('pos_share_item', { p_item: e.id, p_levels: places(e.id).map((x) => x.l.id).filter((x) => x !== here), p_join: [] }, { name: e.name.trim() }); S.ed = null; return saved('Removed'); }
  const e = S.ed, rows = flatSizes(e.sizes), old = itemAt(e.id)?.raw, gone = (old?.sizes || []).filter((z) => !on || !rows.some((y) => y.id === z.id)), names = e.sizes.map((z) => z.label.trim().toLowerCase());
  if (on && new Set(names).size < names.length) throw new Error('Two sizes have the same name.');
  if (heldIn([{ sizes: gone }])) throw new Error('A size you removed is held for an installment customer.');
  const it = await change('pos_save_item', { p_id: e.id, p_level: curL().id, p_name: e.name, p_kind: e.kind, p_sizes: rows, p_active: on }, { id: e.id || tmpId(), sizes: rows.map((z) => z.id || tmpId()) }); S.ed = null;
  if (on) { const now = places(it.id).map((x) => x.l.id), want = e.levels.map(real), ids = joined(e);
    if (ids.length || now.length !== want.length || now.some((x) => !want.includes(x))) await change('pos_share_item', { p_item: it.id, p_levels: want, p_join: ids.map((id) => ({ item: id, add: Object.values(e.join).find((j) => j.item === id).add })) }, { name: e.name.trim() }); }
  if (on && (e.shot || (old?.photo && !e.photo))) { if (e.shot) await keepPhoto(e.shot); await change('pos_save_photo', { p_item: it.id, p_photo: e.shot ? e.shot.id : null }, { name: e.name.trim() }); }
  saved(on ? 'Saved' : 'Removed'); });
const curCount = (d) => S.data.groups.find((g) => g.id === d.id)?.levels.reduce((a, l) => a + l.items.length, 0) || 0;
const saveGroup = (on) => run(async () => {
  const d = S.gr, g0 = S.data.groups.find((g) => g.id === d.id); if (!on && heldIn(g0.levels.flatMap((l) => l.items).filter((it) => places(it.id).every((x) => x.g.id === d.id) || heldIn([{ sizes: it.sizes.filter((z) => z.logo === d.id) }])))) throw new Error('Some of its pieces are held for installment customers.');
  const id = (await change('pos_save_group', { p_id: d.id, p_name: d.name, p_short: d.short, p_c1: d.c1, p_c2: d.c2, p_active: on }, { id: d.id || tmpId(), level: d.id ? null : tmpId() })).id;
  if (S.gr) S.gr.id = id;   // if a later step fails, trying again must not add a second school
  if (on && d.split === 'yes') { const have = S.data.groups.find((g) => g.id === real(id)).levels; if (have.length === 1) { await saveLevel(have[0].id, id, 'Primary', true); await saveLevel(null, id, 'Junior', true); } }
  S.gr = null; S.g = on ? real(id) : null; S.l = null; rebuild(); saved(on ? 'Saved' : 'Removed');
});
const savePerson = (on) => run(async () => { const p = S.person; if (S.offline) await boot().catch(() => { throw new Error('Changing people and PINs needs the internet, so that PINs are never kept on a device.'); }); await call('pos_save_staff', { p_id: p.id, p_name: p.name, p_role: p.role, p_pin: p.pin || null, p_active: on }); S.person = null; await boot(); toast('Saved'); });

// ---------- starting up ----------
async function begin() { if (!S.code || !DUKA.URL) return; S.start = await rpc('pos_start', { p_code: S.code }); store.set('code', S.code); if (S.start.setup) S.who = ''; else if (!S.start.staff.some((u) => u.id === S.who)) S.who = S.start.staff.length === 1 ? S.start.staff[0].id : null; }
app.addEventListener('click', (e) => { const el = e.target.closest('[data-a]'); if (!el || el.disabled || S.busy && el.dataset.a !== 'go') return; const f = A[el.dataset.a]; if (!f) return; if (el.dataset.a !== 'newCode') S.sureCode = false; toastEl.textContent = ''; f(el.dataset.v, el, e); render(); });
app.addEventListener('input', (e) => { const k = e.target.dataset.i; if (!k) return; setP(k, e.target.value); const jn = /^ed\.join\.(-?\d+)\.pick$/.exec(k); if (jn) setJoin(S.ed, Number(jn[1]), Number(e.target.value)); if (k.startsWith('sale.')) saveSale(); if (e.target.type !== 'color') render(); });
app.addEventListener('change', (e) => { if (e.target.type === 'color') render(); });
app.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.dataset.f === 'code') { S.code = String(S.codeIn || '').trim().toUpperCase().replace(/^.*#SHOP-/, ''); run(begin); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && (S.pick || S.gr || S.person)) { S.pick = S.gr = S.person = null; render(); } if (!S.data && S.start && !S.busy && !/INPUT|SELECT/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey) { if (/^\d$/.test(e.key)) { A.key(e.key); render(); } else if (e.key === 'Backspace') { A.key('Delete'); render(); } } });
const shopLink = () => { const m = /^#shop-([0-9A-Za-z]+)/.exec(location.hash); if (!m) return false; const c = m[1].toUpperCase(); history.replaceState(null, '', location.pathname); if (c === S.code && S.token) return false; signOut(); S.start = null; S.code = S.codeIn = c; store.set('code', c); return true; };
addEventListener('hashchange', () => { if (S.fresh && !S.busy) return location.reload(); if (shopLink()) return void run(begin); const { v, id } = route(); S.pick = null; S.cancel = null; if (v === 'products') S.ed = null; if (v === 'stock' && id !== S.st.item) openStock(id); scrollTo(0, 0); render(); load(); });
const goodbye = () => (store.get('bye') || []).forEach((t) => post('pos_logout', { p_token: t }).then(() => store.set('bye', (store.get('bye') || []).filter((x) => x !== t)), () => {}));
let last = 0, lastAll = 0; const refresh = async (e) => {
  if (S.busy || document.hidden || (!e && Date.now() - last < (urgent().length || S.offline ? 8000 : 28000))) return; last = Date.now();
  if (waiting().length) sync(); if (urgent().length) return; if (!S.token) { if (!S.start && S.code && S.offline) run(begin); return; } if (!S.data) return;
  const full = Date.now() - lastAll > 300000; if (full) lastAll = Date.now(); const v = route().v;
  try { await pull(full ? everything() : ['data', ...(v === 'customers' || v === 'recent' ? [v] : [])]); } catch { /* the bar shows it */ } if (!S.busy) render(); };
setInterval(refresh, 5000); document.addEventListener('visibilitychange', () => refresh(1)); addEventListener('online', () => refresh(1)); addEventListener('offline', () => { S.offline = true; render(); });
addEventListener('storage', (e) => { if (e.key === 'duka.queue') { rebuild(); render(); } });
(async () => {
  shopLink(); if (!S.token) { setTimeout(sync, 0); return run(begin); }
  base = await loadBase(); if (base) { rebuild(); render(); load(); setTimeout(sync, 0); lastAll = Date.now(); later(); return; }
  render(); for (;;) { try { await boot(); S.err = ''; render(); load(); setTimeout(sync, 0); return later(); } catch { if (!S.token) return run(begin); render(); await new Promise((ok) => setTimeout(ok, 5000)); } }
})();
// A new version of the app installs in the background and is used from the next page change.
if ('serviceWorker' in navigator && isSecureContext) { const had = navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').then((g) => { const look4 = () => { if (!S.offline && !document.hidden) g.update().catch(() => {}); }; setInterval(look4, 1800000); document.addEventListener('visibilitychange', look4); }).catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; S.fresh = true; if (idle()) location.reload(); });
// Nothing typed or chosen that a reload would lose (a started sale is kept on the device).
const idle = () => !S.busy && !S.pin && !S.pick && !S.ed && !S.gr && !S.person && !S.set && !S.cancel && !document.activeElement?.matches('input,select') && ['sell', 'recent', 'products', 'reports', 'log'].includes(route().v); }
