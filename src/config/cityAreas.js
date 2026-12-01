// Add future cities here with non-overlapping bounds, then add their GeoJSON to mapCities.js.
export const CITY_AREAS = [
  { id: 'wuhan', name: '武汉', english: 'WUHAN', bounds: [113.5, 115.1, 29.8, 31.5] },
  { id: 'changsha', name: '长沙', english: 'CHANGSHA', bounds: [111.8, 114.3, 27.8, 28.7] },
]

export function cityForCoordinates(longitude, latitude) {
  if (longitude == null || latitude == null || !String(longitude).trim() || !String(latitude).trim()) return null
  const lng = Number(longitude), lat = Number(latitude)
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
  return CITY_AREAS.find(({ bounds: [minLng, maxLng, minLat, maxLat] }) => lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat) || null
}