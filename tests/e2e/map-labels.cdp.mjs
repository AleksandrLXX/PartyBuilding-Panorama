// Check map label separation at 1080p and 4K in a disposable browser tab.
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
  await evaluate(`(async () => {
    location.hash = '#/settings';
    for (let i=0; i<100 && !document.querySelector('#carousel-enabled'); i++) await new Promise(r => setTimeout(r, 100));
    const enabled = document.querySelector('#carousel-enabled'); if (enabled.checked) enabled.click();
    document.querySelector('.settings-layout').requestSubmit();
    await new Promise(r => setTimeout(r, 100)); location.hash = '#/work';
    for (let i=0; i<100 && !document.querySelector('.geo-pin-label'); i++) await new Promise(r => setTimeout(r, 100));
    if (!document.querySelector('.geo-pin-label')) throw Error('Map labels did not load');
  })()`)
  for (const [width, height] of [[1920, 1080], [3840, 2160]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const checks = await evaluate(`(async () => {
      const wait = () => new Promise(r => setTimeout(r, 100));
      location.hash = '#/organization'; for (let i=0; i<100 && document.querySelector('.geo-map-stage'); i++) await wait();
      location.hash = '#/work'; for (let i=0; i<100 && !document.querySelector('.geo-pin-label'); i++) await wait(); await wait();
      const measure = () => {
        const labels = [...document.querySelectorAll('.geo-pin-label')];
        const boxes = labels.map(label => label.getBoundingClientRect());
        const lines = labels.flatMap(label => [...label.querySelectorAll('tspan')].map(line => line.getBoundingClientRect()));
        const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        let labelOverlaps = 0, lineOverlaps = 0;
        for (let i=0; i<boxes.length; i++) for (let j=i+1; j<boxes.length; j++) if (intersects(boxes[i], boxes[j])) labelOverlaps++;
        for (let i=0; i<lines.length; i++) for (let j=i+1; j<lines.length; j++) if (intersects(lines[i], lines[j])) lineOverlaps++;
        return { count: labels.length, lineCount: lines.length, labelOverlaps, lineOverlaps };
      };
      const initial = measure(), stage = document.querySelector('.geo-map-stage'), r = stage.getBoundingClientRect();
      stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: r.x + r.width * .55, clientY: r.y + r.height * .45, bubbles: true, cancelable: true }));
      await new Promise(r => setTimeout(r, 150));
      return { initial, zoomed: measure() };
    })()`)
    for (const [name, result] of Object.entries(checks)) {
      assert.ok(result.count > 0 && result.lineCount > 0, `${width} ${name}: labels missing`)
      assert.equal(result.lineOverlaps, 0, `${width} ${name}: label lines overlap`)
      assert.equal(result.labelOverlaps, 0, `${width} ${name}: labels overlap`)
    }
    console.log(`${width}x${height} label spacing passed`, checks)
  }
} finally { socket.close() }