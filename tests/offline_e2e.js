// Working with no internet: two devices, one shop. Run by run_screens.sh <folder> offline_e2e
const { chromium } = require('playwright'), { execFileSync } = require('child_process');
const [code, out] = process.argv.slice(2), U = `http://127.0.0.1:${process.env.WEB || 8123}/`;
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-qAtc', q]).toString().trim();
let bad = 0; const pages = []; const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' :: ' + x)); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), errs = []; process.on('exit', () => errs.length && console.log('page errors:', errs.join('; ')));
  const mk = async (o) => { const c = await b.newContext(o), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (e) => { if (e.type() === 'error' && !/Failed to load|ERR_/.test(e.text())) errs.push(e.text()); }); p.setDefaultTimeout(7000); pages.push(p); return p; };
  const B = (p, t, exact = false) => p.getByRole('button', { name: t, exact }), pin = async (p, s) => { for (const c of s) await p.locator('.pad button', { hasText: new RegExp('^' + c + '$') }).click(); };
  const wait = (p, t) => p.getByText(t).filter({ visible: true }).first().waitFor(), shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` }), off = (p, v) => p.context().setOffline(v);
  const nav = async (p, v) => { await p.evaluate((x) => { location.hash = x; }, v); await p.waitForTimeout(150); };
  const until = async (q, v) => { for (let i = 0; i < 80; i++) { if (sql(q) === v) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
  const add = async (p, item, size, q = 1) => { await nav(p, 'sell'); await p.locator('.tile', { hasText: item }).first().click(); await p.locator('.sizes button', { hasText: size }).first().click(); for (let i = 1; i < q; i++) await p.locator('.sheet').getByRole('button', { name: 'One more' }).click(); await B(p, 'Add to sale').click(); };
  const d = await mk({ viewport: { width: 1366, height: 800 } }), m = await mk({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  sql("update pos.variants set price = 1000, stock = 5");
  await d.goto(U + '#shop-' + code); await d.getByLabel('Your name').fill('Owner'); await pin(d, '2580'); await B(d, 'Start using the shop').click(); await wait(d, 'Senior School');
  await d.evaluate(async (t) => { await fetch('/rest/v1/rpc/pos_save_staff', { method: 'POST', body: JSON.stringify({ p_token: JSON.parse(localStorage['duka.token']), p_id: null, p_name: 'Akinyi', p_role: 'cashier', p_pin: '7391', p_active: true }) }); });
  await m.goto(U + '#shop-' + code); await B(m, 'Akinyi').click(); await pin(m, '7391'); await wait(m, 'Senior School');
  await d.waitForTimeout(1500);

  // no internet at all: the app still opens, with the shop on it
  await off(m, true); await m.reload(); await wait(m, 'Senior School'); ok('app opens with no internet', true); await wait(m, 'Offline. Keep working');
  await add(m, 'Sweater', '32', 3); await nav(m, 'pay'); await m.locator('#disc').fill('50'); await m.getByLabel('Name').fill('Mary W'); await m.getByLabel('Phone for WhatsApp').fill('0712345678'); await B(m, 'Complete sale').click(); await wait(m, 'Saved on this device'); await wait(m, /Receipt T-/); await shot(m, 'o-receipt');
  await m.reload(); await wait(m, /Receipt T-/); ok('unsent sale survives closing the app', true);
  const [dl] = await Promise.all([m.waitForEvent('download'), B(m, 'Save as PDF').click()]); ok('PDF works offline', /T-/.test(dl.suggestedFilename()));
  await nav(m, 'sell'); await m.locator('.tile', { hasText: 'Sweater' }).first().click(); ok('stock goes down on the device', /2 left/.test(await m.locator('.sizes button', { hasText: '32' }).innerText())); await B(m, 'Close').click();
  // installment taken and finished offline
  await add(m, 'Shirt', '32', 2); await nav(m, 'pay'); await m.locator('.chip', { hasText: 'Installment' }).click(); await m.getByLabel('Name').fill('Peter K'); await m.getByLabel('Phone for WhatsApp').fill('0798765432'); await m.getByLabel('Paying now').fill('500'); await m.getByLabel('M-Pesa code').fill('AAA1BBB2CC'); await B(m, 'Complete sale').click(); await wait(m, 'Keep these items');
  await B(m, "Open the customer's account").click(); await wait(m, 'Items held'); await B(m, 'Record a payment').click(); await m.getByLabel('Amount').fill('700'); await m.getByLabel('M-Pesa code').fill('AAA1BBB2CC'); ok('used M-Pesa code noticed offline', await B(m, 'already used').isDisabled()); await m.getByLabel('M-Pesa code').fill('AAA1BBB2CD'); await B(m, 'Save payment').click(); await wait(m, 'KES 800 owed');
  await nav(m, 'stock'); await B(m, 'Add stock').nth(1).click(); await m.locator('.adds input').first().fill('6'); await B(m, 'Add 6 pieces').click(); await wait(m, 'Saved on this device');
  await nav(m, 'sync'); await shot(m, 'o-queue'); ok('four changes wait', (await m.locator('#app').innerText()).includes('4 to send')); ok('nothing in the database yet', sql('select count(*) from pos.sales') === '0');
  // meanwhile the computer sells online and takes the pieces the phone already sold
  await add(d, 'Sweater', '32', 4); await nav(d, 'pay'); await B(d, 'Complete sale').click(); await wait(d, 'SD-0001');
  await off(m, false); ok('everything is sent when the internet is back', await until('select count(*) from pos.sales', '3')); await wait(m, 'Nothing is waiting');
  ok('oversold size shows below zero', sql("select stock from pos.variants order by id limit 1") === '-2', sql("select stock from pos.variants order by id limit 1"));
  ok('the owner is told', sql("select count(*) from pos.log where what like 'CHECK sale%had only 1 left, 3 sold%'") === '1', sql('select what from pos.log'));
  ok('both payments kept', sql("select string_agg(amount::text, ',' order by id) from pos.payments where code is not null") === '500,700'); ok('stock and held right', sql("select stock||'/'||held from pos.variants v join pos.items i on i.id=v.item_id where i.name='Shirt' order by v.id limit 1") === '11/2');
  ok('sold by the right person', sql("select count(*) from pos.sales s join pos.staff t on t.id=s.staff_id where offline and t.name='Akinyi'") === '2');
  await nav(m, 'recent'); await wait(m, 'SD-0003'); ok('no temporary numbers left', !/T-[0-9A-F]{6}/.test(await m.locator('.list').innerText())); await B(m, 'Mary W').click(); await wait(m, /Made offline as T-/);

  // admin work offline: a new school with sections, an item, stock, and a sale of it
  await off(d, true); await nav(d, 'products'); await B(d, 'Add a school or group').click(); await d.getByLabel('Full name').fill('Hill School'); await B(d, 'Primary and Junior').click(); await d.locator('.sheet').getByRole('button', { name: 'Save', exact: true }).click(); await d.locator('.sheet').waitFor({ state: 'detached' });
  await B(d, 'Junior', true).click(); await B(d, 'Add an item').click(); await d.getByLabel('Item name').fill('Blazer'); await d.locator('#zl0').fill('34'); await d.locator('#zp0').fill('2800'); await B(d, 'Save', true).click(); await wait(d, 'KES 2,800');
  await nav(d, 'stock'); await B(d, 'Hill School').first().click(); await B(d, 'Junior', true).click(); await B(d, 'Add stock').first().click(); await d.locator('.adds input').first().fill('4'); await B(d, 'Add 4 pieces').click();
  await nav(d, 'sell'); await B(d, 'Hill School').first().click(); await B(d, 'Junior', true).click(); await add(d, 'Blazer', '34', 1); await nav(d, 'pay'); await B(d, 'Complete sale').click(); await wait(d, 'Paid in full');
  await nav(d, 'reports'); await wait(d, 'Total sold'); const rep = await d.locator('#app').innerText(); ok('report counts offline sales', /KES 11,750/.test(rep), rep.slice(0, 500)); await shot(d, 'o-report');
  await nav(d, 'settings'); await B(d, 'Add a person').click(); await d.getByLabel('Name', { exact: true }).fill('Zed'); await d.getByLabel('4-digit PIN').fill('8264'); await B(d, 'Save', true).click(); await wait(d, 'needs the internet'); ok('PINs are never kept', !(await d.evaluate(() => JSON.stringify(localStorage))).includes('8264')); await B(d, 'Close').click();
  await B(d, 'lock').first().click(); await wait(d, 'could not log back in'); ok('warned before locking offline', true);
  // the app is shut with work unsent, then opened with internet
  const n = await d.evaluate(() => JSON.parse(localStorage['duka.queue']).length); ok('six changes wait', n === 6, n);
  await d.reload(); await off(d, false); ok('school, sections, item, stock and sale all arrive', await until("select g.name||'/'||l.name||'/'||i.name||'/'||v.stock from pos.variants v join pos.items i on i.id=v.item_id join pos.levels l on l.id=i.level_id join pos.groups g on g.id=l.group_id where i.name='Blazer'", 'Hill School/Junior/Blazer/3')); ok('sections once each', sql("select string_agg(l.name, ',' order by l.id) from pos.levels l join pos.groups g on g.id=l.group_id where g.name='Hill School'") === 'Primary,Junior');

  // a payment made offline on a balance someone else already cleared is refused, listed, and can be deleted by the admin only
  await d.waitForTimeout(1200); await nav(d, 'customers'); await wait(d, 'Peter K'); await m.waitForTimeout(300); await off(m, true); await nav(m, 'customers'); await B(m, 'Peter K').click(); await B(m, 'Record a payment').click(); await m.getByLabel('Amount').fill('800'); await m.locator('.chip', { hasText: 'Cash' }).click(); await B(m, 'Save payment').click(); await wait(m, 'Paid in full');
  await B(d, 'Peter K').click(); await B(d, 'Record a payment').click(); await d.getByLabel('Amount').fill('800'); await d.locator('.chip', { hasText: 'Cash' }).click(); await B(d, 'Save payment').click(); await wait(d, 'Paid in full');
  await off(m, false); await wait(m, 'not accepted'); await nav(m, 'sync'); await wait(m, 'no balance to pay'); await shot(m, 'o-refused'); ok('cashier cannot delete it', await B(m, 'Delete').count() === 0); ok('balance paid once', sql("select sum(amount) from pos.payments p join pos.sales s on s.id=p.sale_id where s.customer_name='Peter K'") === '2000');
  // login ended while offline: work is sent anyway, then the person logs in again
  await off(m, true); await add(m, 'T-shirt', '32', 1); await nav(m, 'pay'); await B(m, 'Complete sale').click(); await wait(m, /Receipt T-/); const before = sql('select count(*) from pos.sales'); sql("update pos.sessions set expires_at = now() - interval '1 hour' where staff_id = (select id from pos.staff where name='Akinyi')");
  await off(m, false); ok('work sent after the login ended', await until('select count(*) from pos.sales', String(+before + 1))); await wait(m, 'Who is selling'); ok('then asks to log in', true);
  // weak connection: the request hangs
  await d.route('**/pos_sync', () => {}); await add(d, 'T-shirt', '34', 1); await nav(d, 'pay'); const t0 = Date.now(); await B(d, 'Complete sale').click(); await d.getByText(/Receipt T-/).filter({ visible: true }).first().waitFor({ timeout: 15000 }); ok('weak internet: saved here within 10 seconds', Date.now() - t0 < 10500, Date.now() - t0); await d.unroute('**/pos_sync');
  ok('no page errors', !errs.length, errs.join('; ')); await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL OFFLINE CHECKS PASSED'); process.exit(bad ? 1 : 0);
})().catch(async (e) => { for (const [i, p] of pages.entries()) await p.screenshot({ path: `${out}/stop-${i}.png` }).catch(() => {}); console.log('STOPPED', e.message.slice(0, 700)); process.exit(1); });
