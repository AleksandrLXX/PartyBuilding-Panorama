import { reactive, readonly } from 'vue'

export const LOCATION_KEY = 'partybuilding_unit_locations_v1'

export function validCoordinates(longitude, latitude) {
  if (longitude === '' || longitude == null || latitude === '' || latitude == null || !String(longitude).trim() || !String(latitude).trim()) return false
  const lng = Number(longitude)
  const lat = Number(latitude)
  return Number.isFinite(lng) && Number.isFinite(lat) && lng >= 113.5 && lng <= 115.1 && lat >= 29.8 && lat <= 31.5
}

function readOverrides() {
  try {
    const data = JSON.parse(localStorage.getItem(LOCATION_KEY) || '{}')
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    return Object.fromEntries(Object.entries(data).filter(([name, value]) => name && value && validCoordinates(value.longitude, value.latitude)))
  } catch { return {} }
}

const state = reactive(readOverrides())
export const locationOverrides = readonly(state)

function replaceState(value) {
  Object.keys(state).forEach((key) => delete state[key])
  Object.assign(state, value)
}

export function saveLocationOverride(unitName, value) {
  const name = String(unitName || '').trim()
  if (!name || !validCoordinates(value.longitude, value.latitude)) throw new Error('请输入武汉范围内有效的 WGS84 经纬度。')
  const next = { ...readOverrides(), [name]: { longitude: Number(value.longitude), latitude: Number(value.latitude), address: String(value.address || '').trim() } }
  try { localStorage.setItem(LOCATION_KEY, JSON.stringify(next)) } catch { throw new Error('无法保存位置，请检查浏览器本地存储。') }
  replaceState(next)
}

export function removeLocationOverride(unitName) {
  const next = readOverrides()
  delete next[unitName]
  try { localStorage.setItem(LOCATION_KEY, JSON.stringify(next)) } catch { throw new Error('无法恢复数据源位置，请检查浏览器本地存储。') }
  replaceState(next)
}

export function resolveLocation(unitName, rows) {
  const base = rows.find((row) => row.unit_name === unitName) || {}
  const override = locationOverrides[unitName]
  return override ? { ...base, ...override, source: '本机手动调整', status: '手动调整，请核实', overridden: true } : base
}

if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (event.key === LOCATION_KEY || event.key === null) replaceState(readOverrides())
})