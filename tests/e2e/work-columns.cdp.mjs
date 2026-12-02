// Run with a disposable Edge/Chromium page and remote debugging enabled.
import assert from 'node:assert/strict'

const port = process.argv[2] || '9367'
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
  await evaluate(`(async () => { location.hash = '#/work'; for (let i = 0; i < 100 && (!document.querySelector('.general-column') || !document.querySelector('.age-chart-column')); i++) await new Promise(r => setTimeout(r, 100)); })()`)
  for (const [width, height] of [[1366, 768], [1920, 1080], [3840, 2160], [1280, 720], [700, 900]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const result = await evaluate(`(() => {
      const general = [...document.querySelectorAll('.general-column')];
      const age = [...document.querySelectorAll('.age-chart-column')];
      const fits = (child, parent) => { const c = child.getBoundingClientRect(), p = parent.getBoundingClientRect(); return c.left >= p.left - 1 && c.right <= p.right + 1 && c.top >= p.top - 1 && c.bottom <= p.bottom + 1; };
      return {
        unitCount: document.querySelectorAll('.committee-row').length,
        general: general.map(el => ({ label: el.querySelector('span').textContent, value: Number(el.querySelector('b').textContent.replaceAll(',', '')), bar: el.querySelector('i').getBoundingClientRect().height, fits: fits(el, el.closest('.work-panel')) })),
        age: age.map(el => ({ label: el.querySelector('.age-chart-label').textContent, value: Number(el.querySelector('.age-chart-value').textContent.replaceAll(',', '')), bar: parseFloat(el.querySelector('.age-chart-bar').style.height), rect: (() => { const r = el.querySelector('.age-chart-label').getBoundingClientRect(); return { left: r.left, right: r.right } })() })),
        ticks: [...document.querySelectorAll('.age-chart-tick span')].map(el => Number(el.textContent.replaceAll(',', ''))),
        ageFits: fits(document.querySelector('.age-chart'), document.querySelector('.age-chart').closest('.work-panel')) && age.every(el => fits(el.querySelector('.age-chart-label'), el.closest('.work-panel')) && fits(el.querySelector('.age-chart-value'), el.closest('.work-panel'))),
        otherBars: document.querySelectorAll('.work-side-right .work-panel:first-child .work-bar-row').length,
      };
    })()`)
    assert.ok(result.unitCount > 0 && result.general.length === result.unitCount, `${width}: general columns should match units`)
    assert.ok(result.general.every(item => item.label && item.fits && item.bar > 0), `${width}: general columns should be visible inside panel`)
    assert.ok(result.age.length > 0 && result.age.every(item => item.label && Number.isFinite(item.value)), `${width}: age columns should display values and labels`)
    assert.ok(result.ticks.length === 3 && result.ticks[0] === 0 && result.ticks[2] >= Math.max(...result.age.map(item => item.value)), `${width}: age axis should cover data`)
    assert.ok(result.age.every(item => Math.abs(item.bar - item.value / result.ticks[2] * 100) < 0.01), `${width}: age heights should reflect data`)
    assert.ok(result.age.every((item, index) => !index || item.rect.left >= result.age[index - 1].rect.right - .5), `${width}: age labels should not overlap`)
    assert.ok(result.ageFits && result.otherBars === result.unitCount, `${width}: age chart fits and member bars remain unchanged`)
    console.log(`${width}x${height} work columns passed`)
  }
} finally { socket.close() }
process.exit(0)
