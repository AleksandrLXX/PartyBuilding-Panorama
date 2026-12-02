// Run with a disposable Edge/Chromium page and remote debugging enabled.
import assert from 'node:assert/strict'

const port = process.argv[2] || '9362'
const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const tab = tabs.find((item) => item.type === 'page' && item.url.includes('/#/'))
assert.ok(tab, 'Open a disposable application tab')
const socket = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
let id = 0
const pending = new Map()
socket.addEventListener('message', (event) => { const data = JSON.parse(event.data), request = pending.get(data.id); if (!request) return; pending.delete(data.id); data.error ? request.reject(new Error(data.error.message)) : request.resolve(data.result) })
const send = (method, params = {}) => new Promise((resolve, reject) => { const requestId = ++id; pending.set(requestId, { resolve, reject }); socket.send(JSON.stringify({ id: requestId, method, params })) })
async function evaluate(expression) { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value }
try {
  await send('Runtime.enable')
  await evaluate(`(async () => { location.hash = '#/work'; for (let i=0; i<100 && !document.querySelector('.nav-item.active'); i++) await new Promise(r => setTimeout(r, 100)); })()`)
  for (const [width, height] of [[1920, 1080], [3840, 2160], [700, 900], [1280, 720]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const result = await evaluate(`(() => { const rect = selector => document.querySelector(selector).getBoundingClientRect(); const title = rect('.shell-title p'), subtitle = rect('.shell-title span'), nav = rect('.shell-nav'), header = rect('.shell-header'), active = rect('.nav-item.active'); const style = getComputedStyle(document.querySelector('.nav-item.active')); return { titleGap: subtitle.top - title.bottom, navGap: nav.top - subtitle.bottom, navInside: nav.bottom <= header.bottom + 1, navWidth: nav.width, viewport: innerWidth, activeHeight: active.height, radius: parseFloat(style.borderRadius), selected: document.querySelector('.nav-item.active').textContent.trim() } })()`)
    assert.ok(result.titleGap >= 0, `${width}: title and subtitle overlap`)
    assert.ok(result.navGap >= 0, `${width}: navigation overlaps subtitle`)
    assert.ok(result.navInside && result.navWidth <= result.viewport, `${width}: navigation exceeds header`)
    assert.ok(result.activeHeight >= 30 && result.radius <= result.activeHeight * .15, `${width}: active button should be square and large enough`)
    assert.ok(result.selected.includes('党建工作'), `${width}: active menu incorrect`)
    console.log(`${width}x${height} header layout passed`, result)
  }
  await evaluate(`document.querySelectorAll('.nav-item')[1].click()`)
  const navigation = await evaluate(`(async () => { for (let i=0; i<100 && location.hash !== '#/organization'; i++) await new Promise(r => setTimeout(r, 100)); return location.hash })()`)
  assert.equal(navigation, '#/organization', 'navigation button remains functional')
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  const removed = await evaluate(`({ brand: !!document.querySelector('.shell-brand'), clock: !!document.querySelector('.shell-clock'), hotspot: document.elementFromPoint(innerWidth - 5, 5)?.classList.contains('settings-hotspot') })`)
  assert.deepEqual(removed, { brand: false, clock: false, hotspot: true }, 'header corners should be clear with a reachable hotspot')
  const clickCorner = async () => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1915, y: 5, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1915, y: 5, button: 'left', clickCount: 1 })
  }
  for (let i = 0; i < 4; i++) await clickCorner()
  assert.equal(await evaluate('location.hash'), '#/organization', 'four clicks must not open settings')
  await new Promise(resolve => setTimeout(resolve, 1600))
  await clickCorner()
  assert.equal(await evaluate('location.hash'), '#/organization', 'click sequence should expire')
  for (let i = 0; i < 4; i++) await clickCorner()
  const settingsPage = await evaluate(`(async () => { for (let i=0; i<100 && location.hash !== '#/settings'; i++) await new Promise(r => setTimeout(r, 100)); return location.hash })()`)
  assert.equal(settingsPage, '#/settings', 'five consecutive corner clicks should open settings')
  console.log('Hidden settings hotspot passed')
} finally { socket.close() }
process.exit(0)
