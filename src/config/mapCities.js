import wuhan from '@datapool/wuhan.geojson'
import changsha from '@datapool/changsha.geojson'
import { CITY_AREAS } from './cityAreas'

const cityMaps = { wuhan, changsha }
export const MAP_CITIES = CITY_AREAS.map((city) => ({ ...city, geojson: cityMaps[city.id] }))