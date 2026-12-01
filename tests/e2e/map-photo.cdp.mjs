// Run with a disposable Edge/Chromium page and remote debugging enabled.
import assert from 'node:assert/strict'

const port = process.argv[2] || '9356'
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await evaluate(`(async () => { const wait = () => new Promise(r => setTimeout(r, 100)); location.hash = '#/organization'; for (let i=0; i<150 && document.querySelector('.geo-map-stage'); i++) await wait(); location.hash = '#/work'; for (let i=0; i<150 && !document.querySelector('.geo-photo-card'); i++) await wait(); if (!document.querySelector('.geo-photo-card')) throw Error('Photo card did not load') })()`)
  const initial = await evaluate(`(() => { const feature = document.querySelector('.geo-feature'), m = feature.getScreenCTM(), r = document.querySelector('.geo-map-stage').getBoundingClientRect(); return { count: document.querySelectorAll('.geo-photo-card').length, name: document.querySelector('.geo-photo-caption b').textContent, x: m.e, y: m.f, stage: { x: r.x, y: r.y, width: r.width, height: r.height } } })()`)
  assert.equal(initial.count, 1, 'only one unit photo is visible')
  const x = initial.stage.x + initial.stage.width * .8, y = initial.stage.y + initial.stage.height * .8
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 40, y: y + 25, button: 'left', buttons: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 40, y: y + 25, button: 'left', buttons: 0, clickCount: 1 })
  const moved = await evaluate(`(() => { const m = document.querySelector('.geo-feature').getScreenCTM(); return { x: m.e, y: m.f } })()`)
  assert.ok(Math.abs(moved.x - initial.x - 40) < 3 && Math.abs(moved.y - initial.y - 25) < 3, 'photo anchor follows map pan')
  const next = await evaluate(`(async () => { const before = document.querySelector('.geo-photo-caption b').textContent; for (let i=0; i<160 && document.querySelector('.geo-photo-caption b').textContent === before; i++) await new Promise(r => setTimeout(r, 100)); return document.querySelector('.geo-photo-caption b').textContent })()`)
  assert.notEqual(next, initial.name, 'photo rotates to another unit')
  const card = await evaluate(`(() => { const r = document.querySelector('.geo-photo-card').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, hit: !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.geo-photo-card') } })()`)
  assert.equal(card.hit, true, 'photo card is not covered')
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: card.x, y: card.y, button: 'left', buttons: 1, clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: card.x, y: card.y, button: 'left', buttons: 0, clickCount: 1 })
  const dialogName = await evaluate(`document.querySelector('.geo-dialog h2')?.textContent`)
  assert.equal(dialogName, next, 'photo opens the matching unit')
  console.log('Single photo, anchor pan, rotation, and matching unit dialog passed')
} finally { socket.close() }
process.exit(0)
