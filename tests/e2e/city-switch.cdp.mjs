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
  for (const [width, height] of [[1920, 1080], [3840, 2160]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const result = await evaluate(`(async () => {
      const wait = () => new Promise(r => setTimeout(r, 100));
      const until = async (fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await wait(); } throw Error('Timed out waiting for map state'); };
      location.hash = '#/organization'; await until(() => !document.querySelector('.geo-map-stage'));
      location.hash = '#/work'; await until(() => document.querySelector('[aria-label="切换至长沙县地图"]'));
      await until(() => document.querySelector('[aria-label="切换至长沙县地图"] circle'));
      const focusCount = document.querySelectorAll('.geo-district-focus').length;
      const contextCount = document.querySelectorAll('.geo-district-context').length;
      document.querySelector('[aria-label="切换至洪山区地图"]').click();
      await until(() => document.querySelector('.geo-map-heading').textContent.includes('洪山区'));
      const hongshan = !!document.querySelector('.geo-district-focus') && !!document.querySelector('[aria-label="切换至武昌区地图"]');
      const preview = document.querySelector('[aria-label="切换至长沙县地图"]');
      const marker = !!preview.querySelector('circle'); preview.click();
      await until(() => document.querySelector('[aria-label="切换至武昌区地图"]') && document.querySelector('.geo-map-heading').textContent.includes('长沙县'));
      const pin = [...document.querySelectorAll('.geo-pin')].find(el => el.getAttribute('aria-label').includes('亚热带所'));
      if (!pin) throw Error('Changsha unit is missing');
      pin.dispatchEvent(new MouseEvent('click', { bubbles: true })); await until(() => document.querySelector('.geo-unit-logo')?.naturalWidth > 0);
      const logo = document.querySelector('.geo-unit-logo').getBoundingClientRect();
      const title = document.querySelector('.geo-dialog-top h2').getBoundingClientRect();
      const dialogName = document.querySelector('.geo-dialog-top h2').textContent;
      const subtitle = document.querySelector('.geo-dialog-top small').textContent;
      document.querySelector('.geo-dialog-top button').click();
      document.querySelector('[aria-label="切换至武昌区地图"]').click();
      await until(() => document.querySelector('.geo-map-heading').textContent.includes('武昌区') && document.querySelector('[aria-label="切换至长沙县地图"]'));
      return { marker, focusCount, contextCount, hongshan, dialogName, subtitle, difference: Math.abs(logo.bottom - title.bottom), returned: !!document.querySelector('.geo-pin') };
    })()`)
    assert.equal(result.marker, true, 'preview should show Changsha location')
    assert.equal(result.focusCount, 1, 'only one district should be highlighted')
    assert.ok(result.contextCount > 0, 'surrounding districts should remain subdued')
    assert.equal(result.hongshan, true, 'Hongshan preview switches the map')
    assert.equal(result.dialogName, '亚热带所')
    assert.ok(result.subtitle.includes('CHANGSHA'))
    assert.ok(result.difference <= 1, `logo and title bottom edges differ by ${result.difference}px`)
    assert.equal(result.returned, true, 'Wuhan pins should return')
    console.log(`${width}x${height} city switch and logo alignment passed`, result)
  }
} finally { socket.close() }
process.exit(0)