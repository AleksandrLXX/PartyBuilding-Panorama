import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('location overrides validate, persist and restore independently', async () => {
  const values = new Map()
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) }
  const listeners = {}
  globalThis.window = { addEventListener: (name, callback) => { listeners[name] = callback } }
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const loc = await server.ssrLoadModule('/src/utils/unitLocations.js')
    const rows = [{ unit_name: '文献中心', longitude: '114.3', latitude: '30.5', source: 'source' }]
    assert.equal(loc.validCoordinates('', '30.5'), false)
    assert.equal(loc.validCoordinates('114.3', 'NaN'), false)
    assert.equal(loc.validCoordinates('0', '30.5'), false)
    assert.equal(loc.validCoordinates('113.0950', '28.2230'), true)
    assert.throws(() => loc.saveLocationOverride('文献中心', { longitude: '', latitude: '30.5' }), /经纬度/)
    loc.saveLocationOverride('文献中心', { longitude: '114.35', latitude: '30.55', address: '测试地址' })
    assert.equal(loc.resolveLocation('文献中心', rows).longitude, 114.35)
    assert.equal(JSON.parse(values.get(loc.LOCATION_KEY)).文献中心.address, '测试地址')
    loc.removeLocationOverride('文献中心')
    assert.equal(loc.resolveLocation('文献中心', rows).longitude, '114.3')
    loc.saveLocationOverride('亚热带所', { longitude: '113.0950', latitude: '28.2230' })
    assert.equal(loc.locationOverrides.亚热带所.latitude, 28.223)
    loc.removeLocationOverride('亚热带所')
    values.set(loc.LOCATION_KEY, JSON.stringify({ '岩土所': { longitude: 114.34, latitude: 30.54, address: '' } }))
    listeners.storage({ key: loc.LOCATION_KEY })
    assert.equal(loc.locationOverrides.岩土所.longitude, 114.34)
  } finally { await server.close(); delete globalThis.localStorage; delete globalThis.window }
})