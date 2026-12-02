// Run with a disposable Edge/Chromium page at /#/settings and remote debugging enabled.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const port = process.argv[2] || '9340'
const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((item) => item.type === 'page' && item.url.includes('/#/'))
assert.ok(tab, 'Open a disposable application browser tab')
const socket = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
let id = 0
const pending = new Map()
socket.addEventListener('message', (event) => { const data = JSON.parse(event.data); const promise = pending.get(data.id); if (!promise) return; pending.delete(data.id); data.error ? promise.reject(new Error(data.error.message)) : promise.resolve(data.result) })
const send = (method, params = {}) => new Promise((resolve, reject) => { const requestId = ++id; pending.set(requestId, { resolve, reject }); socket.send(JSON.stringify({ id: requestId, method, params })) })
const evaluate = async (expression) => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value }
try {
  await send('Runtime.enable')
  await evaluate(`(async () => { location.hash = '#/settings'; for (let i=0; i<80 && !document.querySelector('.settings-tabs'); i++) await new Promise(r => setTimeout(r, 100)); })()`)
  await evaluate(`(async () => { const enabled = document.querySelector('#carousel-enabled'); if (!enabled.checked) enabled.click(); const seconds = document.querySelector('#carousel-seconds'); seconds.value = '3600'; seconds.dispatchEvent(new Event('input', { bubbles: true })); document.querySelectorAll('.settings-tabs button')[4].click(); const input = document.querySelector('#debug-mode'); if (!input.checked) input.click(); document.querySelector('.settings-layout').requestSubmit(); await new Promise(r => setTimeout(r, 100)); })()`)
  for (const [width, height] of [[1920, 1080], [3840, 2160]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const sizes = await evaluate(`(async () => { const wait = () => new Promise(r => setTimeout(r, 80)); const out = []; for (const button of document.querySelectorAll('.settings-tabs button')) { button.click(); await wait(); const el = document.querySelector('.settings-page'); out.push({ tab: button.textContent, scroll: el.scrollHeight, client: el.clientHeight }); } return out })()`)
    for (const size of sizes) assert.ok(size.scroll <= size.client + 1, `${width}x${height} ${size.tab}: ${size.scroll} > ${size.client}`)
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  const checks = await evaluate(`(async () => {
    const wait = () => new Promise(r => setTimeout(r, 150));
    const until = async (fn) => { for (let i=0; i<80; i++) { if (fn()) return; await wait(); } throw Error('timeout'); };
    document.querySelectorAll('.settings-tabs button')[2].click(); await until(() => document.querySelector('.location-unit select option[value="分院机关"]'));
    const select = document.querySelector('.location-unit select'); select.value = '分院机关'; select.dispatchEvent(new Event('change', { bubbles:true })); await wait();
    const inputs = document.querySelectorAll('.location-fields input');
    inputs[0].value = '114.4'; inputs[0].dispatchEvent(new Event('input', { bubbles:true }));
    inputs[1].value = '30.6'; inputs[1].dispatchEvent(new Event('input', { bubbles:true }));
    document.querySelector('.location-actions .settings-save').click(); await wait();
    const saved = JSON.parse(localStorage.getItem('partybuilding_unit_locations_v1'))['分院机关'].longitude === 114.4;
    location.hash = '#/work'; await until(() => document.querySelectorAll('.geo-district').length === 13 && document.querySelector('.geo-pin')); await wait();
    const paths = [...document.querySelectorAll('.geo-district')].every(el => el.getAttribute('d') && !/NaN|Infinity/.test(el.getAttribute('d')));
    const defaultPinCount = document.querySelectorAll('.geo-pin').length;
    const beforeZoom = document.querySelector('.geo-map-svg > g').getAttribute('transform');
    const defaultFits = defaultPinCount > 0 && !document.querySelector('.geo-map-outside') && !document.querySelector('.geo-map-controls');
    const stage = document.querySelector('.geo-map-stage'); const stageRect = stage.getBoundingClientRect();
    const wheel = new WheelEvent('wheel', { deltaY: -120, clientX: stageRect.x + stageRect.width * .6, clientY: stageRect.y + stageRect.height * .5, bubbles: true, cancelable: true });
    stage.dispatchEvent(wheel); await wait();
    const wheelZoom = wheel.defaultPrevented && document.querySelector('.geo-map-svg > g').getAttribute('transform') !== beforeZoom;
    const target = document.querySelector('.geo-pin-dot'); const rect = target.getBoundingClientRect();
    const realHit = !!document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('.geo-pin');
    location.hash = '#/organization'; await until(() => !document.querySelector('.geo-map-stage'));
    location.hash = '#/work'; await until(() => document.querySelector('.geo-pin')); await wait();
    const viewRestored = document.querySelector('.geo-map-svg > g').getAttribute('transform') === beforeZoom && document.querySelectorAll('.geo-pin').length === defaultPinCount;
    const pin = [...document.querySelectorAll('.geo-pin')].find(el => el.getAttribute('aria-label').includes('分院机关')); pin.dispatchEvent(new MouseEvent('click', { bubbles:true })); await wait();
    if (document.querySelector('.geo-unit-list')) [...document.querySelectorAll('.geo-unit-list button')].find(el => el.textContent.includes('分院机关')).click(); await wait();
    const dialog = document.querySelector('.geo-dialog'); const logo = dialog?.querySelector('.geo-unit-logo');
    await until(() => logo?.complete && logo.naturalWidth > 0);
    const logoName = decodeURIComponent(new URL(logo.currentSrc).pathname).split('/').pop();
    const details = dialog.textContent.includes('党委委员') && !dialog.textContent.includes('地址：') && !dialog.textContent.includes('坐标') && ['png', 'jpg', 'jpeg', 'webp', 'svg'].some(ext => logoName === '分院机关.' + ext);
    const paused = document.querySelector('.carousel-interval')?.textContent.includes('暂停轮播');
    document.querySelector('.geo-dialog-top button').click();
    const preview = document.querySelector('[aria-label="切换至长沙县地图"]'); const missing = !!preview; preview?.click(); await wait();
    const changshaPin = [...document.querySelectorAll('.geo-pin')].find(el => el.getAttribute('aria-label').includes('亚热带所'));
    const missingList = !!changshaPin && document.querySelector('.geo-map-heading').textContent.includes('长沙');
    location.hash = '#/settings'; await until(() => document.querySelector('.location-unit select option[value="分院机关"]')); document.querySelectorAll('.settings-tabs button')[2].click();
    document.querySelector('.location-actions .location-reset').click(); await wait();
    const restored = !JSON.parse(localStorage.getItem('partybuilding_unit_locations_v1'))['分院机关'];
    return { saved, paths, defaultFits, wheelZoom, realHit, viewRestored, details, paused, missing, missingList, restored };
  })()`)
  for (const [name, value] of Object.entries(checks)) assert.equal(value, true, name)
  console.log('Map and settings checks passed:', checks)
  const reopenMap = () => evaluate(`(async () => { const wait = () => new Promise(r => setTimeout(r, 100)); location.hash = '#/organization'; for (let i=0; i<100 && document.querySelector('.geo-map-stage'); i++) await wait(); location.hash = '#/work'; for (let i=0; i<100 && !document.querySelector('.geo-pin'); i++) await wait(); if (!document.querySelector('.geo-pin')) throw Error('Map locations did not load'); await wait(); })()`)
  await evaluate(`(async () => { location.hash = '#/work'; for (let i=0; i<80 && !document.querySelector('.geo-pin'); i++) await new Promise(r => setTimeout(r, 100)); if (!document.querySelector('.geo-pin')) throw Error('Map locations did not load'); })()`)
  const stage = await evaluate(`(() => { const r = document.querySelector('.geo-map-stage').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, transform: document.querySelector('.geo-map-svg > g').getAttribute('transform') } })()`)
  const touch = (x, y, id) => ({ x: Math.round(x), y: Math.round(y), id })
  const x = stage.x + stage.width / 2, y = stage.y + stage.height / 2
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -120 })
  const wheelIn = await evaluate(`document.querySelector('.geo-map-svg > g').getAttribute('transform')`)
  assert.notEqual(wheelIn, stage.transform, 'mouse wheel zooms in')
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 120 })
  const wheelOut = await evaluate(`document.querySelector('.geo-map-svg > g').getAttribute('transform')`)
  assert.notEqual(wheelOut, wheelIn, 'mouse wheel zooms out')
  for (const [dx, dy] of [[60, 0], [-60, 0], [0, 60], [0, -60]]) {
    await reopenMap()
    const before = await evaluate(`(() => { const m = document.querySelector('.geo-map-svg > g').getScreenCTM(); return { x: m.e, y: m.f } })()`)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx, y: y + dy, button: 'left', buttons: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', buttons: 0, clickCount: 1 })
    const after = await evaluate(`(() => { const m = document.querySelector('.geo-map-svg > g').getScreenCTM(); return { x: m.e, y: m.f, dialog: !!document.querySelector('.geo-dialog') } })()`)
    if (dx) assert.ok((after.x - before.x) * dx > 0, `mouse drag should move horizontally by ${dx}`)
    if (dy) assert.ok((after.y - before.y) * dy > 0, `mouse drag should move vertically by ${dy}`)
    assert.equal(after.dialog, false, 'drag should not open a unit')
  }
  await reopenMap()
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(x - 40, y, 1), touch(x + 40, y, 2)] })
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(x - 70, y, 1), touch(x + 70, y, 2)] })
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const afterPinch = await evaluate(`document.querySelector('.geo-map-svg > g').getAttribute('transform')`)
  assert.notEqual(afterPinch, stage.transform, 'two-finger pinch changes the map view')
  await reopenMap()
  const restoredTransform = await evaluate(`document.querySelector('.geo-map-svg > g').getAttribute('transform')`)
  assert.equal(restoredTransform, stage.transform, 'reopening restores the fitted view after pinch')
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(x, y, 4)] })
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(x + 65, y + 20, 4)] })
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const pan = await evaluate(`(async () => { await new Promise(resolve => setTimeout(resolve, 100)); return { transform: document.querySelector('.geo-map-svg > g').getAttribute('transform'), opened: !!document.querySelector('.geo-dialog') } })()`)
  assert.notEqual(pan.transform, stage.transform, 'one-finger drag pans the map')
  assert.equal(pan.opened, false, 'drag does not open a pin')
  await reopenMap()
  await evaluate(`new Promise(resolve => setTimeout(resolve, 600))`)
  const pin = await evaluate(`(() => { const r = document.querySelector('.geo-pin-dot').getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, hit: document.elementFromPoint(x, y)?.outerHTML?.slice(0, 200) } })()`)
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(pin.x, pin.y, 3)] })
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const touchOpens = await evaluate(`(async () => { for (let i = 0; i < 10 && !document.querySelector('.geo-dialog'); i++) await new Promise(resolve => setTimeout(resolve, 100)); return !!document.querySelector('.geo-dialog') })()`)
  assert.equal(touchOpens, true, 'touching a map pin opens its detail dialog; hit: ' + pin.hit)
  await evaluate(`document.querySelector('.geo-dialog-top button').click()`)
  await send('Emulation.setDeviceMetricsOverride', { width: 3840, height: 2160, deviceScaleFactor: 1, mobile: false })
  const largeScreen = await evaluate(`(() => { const r = document.querySelector('.geo-pin-dot').getBoundingClientRect(); return { hit: !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.geo-pin'), outside: !!document.querySelector('.geo-map-outside') } })()`)
  assert.equal(largeScreen.hit, true, '4K pin is touchable')
  assert.equal(largeScreen.outside, false, '4K default view includes all known units')
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  console.log('Four-direction mouse pan, wheel, two-finger pinch, touch pan, reopen, touch-to-open and 4K fit passed')
  if (process.argv.includes('--screenshots')) {
    const image = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(tmpdir(), 'party-map-default.png'), Buffer.from(image.data, 'base64'))
  }
} finally { socket.close() }