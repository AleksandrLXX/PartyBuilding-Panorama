// Check the actual unit images in a disposable Edge/Chromium tab.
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
const evaluate = async (expression) => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value }
try {
  await send('Runtime.enable')
  const results = await evaluate(`(async () => {
    const wait = () => new Promise(r => setTimeout(r, 100));
    const until = async (fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await wait(); } throw Error('Timed out waiting for map or image'); };
    location.hash = '#/work'; await until(() => document.querySelector('.geo-pin'));
    const names = ['分院机关', '岩土所', '精测院', '病毒所', '水生所', '植物园', '文献中心', '水生态所'];
    const results = [];
    for (const name of names) {
      const pin = [...document.querySelectorAll('.geo-pin')].find(el => el.getAttribute('aria-label').includes(name));
      if (!pin) throw Error('Missing map pin: ' + name);
      pin.dispatchEvent(new MouseEvent('click', { bubbles: true })); await until(() => document.querySelector('.geo-dialog'));
      if (document.querySelector('.geo-unit-list')) {
        const button = [...document.querySelectorAll('.geo-unit-list button')].find(el => el.textContent.includes(name));
        if (!button) throw Error('Missing unit in cluster: ' + name);
        button.click();
      }
      await until(() => document.querySelector('.geo-unit-logo')?.dataset.unitName === name);
      const image = document.querySelector('.geo-unit-logo'); await until(() => image.complete && image.naturalWidth > 0);
      results.push({ name, src: decodeURIComponent(image.currentSrc), width: image.naturalWidth, text: document.querySelector('.geo-dialog').textContent });
      document.querySelector('.geo-dialog-top button').click(); await until(() => !document.querySelector('.geo-dialog'));
    }
    return results;
  })()`)
  for (const result of results) {
    assert.ok(result.src.includes(`/${result.name}.`), `${result.name}: unexpected image ${result.src}`)
    assert.ok(result.width > 0, `${result.name}: image did not load`)
    assert.ok(!result.text.includes('坐标') && !result.text.includes('地址：'), `${result.name}: location is visible`)
  }
  assert.ok(results.some((result) => result.src.endsWith('.jpeg')), 'A JPEG image should load')
  assert.ok(results.some((result) => result.src.endsWith('.png')), 'A PNG image should load')
  console.log('Unit images loaded:', results.map(({ name, src }) => `${name}: ${src.split('/').pop()}`).join(', '))
} finally { socket.close() }
process.exit(0)