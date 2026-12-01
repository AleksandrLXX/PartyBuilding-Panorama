// Run against a disposable Edge/Chromium tab at /#/settings.
import assert from 'node:assert/strict'

const port = process.argv[2] || '9342'
const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const tab = tabs.find((item) => item.type === 'page' && item.url.includes('/#/'))
assert.ok(tab, 'Open a disposable application tab')
const socket = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})
let id = 0
const pending = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data), request = pending.get(message.id)
  if (!request) return
  pending.delete(message.id)
  message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result)
})
function send(method, params = {}) {
  const requestId = ++id
  return new Promise((resolve, reject) => { pending.set(requestId, { resolve, reject }); socket.send(JSON.stringify({ id: requestId, method, params })) })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
  return result.result.value
}

try {
  await send('Runtime.enable')
  const checks = await evaluate(`(async () => {
    const tick = () => new Promise(resolve => setTimeout(resolve, 100))
    const waitFor = async (test) => { for (let i = 0; i < 120; i++) { if (test()) return; await tick() } throw new Error('Timed out waiting for page/data') }
    const settingsPage = async () => { location.hash = '#/settings'; await waitFor(() => document.querySelector('#debug-mode')); document.querySelectorAll('.settings-tabs button')[4].click(); await tick() }
    const workPage = async () => { location.hash = '#/work'; await waitFor(() => document.querySelector('.geo-pin') && document.querySelector('.committee-row')); await tick() }
    const save = () => document.querySelector('.settings-layout').requestSubmit()
    const toggle = async (value) => { const input = document.querySelector('#debug-mode'); if (input.checked !== value) input.click(); save(); await tick() }
    await settingsPage()
    document.querySelector('.settings-reset').click(); await tick()
    const defaultOff = !document.querySelector('#debug-mode').checked && !localStorage.getItem('partybuilding_settings_v1')
    await workPage()
    const hidden = !document.querySelector('.work-alert') && !document.querySelector('.geo-map-foot button') && !document.querySelector('.work-side-right .work-panel-note') && !document.querySelector('.work-side-left .work-panel-note')
    const metricsOff = [...document.querySelectorAll('.work-center-kpi strong')].map(el => el.textContent)
    await settingsPage(); await toggle(true)
    const savedOn = JSON.parse(localStorage.getItem('partybuilding_settings_v1')).debugMode === true
    await workPage()
    const shown = document.querySelectorAll('.work-alert').length === 3 && !!document.querySelector('.work-side-right .work-panel-note') && !document.querySelector('.work-side-left .work-panel-note') && !document.querySelector('.geo-map-foot')?.textContent.includes('区划底图')
    const missing = document.querySelector('.geo-map-foot button')?.textContent.includes('待定位')
    const metricsOn = [...document.querySelectorAll('.work-center-kpi strong')].map(el => el.textContent)
    const sameMetrics = JSON.stringify(metricsOff) === JSON.stringify(metricsOn)
    await settingsPage()
    const restored = document.querySelector('#debug-mode').checked
    await toggle(false); await workPage()
    const hiddenAgain = !document.querySelector('.work-alert') && !document.querySelector('.geo-map-foot button') && JSON.parse(localStorage.getItem('partybuilding_settings_v1')).debugMode === false
    await settingsPage(); document.querySelector('.settings-reset').click(); await tick()
    const reset = !document.querySelector('#debug-mode').checked && !localStorage.getItem('partybuilding_settings_v1')
    return { defaultOff, hidden, savedOn, shown, missing, sameMetrics, restored, hiddenAgain, reset }
  })()`)
  for (const [name, value] of Object.entries(checks)) assert.equal(value, true, name)
  console.log('Debug mode checks passed:', checks)
} finally { socket.close() }