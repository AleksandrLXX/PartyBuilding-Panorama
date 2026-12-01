<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import wuhan from '@datapool/wuhan.geojson'
import { resolveLocation, validCoordinates } from '@/utils/unitLocations'
import { settings } from '@/config/settings'

const props = defineProps({ units: { type: Array, default: () => [] }, locations: { type: Array, default: () => [] }, locationError: { type: String, default: '' } })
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
const allPoints = wuhan.features.flatMap((feature) => feature.geometry.coordinates.flat(3))
const xs = allPoints.filter((_, index) => index % 2 === 0)
const ys = allPoints.filter((_, index) => index % 2 === 1)
const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
// Approximate equirectangular projection; the same transform is used for polygons and pins.
const xScale = Math.cos(30.6 * Math.PI / 180)
const scale = Math.min(570 / ((maxX - minX) * xScale), 430 / (maxY - minY))
const offsetX = (640 - (maxX - minX) * xScale * scale) / 2
const offsetY = (500 - (maxY - minY) * scale) / 2
function project([lng, lat]) { return [offsetX + (lng - minX) * xScale * scale, offsetY + (maxY - lat) * scale] }
function pathFor(feature) {
  const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates
  return polygons.map((polygon) => polygon.map((ring) => ring.map((point, index) => `${index ? 'L' : 'M'}${project(point).map((v) => v.toFixed(2)).join(' ')}`).join('') + 'Z').join('')).join('')
}
const districts = wuhan.features.map((feature) => ({ name: feature.properties.name, path: pathFor(feature), center: project(feature.properties.centroid || feature.properties.center) }))
const resolved = computed(() => props.units.map((unit) => ({ ...unit, location: resolveLocation(unit.unit_name, props.locations) })))
const missing = computed(() => resolved.value.filter((unit) => !validCoordinates(unit.location.longitude, unit.location.latitude)))
const defaultView = computed(() => {
  const points = resolved.value.filter((unit) => validCoordinates(unit.location.longitude, unit.location.latitude))
    .map((unit) => project([Number(unit.location.longitude), Number(unit.location.latitude)]))
  if (!points.length) return { zoom: 1, center: [320, 250] }
  const x = points.map((point) => point[0]), y = points.map((point) => point[1])
  const left = Math.min(...x), right = Math.max(...x), top = Math.min(...y), bottom = Math.max(...y)
  return { zoom: Math.min(7, Math.max(1, Math.min(450 / Math.max(right - left, 1), 300 / Math.max(bottom - top, 1)))), center: [(left + right) / 2, (top + bottom) / 2] }
})
const zoom = ref(1)
const mapCenter = ref([320, 250])
const userAdjusted = ref(false)
function resetView() { zoom.value = defaultView.value.zoom; mapCenter.value = [...defaultView.value.center]; userAdjusted.value = false }
watch(defaultView, () => { if (!userAdjusted.value) resetView() }, { immediate: true })
const mapTransform = computed(() => `translate(320 250) scale(${zoom.value}) translate(${-mapCenter.value[0]} ${-mapCenter.value[1]})`)
// Nearby locations intentionally share a pin: the menu exposes every unit, without inventing geographic offsets.
const clusters = computed(() => {
  const result = []
  for (const unit of resolved.value) {
    if (!validCoordinates(unit.location.longitude, unit.location.latitude)) continue
    const [x, y] = project([Number(unit.location.longitude), Number(unit.location.latitude)])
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
function pointerEnd(event) { pointers.delete(event.pointerId); beginGesture() }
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
  window.addEventListener('keydown', onKey)
  window.addEventListener('pointerup', mapPointerUp)
  window.addEventListener('pointercancel', mapPointerUp)
  window.addEventListener('blur', clearMapInteraction)
})
onBeforeUnmount(() => {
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
    <div class="geo-map-heading"><span>武汉市 · 基层党委分布</span><small>滚轮 / 双指缩放 · 拖动地图 · 点击点位查看详情</small></div>
    <div class="geo-map-stage" @wheel.prevent="wheelZoom" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerEnd" @pointercancel="pointerEnd" @lostpointercapture="pointerEnd" @click.capture="suppressDragClick">
    <svg ref="mapSvg" viewBox="0 0 640 500" class="geo-map-svg" role="group" aria-label="武汉市基层党委单位位置地图">
      <defs>
        <linearGradient id="geoLand" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eaa15b" stop-opacity=".45"/><stop offset="1" stop-color="#b52c25" stop-opacity=".3"/></linearGradient>
        <filter id="geoGlow"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <g :transform="mapTransform">
      <path v-for="district in districts" :key="district.name" :d="district.path" class="geo-district" fill-rule="evenodd" vector-effect="non-scaling-stroke" />
      <text v-for="district in districts" :key="district.name + '-label'" :transform="`translate(${district.center[0]} ${district.center[1]}) scale(${1 / zoom})`" class="geo-district-label" font-size="8">{{ district.name }}</text>
      <g v-for="(group, index) in labeledClusters" :key="index" class="geo-pin" :transform="`translate(${group.x} ${group.y}) scale(${1 / zoom})`" role="button" tabindex="0" :aria-label="`查看${group.units.map(unit => unit.unit_name).join('、')}，共${group.units.length}个单位`" @click="openCluster(group)" @keydown.enter.prevent="openCluster(group)" @keydown.space.prevent="openCluster(group)">
        <circle class="geo-pin-hit" r="18"/><circle class="geo-pin-halo" r="11"/><circle class="geo-pin-dot" r="6"/><text v-if="group.units.length > 1" x="12" y="-9" class="geo-pin-count" font-size="12">{{ group.units.length }}</text>
        <text class="geo-pin-label" :x="group.labelX" :y="group.labelY" :text-anchor="group.labelAnchor" font-size="9"><tspan v-for="(line, lineIndex) in group.lines" :key="lineIndex" :x="group.labelX" :dy="lineIndex ? 14 : 0">{{ line }}</tspan></text>
      </g>
      </g>
    </svg>
    </div>
    <div v-if="offscreenCount" class="geo-map-outside">{{ offscreenCount }} 个单位在视野外，可拖动或缩小地图查看</div>
    <div v-if="settings.debugMode && missing.length" class="geo-map-foot"><button type="button" @click="openMissing">待定位 {{ missing.length }} 家</button></div>
    <div v-if="locationError" class="geo-map-warning" role="status">位置数据加载失败，可在设置中手动调整。</div>

    <Teleport to="body">
      <div v-if="cluster || selected" class="geo-dialog-backdrop" @click.self="close">
        <section ref="dialog" class="geo-dialog" role="dialog" aria-modal="true" :aria-label="selected ? `${selected.unit_name}详情` : '单位列表'">
          <div class="geo-dialog-top"><div><small>PARTY ORGANIZATION · WUHAN</small><h2>{{ selected ? selected.unit_name : '选择单位' }}</h2></div><button type="button" aria-label="关闭弹窗" @click="close">×</button></div>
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
            <div class="geo-detail-address"><p>地址：{{ selected.location.address || (settings.debugMode ? '待核实' : '—') }}</p><p>坐标（WGS84）：{{ validCoordinates(selected.location.longitude, selected.location.latitude) ? `${selected.location.longitude}, ${selected.location.latitude}` : (settings.debugMode ? '待定位' : '—') }}</p><p v-if="settings.debugMode">来源：{{ selected.location.source || '待核实' }} · {{ selected.location.status || '待核实' }}</p></div>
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
.geo-map-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; touch-action: none; cursor: grab; }
.geo-map-stage:active { cursor: grabbing; }
.geo-map-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; transform: scale(1.18); transform-origin: center; filter: drop-shadow(0 0 12px rgba(255, 169, 60, .3)); }
.geo-district { fill: url(#geoLand); stroke: #f5c377; stroke-width: 1.1; }
.geo-district-label { fill: #ffe6bc; opacity: .8; text-anchor: middle; pointer-events: none; }
.geo-pin { cursor: pointer; outline: none; }
.geo-pin-hit { fill: transparent; }
.geo-pin-halo { fill: rgba(255, 220, 131, .25); stroke: #ffd578; stroke-width: 1; }
.geo-pin-dot { fill: #fff3b7; stroke: #ad371f; stroke-width: 2; filter: url(#geoGlow); }
.geo-pin:focus .geo-pin-halo { stroke: white; stroke-width: 3; }
.geo-pin-count { fill: #fff4cd; font-family: var(--dashboard-font); font-weight: bold; paint-order: stroke; stroke: #8d191b; stroke-width: 4; }
.geo-pin-label { fill: #fff3d4; font-family: var(--dashboard-font); paint-order: stroke; stroke: #74201c; stroke-width: 3; stroke-linejoin: round; pointer-events: none; }
.geo-map-outside { position: absolute; z-index: 1; bottom: 11%; left: 2%; padding: 4px 7px; color: #f1c79f; background: rgba(88, 14, 17, .86); font-size: 10px; pointer-events: none; }
.geo-map-foot { display: flex; justify-content: flex-end; align-items: center; gap: 5px; font-size: 9px; color: #dca78b; }
.geo-map-foot button { border: 1px solid #e6a959; padding: 5px 8px; background: #8f231d; color: #ffe3b0; cursor: pointer; white-space: nowrap; }
.geo-map-warning { color: #ffe1a0; font-size: 10px; }
.geo-dialog-backdrop { position: fixed; z-index: 1000; inset: 0; display: grid; place-items: center; padding: 20px; background: rgba(28, 4, 6, .75); }
.geo-dialog { width: min(520px, 100%); max-height: 85vh; overflow: auto; padding: 24px; border: 1px solid #e8b565; border-radius: 6px; background: linear-gradient(135deg, #8b2020, #4f1016); color: #ffe5c0; box-shadow: 0 20px 70px #240204; }
.geo-dialog-top { display: flex; align-items: start; justify-content: space-between; gap: 20px; padding-bottom: 14px; border-bottom: 1px solid #bd784c; }
.geo-dialog-top small { color: #d9a77c; font: 10px monospace; letter-spacing: 1px; }
.geo-dialog-top h2 { margin: 6px 0 0; font-size: 23px; color: #fff0cf; }
.geo-dialog-top button { border: 1px solid #c78859; background: transparent; color: #ffe2b1; width: 36px; height: 36px; cursor: pointer; font-size: 25px; }
.geo-full-name { margin: 15px 0; color: #edbe97; font-size: 13px; }
.geo-detail-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.geo-detail-grid div { display: flex; flex-direction: column; gap: 7px; padding: 12px; background: rgba(255, 196, 99, .08); }
.geo-detail-grid span { color: #d8aa8a; font-size: 11px; }.geo-detail-grid strong { font-size: 15px; color: #ffe3a3; }
.geo-detail-address { margin-top: 15px; padding: 12px; border-left: 2px solid #e2a35f; background: rgba(255, 195, 91, .07); font-size: 12px; line-height: 1.8; overflow-wrap: anywhere; }
.geo-unit-list { display: grid; gap: 8px; }.geo-unit-list button { display: flex; justify-content: space-between; padding: 12px; border: 1px solid #bb7149; background: #71191b; color: #ffe0af; cursor: pointer; text-align: left; }.geo-unit-list button:hover { background: #a23828; }
</style>