// Check the employment-position legend at desktop, 4K and narrow widths.
import assert from 'node:assert/strict'

const port = process.argv[2] || '9342'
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
  await evaluate(`(async () => { location.hash = '#/work'; for (let i=0; i<100 && !document.querySelector('.work-position-list > div'); i++) await new Promise(r => setTimeout(r, 100)); if (!document.querySelector('.work-position-list > div')) throw Error('Position data did not load') })()`)
  for (const [width, height] of [[1920, 1080], [3840, 2160], [700, 900]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const layout = await evaluate(`(async () => {
      await new Promise(r => setTimeout(r, 150));
      const body = document.querySelector('.work-position-body'), list = document.querySelector('.work-position-list'), ring = document.querySelector('.work-position-ring');
      const row = list.querySelector('div'), label = row.querySelector('span'), count = row.querySelector('b'), percent = row.querySelector('strong');
      const bodyRect = body.getBoundingClientRect(), listRect = list.getBoundingClientRect(), ringRect = ring.getBoundingClientRect(), labelRect = label.getBoundingClientRect(), countRect = count.getBoundingClientRect(), percentRect = percent.getBoundingClientRect();
      return { listWidth: listRect.width, rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize), ringGap: listRect.left - ringRect.right, labelGap: countRect.left - labelRect.right, valueGap: percentRect.left - countRect.right, inside: listRect.right <= bodyRect.right + 1 && ringRect.left >= bodyRect.left - 1, labelFits: label.scrollWidth <= label.clientWidth + 1 };
    })()`)
    assert.ok(layout.listWidth / layout.rootFont <= 17, `${width}: legend too wide`)
    assert.ok(layout.ringGap >= 0 && layout.valueGap >= 0 && layout.inside, `${width}: elements overlap or overflow`)
    assert.ok(layout.labelFits, `${width}: label truncated`)
    console.log(`${width}x${height} position layout passed`, layout)
  }
} finally { socket.close() }