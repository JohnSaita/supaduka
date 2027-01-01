'use strict';
/* Product photos. The shop data carries only a photo's id. The small picture of every item is fetched once, after the
   shop is on the screen, and kept on this device. The large one is fetched the first time it is opened. */
const small = new Map(), large = new Map(), mine = new Set(), gone = new Set(), asked = new Set();
const kvGet = (k) => idb('readonly', (s) => s.get(k)), kvPut = (k, v) => idb('readwrite', (s) => s.put(v, k));
const toUrl = (d) => { const b = atob(d.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return URL.createObjectURL(new Blob([a], { type: 'image/jpeg' })); };
const photoIds = () => { const r = []; if (S.data) eachItem(S.data, (it) => { if (it.photo) r.push(it.photo); }); return r; };

let fetching = false, tidied = false;
async function loadPhotos() {
  if (fetching || !S.data) return; fetching = true;
  try {
    let want = photoIds().filter((id) => !small.has(id) && !gone.has(id));
    for (const id of want) { const d = await kvGet('th:' + id).catch(() => null); if (d) small.set(id, toUrl(d)); }
    if (want.some((id) => small.has(id))) render();
    want = want.filter((id) => !small.has(id) && !queue().some((o) => o.args.p_photo === id));
    while (want.length && !S.offline && S.token) {
      const ids = want.splice(0, 20), got = await post('pos_photos', { p_token: S.token, p_ids: ids, p_full: false }, 60000, true);
      for (const id of ids) if (got[id]) { small.set(id, toUrl(got[id])); kvPut('th:' + id, got[id]).catch(() => {}); } else gone.add(id);
      render();
    }
    if (!tidied && !S.offline) { // forget photos that were replaced
      tidied = true; const keep = new Set([...photoIds(), ...mine, ...queue().map((o) => o.args.p_photo)]), keys = await idb('readonly', (s) => s.getAllKeys());
      const old = keys.filter((k) => /^(th|ph):/.test(k) && !keep.has(k.slice(3))); if (old.length) await idb('readwrite', (s) => { old.forEach((k) => s.delete(k)); });
    }
  } catch { /* drawings show meanwhile; tried again at the next refresh */ } finally { fetching = false; }
}
// The large photo if it is here, otherwise the small one while the large one is fetched.
function largeOf(id) {
  if (large.has(id)) return large.get(id);
  if (!asked.has(id)) { asked.add(id); (async () => {
    let d = await kvGet('ph:' + id).catch(() => null);
    if (!d) { d = (await post('pos_photos', { p_token: S.token, p_ids: [id], p_full: true }, 60000, true))[id]; if (d) kvPut('ph:' + id, d).catch(() => {}); }
    if (d) { large.set(id, toUrl(d)); render(); }
  })().catch(() => asked.delete(id)); }
  return small.get(id);
}
// Photo of an item, or its drawing when it has none.
const look = (it, g, size) => small.has(it.photo) ? h`<img class="ph" src="${small.get(it.photo)}" alt="" width="${size}" height="${size}" decoding="async">` : pic(it.kind, g, size);

// Shrinks a picture to at most 600 pixels (about 40 to 80 KB) plus a small square one for the selling screen.
async function shrink(file) {
  const u = URL.createObjectURL(file), im = new Image(); im.src = u;
  try { await im.decode(); } catch { URL.revokeObjectURL(u); throw new Error('This picture type cannot be read here. Take a photo instead, or choose a JPG.'); }
  const draw = (w, hh, sx, sy, sw, sh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(im, sx, sy, sw, sh, 0, 0, w, hh); return c; };
  const jpg = (c, max) => { let d; for (const q of [0.82, 0.72, 0.6, 0.45]) { d = c.toDataURL('image/jpeg', q); if (d.length <= max) break; } return d; };
  const W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1, 600 / Math.max(W, H)), m = Math.min(W, H);
  try { return { id: uid(), full: jpg(draw(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), 0, 0, W, H), 110000), thumb: jpg(draw(240, 240, (W - m) / 2, (H - m) / 2, m, m), 24000) }; } finally { URL.revokeObjectURL(u); }
}
async function keepPhoto(p) { // on the device first, so that it can be sent later
  mine.add(p.id); try { await kvPut('th:' + p.id, p.thumb); await kvPut('ph:' + p.id, p.full); } catch { throw new Error('The item is saved, but this device has no space for the photo.'); }
  small.set(p.id, toUrl(p.thumb)); large.set(p.id, toUrl(p.full));
}
// Old versions of the Android app cannot open the camera or the gallery.
const canPhoto = () => !phone || typeof phone.pictures === 'function';
function photoBox(e) {
  const src = e.shot ? e.shot.full : e.photo ? largeOf(e.photo) : null, touch = !!phone || /Android|iPhone|iPad/.test(navigator.userAgent);
  const pick = (t, cam) => h`<label class="btn alt s file">${t}<input type="file" accept="image/*" ${cam ? h`capture="environment"` : ''} data-photo="1"></label>`;
  return h`<div class="tight"><b>Photo</b>${src ? h`<img class="photo" src="${src}" alt="Photo of ${e.name || 'the item'}">` : ''}${canPhoto() ? h`<div class="wrap">${touch ? pick('Take a photo', 1) : ''}${pick(touch ? 'From the gallery' : 'Choose a photo')}${src ? h`<button class="btn alt s" data-a="noPhoto">Remove photo</button>` : ''}</div>` : h`<p class="note">To add photos on this phone, install the new version of the Supa Duka app.</p>`}</div>`;
}
addEventListener('change', async (e) => {
  const f = e.target.dataset?.photo && e.target.files[0], ed = S.ed; if (!f || !ed) return;
  try { ed.shot = await shrink(f); } catch (x) { toast(x.message); } e.target.value = ''; render();
});
