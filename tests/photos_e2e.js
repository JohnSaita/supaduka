// Product photos. Run by run_screens.sh <folder> photos_e2e
const { chromium } = require('playwright'), { execFileSync } = require('child_process');
const [code, out] = process.argv.slice(2), U = `http://127.0.0.1:${process.env.WEB || 8123}/`, J = out + '/big.jpg';
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-qAtc', q]).toString().trim();
// a 12 megapixel picture with detail, like one from a phone
execFileSync('python3', ['-c', `from PIL import Image,ImageDraw
import random
i=Image.effect_noise((3000,4000),40).convert('RGB');d=ImageDraw.Draw(i);d.rectangle((600,900,2400,3300),fill=(20,50,120));d.polygon([(1200,900),(1800,900),(1500,1500)],fill=(230,190,40))
i.save('${J}',quality=92)`]);
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' :: ' + x)); if (!c) bad++; }, pages = [], errs = [];
(async () => {
  const b = await chromium.launch(), mk = async (o) => { const p = await (await b.newContext(o)).newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(7000); pages.push(p); return p; };
  const B = (p, t, exact = false) => p.getByRole('button', { name: t, exact }), pin = async (p, s) => { for (const c of s) await p.locator('.pad button', { hasText: new RegExp('^' + c + '$') }).click(); }, wait = (p, t) => p.getByText(t).filter({ visible: true }).first().waitFor();
  const nav = async (p, v) => { await p.evaluate((x) => { location.hash = x; }, v); await p.waitForTimeout(150); }, until = async (q, v) => { for (let i = 0; i < 60; i++) { if (sql(q) === v) return true; await new Promise((r) => setTimeout(r, 150)); } return false; }, shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
  const loaded = (p, sel) => p.waitForFunction((s) => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, sel);
  sql('update pos.variants set price = 1000, stock = 9');
  const d = await mk({ viewport: { width: 1366, height: 800 } }), m = await mk({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await d.goto(U + '#shop-' + code); await d.getByLabel('Your name').fill('Owner'); await pin(d, '2580'); await B(d, 'Start using the shop').click(); await wait(d, 'Senior School');
  await d.evaluate(async () => { await fetch('/rest/v1/rpc/pos_save_staff', { method: 'POST', body: JSON.stringify({ p_token: JSON.parse(localStorage['duka.token']), p_id: null, p_name: 'Akinyi', p_role: 'cashier', p_pin: '7391', p_active: true }) }); });
  await nav(d, 'products'); await d.locator('.pick', { hasText: 'Sweater' }).first().click(); await d.locator('.file input').first().setInputFiles(J); await loaded(d, 'img.photo'); await shot(d, 'p-edit'); await B(d, 'Save', true).click();
  ok('photo reaches the database', await until('select count(*) from pos.photos', '1')); const [a, f] = sql("select length(thumb)||','||length(photo) from pos.photos").split(',').map(Number); console.log('     small', a, 'large', f); ok('photo is shrunk', a < 24001 && f < 110001);
  ok('600 pixels', await d.evaluate(async () => { const i = new Image(); i.src = await kvGet('ph:' + photoIds()[0]); await i.decode(); return i.width + 'x' + i.height; }) === '450x600');
  // the cashier's phone
  let asks = 0; m.on('request', (r) => { if (/pos_photos/.test(r.url())) asks++; });
  await m.goto(U + '#shop-' + code); await B(m, 'Akinyi').click(); await pin(m, '7391'); await wait(m, 'Senior School'); await loaded(m, '.tile img.ph'); await shot(m, 'p-sell'); ok('photo on the selling screen', true); await m.waitForTimeout(1500);
  const n0 = asks; await m.context().setOffline(true); await m.reload(); await loaded(m, '.tile img.ph'); ok('photo shows offline', true); await m.context().setOffline(false); await m.waitForTimeout(1500); await m.reload(); await loaded(m, '.tile img.ph'); await m.waitForTimeout(800); ok('each photo is fetched once', asks === n0 && n0 === 1, asks + ' ' + n0);
  await m.locator('.tile', { hasText: 'Sweater' }).first().click(); await B(m, 'Larger photo').click(); await m.waitForFunction(() => document.querySelector('.sheet img.photo')?.naturalWidth === 450); await shot(m, 'p-large'); ok('large photo opens', true); await B(m, 'Close').click();
  // added offline, on an item made offline
  await d.context().setOffline(true); await nav(d, 'products'); await B(d, 'Add an item').click(); await d.getByLabel('Item name').fill('Scarf'); await d.locator('#zp0').fill('300'); await d.locator('.file input').first().setInputFiles(J); await loaded(d, 'img.photo'); await B(d, 'Save', true).click(); await wait(d, '2 to send'); await d.reload(); await wait(d, 'Scarf'); await loaded(d, '.pick img.ph');
  await d.context().setOffline(false); ok('offline photo is sent later, to the right item', await until("select count(*) from pos.photos p join pos.items i on i.id=p.item_id where i.name='Scarf'", '1'), sql('select what from pos.log')); ok('queue keeps no picture data', await d.evaluate(() => (localStorage['duka.queue'] || '').length) < 2000);
  // a photo stuck on a slow line does not hold up a sale
  await d.waitForTimeout(1000); await d.route('**/pos_sync', (r) => (r.request().postData().includes('pos_save_photo') ? undefined : r.continue()));
  await nav(d, 'products'); await d.locator('.pick', { hasText: 'Shirt' }).first().click(); await d.locator('.file input').first().setInputFiles(J); await loaded(d, 'img.photo'); await B(d, 'Save', true).click(); await wait(d, '1 to send');
  await nav(d, 'sell'); await d.locator('.tile', { hasText: 'Sweater' }).first().click(); await d.locator('.sizes button', { hasText: '32' }).first().click(); await B(d, 'Add to sale').click(); await nav(d, 'pay'); const t0 = Date.now(); await B(d, 'Complete sale').click(); await wait(d, 'Receipt SD-0001'); ok('sale is not slowed by a waiting photo', Date.now() - t0 < 1500, Date.now() - t0); await d.unroute('**/pos_sync');
  // replaced and removed
  await d.reload(); ok('stuck photo is sent after reopening', await until("select count(*) from pos.photos p join pos.items i on i.id=p.item_id where i.name='Shirt'", '1')); await d.waitForTimeout(800);
  await nav(d, 'products'); await d.locator('.pick', { hasText: 'Sweater' }).first().click(); await B(d, 'Remove photo').click(); await B(d, 'Save', true).click(); ok('photo removed', await until("select count(*) from pos.photos", '2')); await d.locator('.pick', { hasText: 'Sweater' }).first().locator('svg').waitFor();
  // 120 photos: how long the selling screen takes
  sql("insert into pos.photos(id,item_id,thumb,photo) select gen_random_uuid(), i.id, (select thumb from pos.photos limit 1), 'data:image/jpeg;base64,AAAA' from pos.items i where not exists (select 1 from pos.photos p where p.item_id=i.id)");
  await m.reload(); await m.waitForTimeout(2500); const ms = await m.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) render(); return (performance.now() - t) / 20; }); console.log('     one screen update with photos:', ms.toFixed(1), 'ms'); ok('selling screen stays quick', ms < 16, ms); await shot(m, 'p-all');
  const t1 = Date.now(); await m.reload(); await m.locator('.tile').first().waitFor(); console.log('     opens in', Date.now() - t1, 'ms');
  ok('no page errors', !errs.length, errs.join('; ')); await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL PHOTO CHECKS PASSED'); process.exit(bad ? 1 : 0);
})().catch(async (e) => { for (const [i, p] of pages.entries()) await p.screenshot({ path: `${out}/stop-${i}.png` }).catch(() => {}); console.log('STOPPED', e.message.slice(0, 600), errs.join('; ')); process.exit(1); });
