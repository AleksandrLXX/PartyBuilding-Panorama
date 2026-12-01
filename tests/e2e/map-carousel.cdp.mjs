// Run with a disposable browser page open on the application and remote debugging enabled.
import assert from 'node:assert/strict'

const port = process.argv[2] || '9340'
const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const tab = tabs.find((item) => item.type === 'page' && item.url.includes('/#/'))
assert.ok(tab, 'Open a disposable application page first')
const socket = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})
let id = 0
const pending = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  const request = pending.get(message.id)
  if (!request) return
  pending.delete(message.id)
  message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result)
})
function send(method, params = {}) {
  const requestId = ++id
  return new Promise((resolve, reject) => { pending.set(requestId, { resolve, reject }); socket.send(JSON.stringify({ id: requestId, method, params })) })
}
async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
  return response.result.value
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const state = () => evaluate(`({ hash: location.hash, status: document.querySelector('.carousel-interval')?.textContent, settings: JSON.parse(localStorage.getItem('partybuilding_settings_v1')) })`)

try {
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await evaluate(`(async () => {
    location.hash = '#/settings';
    for (let i = 0; i < 100 && !document.querySelector('#carousel-seconds'); i++) await new Promise(r => setTimeout(r, 100));
    const enabled = document.querySelector('#carousel-enabled'); if (!enabled.checked) enabled.click();
    const input = document.querySelector('#carousel-seconds'); input.value = '5'; input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.settings-layout').requestSubmit();
    await new Promise(r => setTimeout(r, 100)); location.hash = '#/work';
    for (let i = 0; i < 100 && !document.querySelector('.geo-map-stage'); i++) await new Promise(r => setTimeout(r, 100));
    if (!document.querySelector('.geo-map-stage')) throw new Error('地图未加载');
  })()`)
  const rect = await evaluate(`(() => { const r = document.querySelector('.geo-map-stage').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...extra })
  await mouse('mouseMoved', rect.x, rect.y)
  await wait(5500)
  let result = await state()
  assert.equal(result.hash, '#/work', '鼠标在地图内时不轮播')
  assert.match(result.status, /操作地图时暂停轮播/)
  assert.equal(result.settings.carouselEnabled, true, '临时暂停不修改轮播配置')

  await mouse('mousePressed', rect.x, rect.y, { button: 'left', buttons: 1, clickCount: 1 })
  await mouse('mouseMoved', rect.x + 30, rect.y + 10, { button: 'left', buttons: 1 })
  await wait(5500)
  assert.equal((await state()).hash, '#/work', '持续拖动时不轮播')
  await mouse('mouseReleased', rect.x + 30, rect.y + 10, { button: 'left', buttons: 0, clickCount: 1 })
  await mouse('mouseMoved', 10, 10)
  await wait(10500)
  result = await state()
  assert.equal(result.hash, '#/work', '空闲缓冲后重新开始计时')
  assert.match(result.status, /5 秒自动切换/)
  await wait(5200)
  assert.equal((await state()).hash, '#/cases', '恢复后按完整间隔轮播')

  await evaluate(`(async () => { location.hash = '#/work'; for (let i = 0; i < 100 && !document.querySelector('.geo-pin'); i++) await new Promise(r => setTimeout(r, 100)); document.querySelector('.geo-pin').focus(); })()`)
  await wait(5500)
  result = await state()
  assert.equal(result.hash, '#/work', '键盘焦点在地图时不轮播')
  assert.match(result.status, /操作地图时暂停轮播/)
  await evaluate(`(async () => {
    location.hash = '#/settings';
    for (let i=0; i<100 && !document.querySelector('#carousel-enabled'); i++) await new Promise(r => setTimeout(r, 100));
    const enabled = document.querySelector('#carousel-enabled'); if (enabled.checked) enabled.click();
    document.querySelector('.settings-layout').requestSubmit(); await new Promise(r => setTimeout(r, 100));
    location.hash = '#/work';
    for (let i=0; i<100 && !document.querySelector('.geo-pin'); i++) await new Promise(r => setTimeout(r, 100));
    document.querySelector('.geo-pin').focus();
  })()`)
  result = await state()
  assert.equal(result.settings.carouselEnabled, false)
  assert.match(result.status, /自动轮播已关闭/)
  await evaluate(`document.activeElement.blur()`)
  await wait(15500)
  result = await state()
  assert.equal(result.hash, '#/work', '用户关闭轮播后地图退出不会重新开启')
  assert.equal(result.settings.carouselEnabled, false)
  console.log('Map interaction pause, idle resume, keyboard focus and manual pause passed')
} finally {
  socket.close()
}