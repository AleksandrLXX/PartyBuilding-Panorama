// Check the organization tree's child-node decoration in a disposable browser.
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
  await evaluate(`(async () => { location.hash = '#/organization'; for (let i=0; i<100 && document.querySelectorAll('.tree-unit').length < 4; i++) await new Promise(r => setTimeout(r, 100)); })()`)
  for (const [width, height] of [[1920, 1080], [3840, 2160], [700, 900]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const nodes = await evaluate(`([...document.querySelectorAll('.tree-unit')].map(node => { const s = getComputedStyle(node), label = node.querySelector('b'); return { border: s.borderTopStyle, width: parseFloat(s.borderTopWidth), color: s.borderTopColor, gradient: s.backgroundImage, labelFits: label.scrollWidth <= label.clientWidth + 1 } }))`)
    assert.equal(nodes.length, 4, `${width}: expected four child nodes`)
    for (const node of nodes) {
      assert.equal(node.border, 'solid')
      assert.ok(node.width > 0 && node.color !== 'rgba(0, 0, 0, 0)')
      assert.match(node.gradient, /linear-gradient/)
      assert.equal(node.labelFits, true, `${width}: label truncated`)
    }
    console.log(`${width}x${height}: child-node borders and gradients passed`)
  }
} finally { socket.close() }