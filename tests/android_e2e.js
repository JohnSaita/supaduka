// The Android app on an emulator: node android_e2e.js <shop code> <picture folder>. Run by .github/workflows/android.yml
const { _android } = require('playwright'), { execSync, execFileSync, spawn } = require('child_process');
const [code, out] = process.argv.slice(2), PK = 'com.supaduka.app', sh = (c) => execSync(`adb shell "${c}"`).toString().trim(), sleep = (n) => new Promise((r) => setTimeout(r, n));
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-qAtc', q]).toString().trim();
let bad = 0, srv; const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' :: ' + x)); if (!c) bad++; };
const serve = () => { srv = spawn('python3', [__dirname + '/server.py', '8123'], { stdio: 'ignore' }); }, pic = (n) => execSync(`adb exec-out screencap -p > ${out}/${n}.png`);
const net = async (on) => { if (on) { serve(); sh('cmd connectivity airplane-mode disable'); } else { srv.kill(); sh('cmd connectivity airplane-mode enable'); } await sleep(3000); };
(async () => {
  serve(); sh('settings put global hide_error_dialogs 1'); execSync('adb reverse tcp:8123 tcp:8123'); let [d] = await _android.devices(); d.setDefaultTimeout(40000);
  const page = async () => { const w = await d.webView({ pkg: PK }), p = await w.page(); p.setDefaultTimeout(20000); return p; };
  const open = async (h = '') => { sh(`am start -W -n ${PK}/.MainActivity ${h ? `-d 'http://localhost:8123/${h}'` : ''}`); await sleep(2500); return page(); };
  const B = (p, t, exact = false) => p.getByRole('button', { name: t, exact }), wait = (p, t) => p.getByText(t).filter({ visible: true }).first().waitFor();
  const sell = async (p) => { await p.evaluate(() => { location.hash = 'sell'; }); await p.locator('.tile', { hasText: 'Sweater' }).first().click(); await p.locator('.sizes button', { hasText: '32' }).first().click(); await B(p, 'Add to sale').click(); await p.evaluate(() => { location.hash = 'pay'; }); await B(p, 'Complete sale').click(); };
  sql('update pos.variants set price = 1000, stock = 20');
  // very first start with no internet
  await net(false); sh(`am start -W -n ${PK}/.MainActivity`); await sleep(3000); pic('1-no-internet'); ok('first start offline explains itself', /No internet/.test(sh('uiautomator dump /sdcard/u.xml >/dev/null; cat /sdcard/u.xml'))); sh(`am force-stop ${PK}`); await net(true);
  let p = await open('#shop-' + code); await p.getByLabel('Your name').fill('Owner'); for (const c of '2580') await p.locator('.pad button', { hasText: new RegExp('^' + c + '$') }).click(); pic('2-login'); await B(p, 'Start using the shop').click(); await wait(p, 'Senior School'); await sleep(4000); pic('3-sell');
  await sell(p); await wait(p, 'SD-0001'); ok('online sale', sql('select count(*) from pos.sales') === '1');
  await B(p, 'Save as PDF').click(); await sleep(2500); pic('4-saved'); const f = sh("ls -l '/sdcard/Download/Supa Duka/'"); ok('PDF saved in Downloads', /Receipt SD-0001\.pdf/.test(f), f); execSync(`adb pull "/sdcard/Download/Supa Duka/Receipt SD-0001.pdf" ${out}/receipt.pdf`);
  await B(p, 'Share the PDF').click(); await sleep(4000); pic('5-share'); ok('share sheet opens', /ChooserActivity|ResolverActivity/.test(sh('dumpsys activity activities | grep -i ResumedActivity'))); sh('input keyevent 4'); await sleep(1500);
  sh('logcat -c'); await B(p, 'WhatsApp message').click(); await sleep(3000); ok('WhatsApp link leaves the app', /wa\.me/.test(sh('logcat -d -s ActivityTaskManager:I | grep START | tail -5')), sh('logcat -d -s ActivityTaskManager:I | tail -5')); sh(`am start -n ${PK}/.MainActivity`); await sleep(1500);
  // a product photo with the phone's camera
  await p.evaluate(() => { location.hash = 'products'; }); await p.locator('.pick', { hasText: 'Sweater' }).first().click(); await p.locator('.file', { hasText: 'Take a photo' }).waitFor(); await p.locator('.file', { hasText: 'Take a photo' }).scrollIntoViewIfNeeded(); await sleep(500);
  const tapOn = (re) => { const x = sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml'), t = (x.match(/<node [^>]*>/g) || []).find((l) => re.test(l)), m = t && /bounds=\"?\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(t); if (!m) return false; sh(`input tap ${(+m[1] + +m[3]) / 2 | 0} ${(+m[2] + +m[4]) / 2 | 0}`); return true; };
  await p.locator('.file', { hasText: 'Take a photo' }).locator('input').click(); await sleep(7000); pic('5b-camera'); ok('camera opens', /camera/i.test(sh('dumpsys activity activities | grep -i ResumedActivity'))); execSync(`adb shell uiautomator dump /sdcard/u.xml; adb shell cat /sdcard/u.xml > ${out}/camera.xml || true`);
  for (let i = 0; i < 6 && !tapOn(/resource-id="[^"]*shutter_button"/); i++) { tapOn(/text="(NEXT|Next|While using the app|WHILE USING THE APP|Allow|Got it|GOT IT|OK)"/); await sleep(2000); }
  await sleep(4000); pic('5c-shot'); execSync(`adb shell uiautomator dump /sdcard/u.xml; adb shell cat /sdcard/u.xml > ${out}/shot.xml || true`); for (let i = 0; i < 5 && !tapOn(/resource-id="[^"]*(done_button|btn_done)"/); i++) await sleep(1500);
  await p.locator('img.photo').waitFor(); pic('5d-photo'); await B(p, 'Save', true).click(); for (let i = 0; i < 40 && sql('select count(*) from pos.photos') !== '1'; i++) await sleep(500);
  ok('camera photo saved in the shop', sql('select count(*) from pos.photos') === '1', sql('select what from pos.log order by id desc limit 3')); console.log('photo size', sql('select length(thumb), length(photo) from pos.photos'));
  await p.evaluate(() => { location.hash = 'products'; }); await p.locator('.pick', { hasText: 'Shirt' }).first().click(); await p.locator('.file', { hasText: 'From the gallery' }).scrollIntoViewIfNeeded(); await sleep(500); await p.locator('.file', { hasText: 'From the gallery' }).locator('input').click(); await sleep(4000); pic('5e-gallery'); ok('gallery opens', !/com\.supaduka/.test(sh('dumpsys activity activities | grep -i ResumedActivity'))); sh('input keyevent 4'); await sleep(1500);
  await p.evaluate(() => { location.hash = 'sell'; }); await sleep(1500); pic('5f-sell');
  // back button
  await p.evaluate(() => { location.hash = 'stock'; }); await sleep(500); await p.evaluate(() => { location.hash = 'customers'; }); await sleep(500); sh('input keyevent 4'); await sleep(1000); ok('back button goes back a page', await p.evaluate(() => location.hash) === '#stock');
  // offline sale, and the app is killed at once
  await net(false); await sell(p); await wait(p, /Receipt T-/); sh(`am force-stop ${PK}`); await sleep(1000);
  p = await open(); await wait(p, '1 to send'); pic('6-offline'); ok('opens offline with the unsent sale, after being killed at once', true); ok('not in the database yet', sql('select count(*) from pos.sales') === '1');
  sh('input keyevent 3'); await net(true); p = await open(); for (let i = 0; i < 60 && sql('select count(*) from pos.sales') !== '2'; i++) await sleep(500); ok('sent when internet is back', sql('select count(*) from pos.sales') === '2'); await sleep(2500);
  sh(`am force-stop ${PK}`); p = await open(); await sleep(6000); ok('sent once only', sql('select count(*) from pos.sales') === '2' && !/to send/.test(await p.locator('#app').innerText())); pic('7-after');
  const crash = sh('logcat -d -b crash | grep -c com.supaduka || true'); ok('no crashes', crash === '0', crash);
  srv.kill(); console.log(bad ? bad + ' FAILED' : 'ALL ANDROID CHECKS PASSED'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); try { console.log(sh("logcat -d | grep -iE 'AndroidRuntime|ANR in' | tail -25")); } catch { /* no device */ } try { pic('stop'); } catch { /* no device */ } srv?.kill(); process.exit(1); });
