// Run: bash tests/run_db.sh keep; python3 tests/server.py 8123 &; node tests/e2e.js <shop code> <picture folder>
const { chromium } = require('playwright'), { execFileSync } = require('child_process');
const [code, out] = process.argv.slice(2), U = `http://127.0.0.1:${process.env.WEB || 8123}/`;
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-qAtc', q]).toString().trim();
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' :: ' + x)); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  const mk = async (o) => { const c = await b.newContext(o), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(6000); await p.route(/googleapis|gstatic/, (r) => r.abort()); return p; };
  const d = await mk({ viewport: { width: 1366, height: 800 }, acceptDownloads: true }), m = await mk({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const shot = async (p, n) => { const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok('no sideways scroll ' + n, w <= 0, w); await p.screenshot({ path: `${out}/${n}.png` }); };
  const B = (p, t, exact = false) => p.getByRole('button', { name: t, exact }), pin = async (p, s) => { for (const c of s) await p.locator('.pad button', { hasText: new RegExp('^' + c + '$') }).click(); };
  const txt = (p) => p.locator('#app').innerText(), wait = (p, t) => p.getByText(t).first().waitFor();
  // first run
  await d.goto(U); await d.getByLabel('Shop code').fill('WRONG'); await B(d, 'Continue').click(); await wait(d, 'not right'); ok('wrong shop code refused', true);
  await d.goto(U + '#shop-' + code); await d.getByLabel('Your name').fill('Owner'); await shot(d, 'd-setup'); await pin(d, '2580'); await B(d, 'Start using the shop').click(); await wait(d, 'Schools and groups');
  // price through the screen
  await B(d, 'Sweater').first().click(); await d.locator('#zp0').fill('1500'); await B(d, 'Same price for all').click(); await shot(d, 'd-products'); await B(d, 'Save', true).click(); await wait(d, 'KES 1,500');
  ok('price saved to every size', sql("select count(*) from pos.variants v join pos.items i on i.id=v.item_id where v.price=1500") === '6');
  await B(d, 'Add an item').click(); await d.getByLabel('Item name').fill('Blazer'); await d.locator('#kind').selectOption('sweater'); await d.locator('#zl0').fill('34'); await d.locator('#zp0').fill('2,800'); await B(d, 'Add a size').click(); ok('next size suggested', await d.locator('#zl1').inputValue() === '36'); await B(d, 'Save', true).click(); await wait(d, 'KES 2,800'); 
  await B(d, 'Edit', true).click(); await wait(d, 'School sections'); await B(d, 'Primary and Junior').click(); await wait(d, 'will move to Primary'); await shot(d, 'd-group'); await B(d, 'Close').click();
  const secs = (n) => sql(`select string_agg(l.name, ',' order by l.sort, l.id) from pos.levels l join pos.groups g on g.id = l.group_id where g.name = '${n}' and l.active`);
  await B(d, 'Add a school or group').click(); await d.getByLabel('Full name').fill('Hill School'); await d.getByLabel('Short name').fill('Hill'); await B(d, 'Primary and Junior').click(); await d.locator('.sheet').getByRole('button', { name: 'Save', exact: true }).click(); await d.locator('.sheet').waitFor({ state: 'detached' }); await wait(d, 'Hill School'); ok('new school has both sections', secs('Hill School') === 'Primary,Junior', secs('Hill School')); await B(d, 'Junior', true).click(); await shot(d, 'd-newschool');
  await B(d, 'Add a school or group').click(); await d.getByLabel('Full name').fill('Plain School'); await d.locator('.sheet').getByRole('button', { name: 'Save', exact: true }).click(); await d.locator('.sheet').waitFor({ state: 'detached' }); ok('plain school has one list', secs('Plain School') === 'All', secs('Plain School'));
  await B(d, 'Edit', true).click(); await B(d, 'Primary and Junior').click(); await d.locator('.sheet').getByRole('button', { name: 'Save', exact: true }).click(); await d.locator('.sheet').waitFor({ state: 'detached' }); ok('existing school can be split', secs('Plain School') === 'Primary,Junior', secs('Plain School'));
  await B(d, 'Kisiriri Senior School').click();
  sql("update pos.variants set price = case when label ~ '^[0-9]' then 650 else 250 end where price = 0");
  // cashier
  await B(d, 'Settings').click(); await B(d, 'Add a person').click(); await d.getByLabel('Name', { exact: true }).fill('Akinyi'); await d.getByLabel('4-digit PIN').fill('7391'); await B(d, 'Save', true).click(); await wait(d, 'Akinyi'); await d.waitForTimeout(300); await shot(d, 'd-settings');
  ok('discount note', (await txt(d)).includes('Sales below KES 2,500'));
  // stock
  await B(d, 'Stock').click(); await B(d, 'Senior School', true).click(); await B(d, 'Add stock').first().click(); await d.locator('.adds input').nth(0).fill('10'); await d.locator('.adds input').nth(1).fill('4'); await B(d, 'Add 14 pieces').click(); await wait(d, 'Stock updated'); await shot(d, 'd-stock');
  ok('stock added', sql("select sum(stock) from pos.variants") === '14');
  // phone: cashier sale with discount cap
  await m.goto(U + '#shop-' + code); await wait(m, 'Who is selling'); await shot(m, 'm-login'); await m.setViewportSize({ width: 320, height: 640 }); await shot(m, 'm-login320'); await m.setViewportSize({ width: 390, height: 800 }); await B(m, 'Akinyi').click(); await pin(m, '0000'); await wait(m, 'PIN'); await m.waitForTimeout(400); ok('wrong PIN refused', !(await txt(m)).includes('Senior School')); await shot(m, 'm-badpin'); await pin(m, '7391'); await wait(m, 'Senior School'); await shot(m, 'm-sell');
  ok('cashier has no admin pages', !/Reports|Admin/.test(await m.locator('.tabs').innerText()));
  const addItem = async (p, name, size, q) => { await p.locator('.tile', { hasText: name }).first().click(); await p.locator('.sizes button', { hasText: size }).first().click(); for (let i = 1; i < q; i++) await p.locator('.sheet').getByRole('button', { name: 'One more' }).click(); };
  await addItem(m, 'Sweater', '32', 2); await shot(m, 'm-sheet'); await B(m, 'Add to sale').click(); await m.locator('.cartbar').click(); await wait(m, 'Up to KES 50'); 
  await m.locator('#disc').fill('60'); ok('over the cap blocked', await B(m, 'Lower the discount').isDisabled()); await m.locator('#disc').fill('40'); await wait(m, 'KES 2,960');
  await m.getByLabel('Cash received').click(); await m.evaluate(() => { document.activeElement.dataset.mark = 1; }); await m.keyboard.type('3000', { delay: 15 }); ok('typing keeps focus', await m.evaluate(() => document.activeElement.id) === 'i-sale-cash'); await wait(m, 'KES 40'); await m.getByLabel('Phone for WhatsApp').fill('0712345678'); await m.getByLabel('Name').fill('Mary W'); await m.locator('.total').scrollIntoViewIfNeeded(); await shot(m, 'm-pay'); await B(m, 'Complete sale').click(); await wait(m, 'Paid in full'); await shot(m, 'm-receipt');
  ok('stock goes down', sql("select sum(stock) from pos.variants") === '12'); ok('discount saved', sql('select discount from pos.sales order by id limit 1') === '40');
  // small sale no discount, and connection lost while saving
  await B(m, 'Start a new sale').click(); await addItem(m, 'Sweater', '34', 1); await B(m, 'Add to sale').click(); await m.locator('.cartbar').click(); await wait(m, 'too small for a discount'); await m.locator('.chip', { hasText: 'M-Pesa' }).first().click(); ok('M-Pesa code needed', await B(m, 'Type the M-Pesa code').isDisabled()); await m.getByLabel('M-Pesa code').fill('tlv4ab12cd');
  await m.route('**/pos_sync', async (r) => { await r.fetch(); await r.abort(); }); await B(m, 'Complete sale').click(); await wait(m, 'Saved on this device'); await shot(m, 'm-offline'); await m.unroute('**/pos_sync'); await B(m, 'to send').click(); await B(m, 'Try now').click(); await wait(m, 'Nothing is waiting'); ok('a lost answer is not a second sale', sql('select count(*) from pos.sales') === '2'); await m.goto(U + '#receipt-2'); await wait(m, 'Paid in full');
  // installment on the computer, finish on the phone
  await B(d, 'Sell').click(); await B(d, 'Senior School', true).click(); await addItem(d, 'Sweater', '32', 3); await B(d, 'Add to sale').click(); await shot(d, 'd-sell'); await d.locator('.b').getByRole('button', { name: 'Go to payment' }).click(); await d.locator('.chip', { hasText: 'Installment' }).click(); await d.getByLabel('Name').fill('Peter K'); await d.getByLabel('Phone for WhatsApp').fill('0798765432'); await d.getByLabel('Paying now').fill('2000'); await d.locator('.chip', { hasText: 'Cash' }).last().click(); await d.locator('.chip', { hasText: '100' }).click(); await shot(d, 'd-pay'); await wait(d, 'KES 2,400'); await B(d, 'Complete sale').click(); await wait(d, 'Keep these items'); await shot(d, 'd-receipt-held');
  ok('goods held, not taken', sql("select sum(stock)||'/'||sum(held) from pos.variants") === '11/3');
  await B(d, 'Reports').click(); await wait(d, 'KES 8,860'); await shot(d, 'd-reports'); ok('report totals', /KES 8,860/.test(await txt(d)), await txt(d)); ok('owed', /KES 2,400/.test(await txt(d)));
  await B(m, 'Customers').click(); await wait(m, 'Peter K'); await shot(m, 'm-customers'); await B(m, 'Peter K').click(); await wait(m, 'Items held'); await B(m, 'Record a payment').click(); await m.getByLabel('Amount').fill('2400'); await m.locator('.chip', { hasText: 'Cash' }).click(); await wait(m, 'finishes the balance'); await shot(m, 'm-customer'); await B(m, 'Save payment').click(); await wait(m, 'Give the customer their items');
  ok('goods released when paid', sql("select sum(stock)||'/'||sum(held) from pos.variants") === '8/0');
  // receipt outputs
  await B(d, 'Sell').click(); await B(d, 'Recent sales').click(); await wait(d, 'SD-0003'); await shot(d, 'd-recent'); await B(d, 'SD-0003').click(); await wait(d, 'Fully paid'); const [dl] = await Promise.all([d.waitForEvent('download'), B(d, 'Save as PDF').click()]); await dl.saveAs(out + '/receipt.pdf'); 
  await d.evaluate(() => { window.open = (u) => { window.__u = u; }; }); await B(d, 'WhatsApp message').click(); const wa = decodeURIComponent(await d.evaluate(() => window.__u)); ok('WhatsApp text', wa.startsWith('https://wa.me/254798765432?text=') && wa.includes('Total: KES 4,400'), wa); console.log(wa);
  // cancel
  await B(d, 'Cancel this sale').click(); await d.getByLabel('Reason').fill('Test'); await B(d, 'Cancel the sale').click(); await wait(d, 'CANCELLED'); ok('cancel returns stock', sql('select sum(stock) from pos.variants') === '11'); 
  await d.goto(U + '#log'); await d.waitForTimeout(700); await shot(d, 'd-log'); await d.goto(U + '#customers-1'); await d.waitForTimeout(700); await shot(d, 'd-customers');
  // admin on the phone
  await B(m, 'Lock').click(); await B(m, 'Owner').click(); await pin(m, '2580'); await wait(m, 'Senior School'); for (const v of ['reports', 'products', 'settings', 'stock']) { await m.goto(U + '#' + v); await m.waitForTimeout(700); await shot(m, 'm-' + v); }
  await m.goto(U + '#products'); await B(m, 'Sweater').first().click(); await shot(m, 'm-item'); await m.goto(U + '#sell'); await m.goto(U + '#products'); await B(m, 'Add a school or group').click(); await B(m, 'Primary and Junior').click(); await shot(m, 'm-group');
  // people switched off lose access
  sql("update pos.staff set active=false where name='Akinyi'");
  ok('no page errors', !errs.length, errs.join('; ')); await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL SCREEN CHECKS PASSED'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
