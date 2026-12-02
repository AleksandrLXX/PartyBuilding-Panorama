<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MAP_CITIES } from '@/config/mapCities'
import { cityForCoordinates } from '@/config/cityAreas'
import { resolveLocation, validCoordinates } from '@/utils/unitLocations'
import { settings } from '@/config/settings'

const props = defineProps({ units: { type: Array, default: () => [] }, locations: { type: Array, default: () => [] }, locationError: { type: String, default: '' } })
const logoBase = `${import.meta.env.BASE_URL}unit-logos/`
const logoExtensions = ['png', 'jpg', 'jpeg', 'webp', 'svg']
function unitLogo(unitName, extension = logoExtensions[0]) { return `${logoBase}${encodeURIComponent(unitName)}.${extension}` }
function fallbackLogo(event) {
  const image = event.target
  const stage = Number(image.dataset.logoStage || 0) + 1
  image.dataset.logoStage = stage
  if (stage < logoExtensions.length) image.src = unitLogo(image.dataset.unitName, logoExtensions[stage])
  else if (stage === logoExtensions.length) image.src = `${logoBase}default.webp`
  else if (stage === logoExtensions.length + 1) image.src = `${logoBase}default.svg`
}
const photoBase = `${import.meta.env.BASE_URL}unit-photos/`
const photoExtensions = ['jpg', 'jpeg', 'png', 'webp']
function unitPhoto(unitName, extension = photoExtensions[0]) { return `${photoBase}${encodeURIComponent(unitName)}.${extension}` }
function fallbackPhoto(event) {
  const image = event.target
  const stage = Number(image.dataset.photoStage || 0) + 1
  image.dataset.photoStage = stage
  if (stage < photoExtensions.length) image.src = unitPhoto(image.dataset.unitName, photoExtensions[stage])
  else image.hidden = true
}
const selected = ref(null)
const cluster = ref(null)
const dialog = ref(null)
const mapSvg = ref(null)
const setDialogOpen = inject('setDashboardDialogOpen', () => {})
const setMapInteracting = inject('setDashboardMapInteracting', () => {})
const activePointers = new Set()
let hoveringMap = false
let focusingMap = false
let interactionTimer
const INTERACTION_IDLE_MS = 10000

function pauseForMap() {
  clearTimeout(interactionTimer)
  setMapInteracting(true)
}
function scheduleMapResume() {
  clearTimeout(interactionTimer)
  if (hoveringMap || focusingMap || activePointers.size) return
  interactionTimer = setTimeout(() => setMapInteracting(false), INTERACTION_IDLE_MS)
}
function mapPointerEnter(event) { if (event.pointerType === 'mouse') { hoveringMap = true; pauseForMap() } }
function mapPointerLeave(event) { if (event.pointerType === 'mouse') { hoveringMap = false; scheduleMapResume() } }
function mapPointerDown(event) { activePointers.add(event.pointerId); pauseForMap() }
function mapPointerUp(event) { if (activePointers.delete(event.pointerId)) scheduleMapResume() }
function mapFocusIn() { focusingMap = true; pauseForMap() }
function mapFocusOut(event) { if (!event.currentTarget.contains(event.relatedTarget)) { focusingMap = false; scheduleMapResume() } }
function mapActivity() { pauseForMap(); scheduleMapResume() }
function clearMapInteraction() { activePointers.clear(); hoveringMap = false; focusingMap = false; scheduleMapResume() }
let previousFocus = null
// Reuse the city boundaries for geographical context, but fit the view to the selected district.
const MAP_REGIONS = [
  { id: 'wuchang', cityId: 'wuhan', name: '武昌区' },
  { id: 'hongshan', cityId: 'wuhan', name: '洪山区' },
  { id: 'changsha-county', cityId: 'changsha', name: '长沙县' },
]
function prepareCity(region) {
  const city = MAP_CITIES.find((item) => item.id === region.cityId)
  const focus = city.geojson.features.find((feature) => feature.properties.name === region.name)
  if (!focus) throw new Error(`地图边界缺少${region.name}`)
  const allPoints = focus.geometry.coordinates.flat(Infinity)
  const xs = allPoints.filter((_, index) => index % 2 === 0), ys = allPoints.filter((_, index) => index % 2 === 1)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  // The same approximate projection is applied to district boundaries and pins.
  const xScale = Math.cos((minY + maxY) / 2 * Math.PI / 180)
  const scale = Math.min(570 / ((maxX - minX) * xScale), 430 / (maxY - minY))
  const offsetX = (640 - (maxX - minX) * xScale * scale) / 2, offsetY = (500 - (maxY - minY) * scale) / 2
  // Apply the same oblique projection to boundaries, labels and locations.
  const project = ([lng, lat]) => {
    const x = offsetX + (lng - minX) * xScale * scale, y = offsetY + (maxY - lat) * scale
    return [x + (250 - y) * 0.25, 250 + (y - 250) * 0.68]
  }
  const pathFor = (feature) => {
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    return polygons.map((polygon) => polygon.map((ring) => ring.map((point, index) => `${index ? 'L' : 'M'}${project(point).map((v) => v.toFixed(2)).join(' ')}`).join('') + 'Z').join('')).join('')
  }
  return { ...region, english: city.english, project, districts: city.geojson.features.map((feature) => ({ name: feature.properties.name, focused: feature === focus, path: pathFor(feature), center: project(feature.properties.centroid || feature.properties.center) })) }
}
const cities = MAP_REGIONS.map(prepareCity)
const activeCityId = ref(cities[0].id)
const activeCity = computed(() => cities.find((city) => city.id === activeCityId.value) || cities[0])
const districts = computed(() => activeCity.value.districts)
// Stack solid contours from dark bottom to warm top to form a continuous, crisp side wall.
const sideColors = ['#62171a', '#68191a', '#6e1b1a', '#741d1b', '#7b211c', '#82241d', '#8a2920', '#932e22', '#9c3425', '#a63b29', '#b0432c', '#ba4c31', '#c55636', '#d2633d']
const resolved = computed(() => props.units.map((unit) => ({ ...unit, location: resolveLocation(unit.unit_name, props.locations) })))
const missing = computed(() => resolved.value.filter((unit) => !validCoordinates(unit.location.longitude, unit.location.latitude)))
const cityUnits = computed(() => resolved.value.filter((unit) => cityForCoordinates(unit.location.longitude, unit.location.latitude)?.id === activeCity.value.cityId))
const photoIndex = ref(0)
const photoHovering = ref(false)
watch(activeCityId, () => { photoIndex.value = 0; photoHovering.value = false })
let photoTimer
const previewCities = computed(() => cities.filter((city) => city.id !== activeCityId.value).map((city) => ({
  ...city,
  points: resolved.value.filter((unit) => cityForCoordinates(unit.location.longitude, unit.location.latitude)?.id === city.cityId)
    .map((unit) => city.project([Number(unit.location.longitude), Number(unit.location.latitude)])),
})))
// Start with the entire city visible; clustered institutions can be explored by zooming in.
const defaultView = computed(() => ({ zoom: 1, center: [320, 250] }))
const zoom = ref(1)
const mapCenter = ref([320, 250])
const userAdjusted = ref(false)
function resetView() { zoom.value = defaultView.value.zoom; mapCenter.value = [...defaultView.value.center]; userAdjusted.value = false }
watch(defaultView, () => { if (!userAdjusted.value) resetView() }, { immediate: true })
function switchCity(city) { if (city.id !== activeCityId.value) { userAdjusted.value = false; activeCityId.value = city.id; nextTick(resetView) } }
const mapTransform = computed(() => `translate(320 250) scale(${zoom.value}) translate(${-mapCenter.value[0]} ${-mapCenter.value[1]})`)
// Nearby locations intentionally share a pin: the menu exposes every unit, without inventing geographic offsets.
const clusters = computed(() => {
  const result = []
  for (const unit of cityUnits.value) {
    const [x, y] = activeCity.value.project([Number(unit.location.longitude), Number(unit.location.latitude)])
    let group = result.find((item) => Math.hypot(item.x - x, item.y - y) < 22 / zoom.value)
    if (!group) { group = { x, y, units: [] }; result.push(group) }
    group.units.push(unit)
  }
  return result
})
// Only visible pins enter the keyboard order; the city view retains access to all others.
const visibleClusters = computed(() => clusters.value.filter(({ x, y }) => {
  const screenX = 320 + (x - mapCenter.value[0]) * zoom.value
  const screenY = 250 + (y - mapCenter.value[1]) * zoom.value
  return screenX >= 16 && screenX <= 624 && screenY >= 16 && screenY <= 484
}))
const featuredUnit = computed(() => {
  const units = visibleClusters.value.flatMap((group) => group.units)
  if (!units.length) return null
  const unit = units[photoIndex.value % units.length]
  const [x, y] = activeCity.value.project([Number(unit.location.longitude), Number(unit.location.latitude)])
  const screenX = 320 + (x - mapCenter.value[0]) * zoom.value
  const screenY = 250 + (y - mapCenter.value[1]) * zoom.value
  // Keep the card within the clipped SVG without changing the unit's geographic position.
  const cardX = screenX + 152 <= 588 ? 20 : -152
  const cardY = Math.max(44 - screenY, Math.min(-132, 458 - screenY - 96))
  return { unit, x, y, cardX, cardY }
})
// Keep dense central district names from obscuring the interactive unit markers.
const visibleDistrictLabels = computed(() => districts.value.filter((district) => district.focused &&
  visibleClusters.value.every((group) => Math.hypot(district.center[0] - group.x, district.center[1] - group.y) * zoom.value > 36)))
// Position labels in the unzoomed SVG coordinate space, without moving geographic pins.
const labeledClusters = computed(() => {
  const groups = visibleClusters.value.map((group) => {
    const lines = group.units.slice(0, 4).map((unit) => unit.unit_name)
    if (group.units.length > 4) lines.push(`等 ${group.units.length} 家`)
    return { ...group, lines, screenX: 320 + (group.x - mapCenter.value[0]) * zoom.value, screenY: 250 + (group.y - mapCenter.value[1]) * zoom.value }
  })
  const occupied = groups.map((group) => ({ left: group.screenX - 14, right: group.screenX + (group.units.length > 1 ? 27 : 14), top: group.screenY - 23, bottom: group.screenY + 14 }))
  const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return groups.map((group) => {
    // Reserve room for wider Chinese glyphs, bold text and the outline stroke.
    const width = Math.max(...group.lines.map((line) => Array.from(line).reduce((sum, char) => sum + (char.charCodeAt(0) > 255 ? 10 : 6), 0))) + 8
    const height = group.lines.length * 14 + 4
    const candidates = []
    for (const shift of [0, 20, -20, 40, -40, 60, -60, 80, -80]) {
      for (const side of [1, -1]) {
        const left = group.screenX + (side === 1 ? 17 : -17 - width)
        const top = group.screenY + 2 + shift
        const box = { left, right: left + width, top, bottom: top + height }
        // The SVG is displayed at 1.18× and clipped by the stage.
        const outside = Math.max(0, 52 - box.left) + Math.max(0, box.right - 588) + Math.max(0, 42 - box.top) + Math.max(0, box.bottom - 458)
        const score = occupied.reduce((sum, other) => sum + overlap(box, other), 0) * 10 + outside * 100 + Math.abs(shift) + (side === -1 ? 2 : 0)
        candidates.push({ box, side, shift, score })
      }
    }
    const chosen = candidates.reduce((best, candidate) => candidate.score < best.score ? candidate : best)
    occupied.push(chosen.box)
    return { ...group, labelX: chosen.side === 1 ? 20 : -20, labelY: chosen.box.top - group.screenY + 11, labelAnchor: chosen.side === 1 ? 'start' : 'end' }
  })
})
const offscreenCount = computed(() => clusters.value.reduce((sum, item) => sum + item.units.length, 0) - visibleClusters.value.reduce((sum, item) => sum + item.units.length, 0))
const pointers = new Map()
let gesture = null
let suppressClickUntil = 0
let multiTouch = false
let lastTouchPinAt = -Infinity
const limitZoom = (value) => Math.min(20, Math.max(1, value))
function svgPoint(event) {
  const matrix = mapSvg.value?.getScreenCTM()
  if (!matrix) return null
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return [point.x, point.y]
}
function beginGesture() {
  const points = [...pointers.values()]
  if (!points.length) { gesture = null; return }
  const midpoint = points.length > 1 ? [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2] : points[0]
  gesture = { midpoint, distance: points.length > 1 ? Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) : 0, zoom: zoom.value, center: [...mapCenter.value] }
}
function pointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const point = svgPoint(event)
  if (!point) return
  pointers.set(event.pointerId, point)
  if (pointers.size > 1) multiTouch = true
  // Capture background drags immediately so panning continues outside the stage.
  // Pins keep their own pointer target until movement starts, preserving taps.
  if (!event.target.closest('.geo-pin')) event.currentTarget.setPointerCapture(event.pointerId)
  beginGesture()
}
function pointerMove(event) {
  if (!pointers.has(event.pointerId) || !gesture) return
  const point = svgPoint(event)
  if (!point) return
  pointers.set(event.pointerId, point)
  const points = [...pointers.values()]
  const midpoint = points.length > 1 ? [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2] : points[0]
  const distance = points.length > 1 ? Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) : 0
  if (Math.hypot(midpoint[0] - gesture.midpoint[0], midpoint[1] - gesture.midpoint[1]) < 2 && Math.abs(distance - gesture.distance) < 2) return
  if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId)
  const nextZoom = gesture.distance ? limitZoom(gesture.zoom * distance / gesture.distance) : gesture.zoom
  const anchor = [gesture.center[0] + (gesture.midpoint[0] - 320) / gesture.zoom, gesture.center[1] + (gesture.midpoint[1] - 250) / gesture.zoom]
  zoom.value = nextZoom
  mapCenter.value = [anchor[0] - (midpoint[0] - 320) / nextZoom, anchor[1] - (midpoint[1] - 250) / nextZoom]
  userAdjusted.value = true
  suppressClickUntil = performance.now() + 500
}
function pointerEnd(event) { pointers.delete(event.pointerId); if (!pointers.size) multiTouch = false; beginGesture() }
function suppressDragClick(event) { if (performance.now() < suppressClickUntil) { event.preventDefault(); event.stopPropagation() } }
function wheelZoom(event) {
  const point = svgPoint(event)
  if (!point || !event.deltaY) return
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 500 : 1)
  const nextZoom = limitZoom(zoom.value * Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.002))
  if (nextZoom === zoom.value) return
  const anchor = [mapCenter.value[0] + (point[0] - 320) / zoom.value, mapCenter.value[1] + (point[1] - 250) / zoom.value]
  mapCenter.value = [anchor[0] - (point[0] - 320) / nextZoom, anchor[1] - (point[1] - 250) / nextZoom]
  zoom.value = nextZoom
  userAdjusted.value = true
}
function rememberFocus() { if (!selected.value && !cluster.value) previousFocus = document.activeElement }
function openUnit(unit) { rememberFocus(); cluster.value = null; selected.value = unit }
function openCluster(group) { rememberFocus(); if (group.units.length === 1) openUnit(group.units[0]); else cluster.value = group }
function pinTouchEnd(event, group) {
  if (event.pointerType !== 'touch' || multiTouch || pointers.size !== 1 || performance.now() < suppressClickUntil) return
  lastTouchPinAt = performance.now()
  openCluster(group)
}
function pinClick(event, group) {
  if (event.detail !== 0 && performance.now() - lastTouchPinAt < 700) return
  openCluster(group)
}
function openMissing() { rememberFocus(); cluster.value = { units: missing.value } }
function close() { selected.value = null; cluster.value = null; nextTick(() => previousFocus?.focus?.()) }
function onKey(event) {
  if (!selected.value && !cluster.value) return
  if (event.key === 'Escape') { close(); return }
  if (event.key === 'Tab' && dialog.value) {
    const buttons = [...dialog.value.querySelectorAll('button:not(:disabled)')]
    if (!buttons.length) return
    if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1).focus() }
    else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0].focus() }
  }
}
watch(() => Boolean(selected.value || cluster.value), (open) => {
  setDialogOpen(open)
  if (open) nextTick(() => dialog.value?.querySelector('button')?.focus())
})
onMounted(() => {
  photoTimer = setInterval(() => { if (!photoHovering.value && !activePointers.size && !focusingMap && !selected.value && !cluster.value) photoIndex.value++ }, 12000)
  window.addEventListener('keydown', onKey)
  window.addEventListener('pointerup', mapPointerUp)
  window.addEventListener('pointercancel', mapPointerUp)
  window.addEventListener('blur', clearMapInteraction)
})
onBeforeUnmount(() => {
  clearInterval(photoTimer)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('pointerup', mapPointerUp)
  window.removeEventListener('pointercancel', mapPointerUp)
  window.removeEventListener('blur', clearMapInteraction)
  clearTimeout(interactionTimer)
  setDialogOpen(false)
  setMapInteracting(false)
})
</script>

<template>
  <div class="geo-map" @pointerenter="mapPointerEnter" @pointerleave="mapPointerLeave" @pointerdown="mapPointerDown" @wheel="mapActivity" @focusin="mapFocusIn" @focusout="mapFocusOut" @keydown="mapActivity" @click="mapActivity">
    <div class="geo-map-heading"><span>{{ activeCity.name }} · 基层党委分布</span><small>滚轮 / 双指缩放 · 拖动地图 · 点击点位查看详情</small></div>
    <div class="geo-map-stage" @wheel.prevent="wheelZoom" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerEnd" @pointercancel="pointerEnd" @lostpointercapture="pointerEnd" @click.capture="suppressDragClick">
    <div class="geo-radar" aria-hidden="true"><i></i></div>
    <svg ref="mapSvg" viewBox="0 0 640 500" class="geo-map-svg" role="group" :aria-label="`${activeCity.name}基层党委单位位置地图`">
      <defs>
        <linearGradient id="geoLand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe39a"/><stop offset=".55" stop-color="#ffc75c"/><stop offset="1" stop-color="#ed923a"/></linearGradient>
      </defs>
      <g :transform="mapTransform">
      <path v-for="district in districts.filter(item => !item.focused)" :key="district.name" :d="district.path" class="geo-district geo-district-context" fill-rule="evenodd" vector-effect="non-scaling-stroke" />
      <g v-for="(color, index) in sideColors" :key="`depth-${index}`" class="geo-depth" :transform="`translate(0 ${(sideColors.length - index) * 1.5 / zoom})`" :fill="color" :stroke="color" :stroke-width="2 / zoom" aria-hidden="true"><path v-for="district in districts.filter(item => item.focused)" :key="district.name" :d="district.path" fill-rule="evenodd"/></g>
      <path v-for="district in districts.filter(item => item.focused)" :key="district.name" :d="district.path" class="geo-district geo-district-focus" fill-rule="evenodd" vector-effect="non-scaling-stroke" />
      <text v-for="district in visibleDistrictLabels" :key="district.name + '-label'" :transform="`translate(${district.center[0]} ${district.center[1]}) scale(${1 / zoom})`" class="geo-district-label" font-size="8">{{ district.name }}</text>
      <g v-for="(group, index) in labeledClusters" :key="index" class="geo-pin" :transform="`translate(${group.x} ${group.y}) scale(${1 / zoom})`" role="button" tabindex="0" :aria-label="`查看${group.units.map(unit => unit.unit_name).join('、')}，共${group.units.length}个单位`" @pointerup="pinTouchEnd($event, group)" @click="pinClick($event, group)" @keydown.enter.prevent="openCluster(group)" @keydown.space.prevent="openCluster(group)">
        <circle class="geo-pin-hit" r="18"/><ellipse class="geo-pin-platform" rx="24" ry="13"/><ellipse class="geo-pin-orbit" rx="17" ry="9"/><ellipse class="geo-pin-orbit geo-pin-orbit-inner" rx="12" ry="6"/><circle class="geo-pin-pulse" r="15"/><circle class="geo-pin-halo" r="11"/><circle class="geo-pin-dot" r="6"/><text v-if="group.units.length > 1" x="12" y="-9" class="geo-pin-count" font-size="12">{{ group.units.length }}</text>
        <text class="geo-pin-label" :x="group.labelX" :y="group.labelY" :text-anchor="group.labelAnchor" font-size="9"><tspan v-for="(line, lineIndex) in group.lines" :key="lineIndex" :x="group.labelX" :dy="lineIndex ? 14 : 0">{{ line }}</tspan></text>
      </g>
      <g v-if="featuredUnit" :transform="`translate(${featuredUnit.x} ${featuredUnit.y}) scale(${1 / zoom})`" class="geo-feature" aria-label="单位党建风采">
        <path class="geo-feature-pole" :d="`M0 -8 V${featuredUnit.cardY + 96} H${featuredUnit.cardX < 0 ? featuredUnit.cardX + 132 : featuredUnit.cardX}`"/>
        <foreignObject :x="featuredUnit.cardX" :y="featuredUnit.cardY" width="132" height="96">
          <button xmlns="http://www.w3.org/1999/xhtml" :key="featuredUnit.unit.unit_name" class="geo-photo-card" type="button" :aria-label="`查看${featuredUnit.unit.unit_name}详情`" @pointerenter="photoHovering = true" @pointerleave="photoHovering = false" @pointerdown.stop @click.stop="openUnit(featuredUnit.unit)">
            <span class="geo-photo-image"><span class="geo-photo-placeholder" style="font-size: 10px">党建风采<br><small style="font-size: 8px">照片待补充</small></span><img :src="unitPhoto(featuredUnit.unit.unit_name)" :data-unit-name="featuredUnit.unit.unit_name" alt="" @error="fallbackPhoto"></span>
            <span class="geo-photo-caption"><b style="font-size: 10px">{{ featuredUnit.unit.unit_name }}</b><small style="font-size: 8px">党建风采</small></span>
          </button>
        </foreignObject>
      </g>
      </g>
    </svg>
    </div>
    <div v-if="previewCities.length" class="geo-city-previews" aria-label="切换区域地图">
      <button v-for="city in previewCities" :key="city.id" class="geo-city-preview" type="button" :aria-label="`切换至${city.name}地图`" @click="switchCity(city)">
        <span>{{ city.name }} <small>点击切换</small></span>
        <svg viewBox="0 0 640 500" aria-hidden="true"><path v-for="district in city.districts.filter(item => !item.focused)" :key="district.name" :d="district.path" class="preview-context" fill-rule="evenodd"/><path v-for="district in city.districts.filter(item => item.focused)" :key="district.name" :d="district.path" class="preview-focus" fill-rule="evenodd"/><circle v-for="(point, index) in city.points" :key="index" :cx="point[0]" :cy="point[1]" r="10"/></svg>
      </button>
    </div>
    <div v-if="offscreenCount" class="geo-map-outside">{{ offscreenCount }} 个单位在视野外，可拖动或缩小地图查看</div>
    <div v-if="settings.debugMode && missing.length" class="geo-map-foot"><button type="button" @click="openMissing">待定位 {{ missing.length }} 家</button></div>
    <div v-if="locationError" class="geo-map-warning" role="status">位置数据加载失败，可在设置中手动调整。</div>

    <Teleport to="body">
      <div v-if="cluster || selected" class="geo-dialog-backdrop" @click.self="close">
        <section ref="dialog" class="geo-dialog" role="dialog" aria-modal="true" :aria-label="selected ? `${selected.unit_name}详情` : '单位列表'">
          <div class="geo-dialog-top"><div class="geo-dialog-heading"><img v-if="selected" :key="selected.unit_name" class="geo-unit-logo" :src="unitLogo(selected.unit_name)" :data-unit-name="selected.unit_name" alt="" @error="fallbackLogo"><div><small>PARTY ORGANIZATION · {{ activeCity.english }}</small><h2>{{ selected ? selected.unit_name : '选择单位' }}</h2></div></div><button type="button" aria-label="关闭弹窗" @click="close">×</button></div>
          <template v-if="selected">
            <p class="geo-full-name">{{ selected.location.full_name || selected.unit_name }}</p>
            <div class="geo-detail-grid">
              <div><span>成立时间</span><strong>{{ selected.established_on || '—' }}</strong></div>
              <div><span>党委委员</span><strong>{{ selected.committee_member_count || '—' }} 人</strong></div>
              <div><span>纪委委员</span><strong>{{ selected.discipline_member_count || '—' }} 人</strong></div>
              <div><span>党总支</span><strong>{{ selected.party_general_branch_count ?? '—' }} 个</strong></div>
              <div><span>党支部</span><strong>{{ selected.party_branch_count ?? '—' }} 个</strong></div>
              <div><span>党员</span><strong>{{ selected.party_member_count ?? '—' }} 人</strong></div>
            </div>
          </template>
          <template v-else>
            <p class="geo-full-name">相近点位或暂无坐标的单位，请选择查看详情。</p>
            <div class="geo-unit-list"><button v-for="unit in cluster.units" :key="unit.unit_name" type="button" @click="openUnit(unit)"><span>✦ &nbsp;{{ unit.unit_name }}</span><span>查看详情 →</span></button></div>
          </template>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.geo-map { position: relative; display: flex; flex-direction: column; min-height: 0; height: 100%; color: #ffe4ba; }
.geo-map-heading { position: absolute; z-index: 2; top: 2%; left: 1%; display: flex; flex-direction: column; gap: 4px; color: #ffda92; font-size: 13px; letter-spacing: 1px; pointer-events: none; }
.geo-map-heading small { color: #d7a185; font-size: 10px; letter-spacing: 0; }
.geo-map-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; touch-action: none; cursor: grab; user-select: none; background: url('/design-theme/prototype/orbit.png') center / 90% 90% no-repeat, url('/design-theme/prototype/base.png') center bottom / 80% auto no-repeat, radial-gradient(ellipse at 54% 46%, rgba(201, 60, 33, .18), transparent 58%); }
.geo-map-stage:active { cursor: grabbing; }
.geo-radar { position: absolute; inset: 5%; overflow: hidden; pointer-events: none; background: repeating-linear-gradient(0deg, transparent 0 31px, rgba(255, 202, 139, .04) 32px), repeating-linear-gradient(90deg, transparent 0 31px, rgba(255, 202, 139, .04) 32px); }
.geo-radar::before, .geo-radar::after { position: absolute; inset: 14%; border: 1px dashed rgba(255, 209, 146, .2); border-radius: 50%; content: ''; }
.geo-radar::after { inset: 28%; border-style: solid; border-color: rgba(255, 209, 146, .12); }
.geo-radar i { position: absolute; inset: 8%; border-radius: 50%; background: conic-gradient(from 220deg, transparent 0 75%, rgba(255, 198, 129, .16) 99%, transparent 100%); animation: geo-scan 18s linear infinite; }
.geo-map-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; transform: scale(1.18); transform-origin: center; }
.geo-depth { stroke-linejoin: round; pointer-events: none; }
.geo-district { stroke-linejoin: round; pointer-events: none; }
.geo-district-context { fill: rgba(139, 34, 24, .12); stroke: rgba(255, 190, 96, .24); stroke-width: .8; }
.geo-district-focus { fill: url(#geoLand); stroke: #ffe3a2; stroke-width: 1.5; filter: drop-shadow(0 0 8px rgba(255, 183, 70, .35)); }
.geo-district-label { fill: #fff5d8; font-weight: bold; text-anchor: middle; pointer-events: none; paint-order: stroke; stroke: #a54b27; stroke-width: 2; stroke-linejoin: round; }
.geo-pin { cursor: pointer; outline: none; }
.geo-pin-hit { fill: transparent; }
.geo-pin-platform { fill: rgba(255, 194, 110, .1); stroke: rgba(255, 211, 147, .4); stroke-width: .8; pointer-events: none; }
.geo-pin-orbit { fill: none; stroke: #ffd397; stroke-width: 1; stroke-dasharray: 16 4 5 4; pointer-events: none; }
.geo-pin-orbit-inner { stroke: #fff1cd; stroke-width: 1.2; stroke-dasharray: 10 3; }
.geo-pin-pulse { fill: none; stroke: #ffd08a; stroke-width: 1; opacity: .6; transform-box: fill-box; transform-origin: center; animation: geo-pulse 2.8s ease-out infinite; pointer-events: none; }
.geo-pin-halo { fill: rgba(255, 220, 131, .25); stroke: #ffd578; stroke-width: 1; }
.geo-pin-dot { fill: #fff3b7; stroke: #ad371f; stroke-width: 2; }
.geo-pin:focus .geo-pin-halo { stroke: white; stroke-width: 3; }
.geo-pin-count { fill: #fff4cd; font-family: var(--dashboard-font); font-weight: bold; paint-order: stroke; stroke: #8d191b; stroke-width: 4; }
.geo-pin-label { fill: #fff3d4; font-family: var(--dashboard-font); paint-order: stroke; stroke: #74201c; stroke-width: 3; stroke-linejoin: round; pointer-events: none; }
.geo-feature-pole { fill: none; stroke: #ffda9d; stroke-width: 1.2; pointer-events: none; }
.geo-photo-card { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; padding: 3px; border: 1px solid #e6b170; background: #591314; color: #ffe8c2; cursor: pointer; text-align: left; }
.geo-photo-card:hover, .geo-photo-card:focus-visible { border-color: #fff0c2; outline: 1px solid #ffe2a1; outline-offset: 2px; }
.geo-photo-image { position: relative; display: grid; flex: 1; min-height: 0; width: 100%; place-items: center; overflow: hidden; background: linear-gradient(135deg, #a23c2b, #5f171a); }
.geo-photo-image img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.geo-photo-image img[hidden] { display: none; }
.geo-photo-placeholder { color: #ffddaa; font-size: 11px; text-align: center; line-height: 1.5; }
.geo-photo-placeholder small { font-size: 9px; color: #d7a480; }
.geo-photo-caption { display: flex; align-items: center; justify-content: space-between; gap: 3px; padding: 4px 2px 2px; }
.geo-photo-caption b { overflow: hidden; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.geo-photo-caption small { flex: none; font-size: 8px; color: #dcb08b; }
.geo-map-outside { position: absolute; z-index: 1; bottom: 11%; left: 2%; padding: 4px 7px; color: #f1c79f; background: rgba(88, 14, 17, .86); font-size: 10px; pointer-events: none; }
.geo-map-foot { display: flex; justify-content: flex-end; align-items: center; gap: 5px; font-size: 9px; color: #dca78b; }
.geo-map-foot button { border: 1px solid #e6a959; padding: 5px 8px; background: #8f231d; color: #ffe3b0; cursor: pointer; white-space: nowrap; }
.geo-map-warning { color: #ffe1a0; font-size: 10px; }
.geo-city-previews { position: absolute; z-index: 3; left: 2%; bottom: 3%; display: flex; gap: 6px; max-width: 90%; overflow-x: auto; }
.geo-city-preview { display: flex; flex: 0 0 126px; flex-direction: column; width: 126px; height: 126px; padding: 6px; border: 1px solid #e8b565; border-radius: 4px; background: rgba(91, 23, 19, .93); color: #ffe6bf; cursor: pointer; text-align: left; box-shadow: 0 3px 14px rgba(39, 3, 5, .35); }
.geo-city-preview:hover, .geo-city-preview:focus-visible { border-color: #fff1bb; outline: 2px solid #ffcf79; outline-offset: 1px; }
.geo-city-preview span { display: flex; justify-content: space-between; font-size: 11px; font-weight: bold; }
.geo-city-preview small { color: #e8bd91; font-size: 9px; font-weight: normal; }
.geo-city-preview svg { flex: 1; width: 100%; min-height: 0; }
.geo-city-preview .preview-context { fill: rgba(143, 49, 29, .3); stroke: rgba(243, 192, 121, .25); stroke-width: 2; }
.geo-city-preview .preview-focus { fill: #ffc966; stroke: #ffe2a2; stroke-width: 3; }
.geo-city-preview circle { fill: #fff3b7; stroke: #a52e20; stroke-width: 5; }
.geo-dialog-backdrop { position: fixed; z-index: 1000; inset: 0; display: grid; place-items: center; padding: 20px; background: rgba(28, 4, 6, .75); }
.geo-dialog { width: min(520px, 100%); max-height: 85vh; overflow: auto; padding: 24px; border: 1px solid #e8b565; border-radius: 6px; background: linear-gradient(135deg, #8b2020, #4f1016); color: #ffe5c0; box-shadow: 0 20px 70px #240204; }
.geo-dialog-top { display: flex; align-items: start; justify-content: space-between; gap: 20px; padding-bottom: 14px; border-bottom: 1px solid #bd784c; }
.geo-dialog-heading { display: flex; align-items: flex-end; min-width: 0; gap: 14px; }
.geo-unit-logo { flex: 0 0 56px; width: 56px; height: 56px; padding: 4px; border: 1px solid rgba(255, 215, 149, .55); border-radius: 8px; background: #fff7e8; object-fit: contain; }
.geo-dialog-top small { color: #d9a77c; font-size: 10px; letter-spacing: 1px; }
.geo-dialog-top h2 { margin: 6px 0 0; font-size: 23px; color: #fff0cf; }
.geo-dialog-top button { border: 1px solid #c78859; background: transparent; color: #ffe2b1; width: 36px; height: 36px; cursor: pointer; font-size: 25px; }
.geo-full-name { margin: 15px 0; color: #edbe97; font-size: 13px; }
.geo-detail-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.geo-detail-grid div { display: flex; flex-direction: column; gap: 7px; padding: 12px; background: rgba(255, 196, 99, .08); }
.geo-detail-grid span { color: #d8aa8a; font-size: 11px; }.geo-detail-grid strong { font-size: 15px; color: #ffe3a3; }
.geo-unit-list { display: grid; gap: 8px; }.geo-unit-list button { display: flex; justify-content: space-between; padding: 12px; border: 1px solid #bb7149; background: #71191b; color: #ffe0af; cursor: pointer; text-align: left; }.geo-unit-list button:hover { background: #a23828; }
@keyframes geo-scan { to { transform: rotate(360deg); } }
@keyframes geo-pulse { 0% { opacity: .65; transform: scale(.7); } 80%, 100% { opacity: 0; transform: scale(1.65); } }
@media (prefers-reduced-motion: reduce) { .geo-radar i, .geo-pin-pulse { animation: none; } }
</style>