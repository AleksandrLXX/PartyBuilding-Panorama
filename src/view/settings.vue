<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { DEFAULT_SETTINGS, FONT_OPTIONS, resetSettings, saveSettings, settings } from '@/config/settings'
import { getData } from '@/utils/getData'
import { locationOverrides, removeLocationOverride, resolveLocation, saveLocationOverride } from '@/utils/unitLocations'

const router = useRouter()
const form = reactive({ ...settings })
const message = ref('')
const error = ref('')
const defaultSource = import.meta.env.VITE_DATA_SOURCE === 'api' ? '后端 API' : '本地 CSV'
const defaultApi = import.meta.env.VITE_API_BASE_URL || '同源地址'
const sourceLabel = computed(() => ({ default: '跟随环境配置', csv: '本地 CSV', api: '后端 API' })[settings.dataSource])
const selectedFont = computed(() => FONT_OPTIONS.find((font) => font.value === form.fontFamily) || FONT_OPTIONS[0])
const currentFont = computed(() => FONT_OPTIONS.find((font) => font.value === settings.fontFamily)?.label || FONT_OPTIONS[0].label)
const activeTab = ref('carousel')
const unitRows = ref([])
const locationRows = ref([])
const selectedUnit = ref('')
const locationForm = reactive({ longitude: '', latitude: '', address: '' })
const locationMessage = ref('')
const locationError = ref('')
const locationLoading = ref(true)
const locationInfo = computed(() => resolveLocation(selectedUnit.value, locationRows.value))

function loadLocation() {
  const current = locationInfo.value
  Object.assign(locationForm, { longitude: current.longitude ?? '', latitude: current.latitude ?? '', address: current.address || '' })
  locationMessage.value = ''
  locationError.value = ''
}
watch(selectedUnit, loadLocation)
function saveLocation() {
  try { saveLocationOverride(selectedUnit.value, locationForm); loadLocation(); locationMessage.value = '位置已保存在当前浏览器，地图立即生效。' }
  catch (e) { locationError.value = e.message; locationMessage.value = '' }
}
function resetLocation() {
  try { removeLocationOverride(selectedUnit.value); loadLocation(); locationMessage.value = '已恢复数据源中的位置。' }
  catch (e) { locationError.value = e.message; locationMessage.value = '' }
}
let locationRequest = 0
async function loadLocationData() {
  const request = ++locationRequest
  locationLoading.value = true
  try {
    const [units, locations] = await Promise.allSettled([getData('work_units'), getData('work_unit_locations')])
    if (request !== locationRequest) return
    unitRows.value = units.status === 'fulfilled' && Array.isArray(units.value) ? units.value : []
    locationRows.value = locations.status === 'fulfilled' && Array.isArray(locations.value) ? locations.value : []
    if (!unitRows.value.length) unitRows.value = locationRows.value.map((row) => ({ unit_name: row.unit_name }))
    if (!unitRows.value.some((row) => row.unit_name === selectedUnit.value)) selectedUnit.value = unitRows.value[0]?.unit_name || ''
    loadLocation()
    if (units.status === 'rejected' || locations.status === 'rejected') locationError.value = '部分单位或位置数据加载失败，请检查数据源；已加载的单位仍可编辑。'
  } finally { if (request === locationRequest) locationLoading.value = false }
}
onMounted(loadLocationData)
watch([() => settings.dataSource, () => settings.apiBaseUrl], loadLocationData)

function submit() {
  error.value = ''
  message.value = ''
  try {
    Object.assign(form, saveSettings(form))
    message.value = '设置已保存，返回大屏后生效。'
  } catch (saveError) {
    error.value = saveError.message
  }
}

function reset() {
  error.value = ''
  message.value = ''
  try {
    Object.assign(form, resetSettings())
    message.value = '已恢复默认设置。'
  } catch (resetError) {
    error.value = resetError.message
  }
}
</script>

<template>
  <div class="settings-page">
    <div class="settings-heading">
      <div>
        <p class="eyebrow">CONTROL CENTER · SYSTEM SETTINGS</p>
        <h1>系统设置</h1>
        <p>管理大屏轮播、数据接入、单位位置与字体</p>
      </div>
      <button class="settings-back" type="button" @click="router.push('/dashboard')">← 返回大屏</button>
    </div>

    <nav class="settings-tabs" aria-label="设置分类">
      <button v-for="tab in [{ id: 'carousel', label: '页面轮播', number: '01' }, { id: 'data', label: '数据接入', number: '02' }, { id: 'locations', label: '单位位置', number: '03' }, { id: 'font', label: '字体样式', number: '04' }, { id: 'debug', label: '调试模式', number: '05' }]" :key="tab.id" type="button" :class="{ active: activeTab === tab.id }" :aria-current="activeTab === tab.id ? 'page' : undefined" @click="activeTab = tab.id"><small>{{ tab.number }}</small>{{ tab.label }}</button>
    </nav>

    <form class="settings-layout" @submit.prevent="submit">
      <div class="settings-form">
        <section v-show="activeTab === 'carousel'" class="settings-card">
          <div class="settings-card-title"><span class="settings-icon">◷</span><div><h2>页面轮播</h2><p>控制五个业务页面的自动切换</p></div><span class="settings-card-index">01</span></div>
          <div class="settings-row">
            <div class="settings-field-copy"><label for="carousel-enabled">自动轮播</label><p>开启后按指定间隔切换；停留设置页时自动暂停。</p></div>
            <label class="settings-switch"><input id="carousel-enabled" v-model="form.carouselEnabled" type="checkbox"><span></span></label>
          </div>
          <div class="settings-row">
            <div class="settings-field-copy"><label for="carousel-seconds">切换间隔</label><p>可设置 5–3600 秒，返回大屏后重新计时。</p></div>
            <div class="settings-number"><input id="carousel-seconds" v-model.number="form.carouselSeconds" type="number" min="5" max="3600" step="1" required><span>秒</span></div>
          </div>
        </section>

        <section v-show="activeTab === 'data'" class="settings-card">
          <div class="settings-card-title"><span class="settings-icon">⌁</span><div><h2>数据获取方式</h2><p>配置各页面的数据来源和接口地址</p></div><span class="settings-card-index">02</span></div>
          <fieldset class="source-options">
            <legend>数据来源</legend>
            <label :class="['source-option', { selected: form.dataSource === 'default' }]"><input v-model="form.dataSource" type="radio" value="default"><span><b>跟随环境配置</b><small>当前默认：{{ defaultSource }}；保留单数据集覆盖</small></span></label>
            <label :class="['source-option', { selected: form.dataSource === 'csv' }]"><input v-model="form.dataSource" type="radio" value="csv"><span><b>本地 CSV</b><small>使用发布到 public/data 的数据文件</small></span></label>
            <label :class="['source-option', { selected: form.dataSource === 'api' }]"><input v-model="form.dataSource" type="radio" value="api"><span><b>后端 API</b><small>从后端接口读取数据，不自动回退</small></span></label>
          </fieldset>
          <div class="settings-api-field">
            <label for="api-origin">API 服务地址 <span>可选</span></label>
            <input id="api-origin" v-model.trim="form.apiBaseUrl" type="text" inputmode="url" placeholder="例如：https://api.example.com" autocomplete="url" spellcheck="false">
            <p>仅填写 HTTP(S) 域名及端口；留空使用环境配置（{{ defaultApi }}）。接口路径固定为 /api/dashboard/数据集名，请勿填写账号或密钥。</p>
          </div>
        </section>

        <section v-show="activeTab === 'locations'" class="settings-card location-card">
          <div class="settings-card-title"><span class="settings-icon">⌖</span><div><h2>基层党委单位位置</h2><p>选择单位并人工调整 WGS84 经纬度</p></div><span class="settings-card-index">03</span></div>
          <div class="location-fields">
            <label class="location-unit">单位<select v-model="selectedUnit" :disabled="locationLoading || !unitRows.length"><option v-if="!unitRows.length" value="">{{ locationLoading ? '正在加载…' : '暂无可编辑单位' }}</option><option v-for="unit in unitRows" :key="unit.unit_name" :value="unit.unit_name">{{ unit.unit_name }}</option></select></label>
            <label>经度 <small>WGS84</small><input v-model.trim="locationForm.longitude" type="number" step="any" placeholder="例如 114.3426908"></label>
            <label>纬度 <small>WGS84</small><input v-model.trim="locationForm.latitude" type="number" step="any" placeholder="例如 30.5408089"></label>
            <label class="location-address">单位地址<input v-model.trim="locationForm.address" type="text" placeholder="填写单位详细地址"></label>
          </div>
          <div class="location-meta"><template v-if="settings.debugMode"><span>来源：{{ locationInfo.source || '待核实' }}</span><span>状态：{{ locationInfo.status || '待定位' }}</span></template><span v-if="locationOverrides[selectedUnit]">本机覆盖</span></div>
          <div class="settings-actions location-actions"><button type="button" class="settings-save" :disabled="!selectedUnit" @click="saveLocation">保存位置 →</button><button type="button" class="location-reset" :disabled="!selectedUnit" @click="resetLocation">恢复数据源位置</button><span v-if="locationError" class="settings-feedback error" role="alert">{{ locationError }}</span><span v-else-if="locationMessage" class="settings-feedback" role="status">{{ locationMessage }}</span></div>
          <p class="location-hint"><template v-if="settings.debugMode">候选坐标请核实后使用；</template>支持武汉、长沙范围，保存仅影响当前浏览器；各单位位置可分别调整。</p>
        </section>

        <section v-show="activeTab === 'font'" class="settings-card font-card">
          <div class="settings-card-title"><span class="settings-icon">字</span><div><h2>字体样式</h2><p>选择适合大屏展示的本地中文字体</p></div><span class="settings-card-index">04</span></div>
          <label for="font-family">大屏字体</label>
          <select id="font-family" v-model="form.fontFamily"><option v-for="font in FONT_OPTIONS" :key="font.value" :value="font.value">{{ font.label }}</option></select>
          <div class="font-preview" :style="{ fontFamily: selectedFont.family }"><small>字体预览 · {{ selectedFont.label }}</small><p>党建引领聚合力　科技创新谱新篇</p><span>武汉分院党建数据全景 0123456789</span></div>
          <p class="font-hint">默认优先使用设备已安装的微软雅黑；若未安装，自动使用随项目部署的思源黑体。其他字体也随项目离线部署；选择后点击保存设置。</p>
        </section>

        <section v-show="activeTab === 'debug'" class="settings-card">
          <div class="settings-card-title"><span class="settings-icon">⌘</span><div><h2>调试模式</h2><p>控制待核实信息和校验统计的显示</p></div><span class="settings-card-index">05</span></div>
          <div class="settings-row">
            <div class="settings-field-copy"><label for="debug-mode">显示调试信息</label><p>开启后显示待核对统计、待定位单位及数据来源；默认关闭，不影响业务数据。</p></div>
            <label class="settings-switch"><input id="debug-mode" v-model="form.debugMode" type="checkbox"><span></span></label>
          </div>
        </section>

        <div v-show="activeTab !== 'locations'" class="settings-actions">
          <button type="submit" class="settings-save">保存设置 <span>→</span></button>
          <button type="button" class="settings-reset" @click="reset">恢复默认</button>
          <span v-if="error" class="settings-feedback error" role="alert">{{ error }}</span>
          <span v-else-if="message" class="settings-feedback" role="status">{{ message }}</span>
        </div>
      </div>
      <aside class="settings-aside">
        <div class="settings-aside-heading"><span>✦</span><div><small>CURRENT CONFIGURATION</small><h2>当前生效配置</h2></div></div>
        <div class="settings-status-row"><span>自动轮播</span><strong>{{ settings.carouselEnabled ? '已开启' : '已关闭' }}</strong></div>
        <div class="settings-status-row"><span>切换间隔</span><strong>{{ settings.carouselSeconds }} 秒</strong></div>
        <div class="settings-status-row"><span>数据来源</span><strong>{{ sourceLabel }}</strong></div>
        <div class="settings-status-row"><span>大屏字体</span><strong>{{ currentFont }}</strong></div>
        <div class="settings-status-row"><span>调试模式</span><strong>{{ settings.debugMode ? '已开启' : '已关闭' }}</strong></div>
        <div class="settings-status-row api-status"><span>API 服务</span><strong>{{ settings.apiBaseUrl || defaultApi }}</strong></div>
        <div class="settings-info"><span>i</span><p>设置保存在当前浏览器，不会影响其他设备。设置页不会参与自动轮播；返回业务页面后重新开始计时。</p></div>
        <div class="settings-info"><span>i</span><p>选择本地或 API 时会覆盖旧的单数据集配置；选择“跟随环境配置”可继续使用原有单数据集配置。</p></div>
        <div class="settings-info"><span>!</span><p>默认值：{{ DEFAULT_SETTINGS.carouselSeconds }} 秒、自动轮播开启、数据源跟随环境。请勿在浏览器中保存认证密钥。</p></div>
        <div v-if="activeTab === 'locations'" class="settings-info"><span>⌖</span><p>单位坐标可由维护脚本更新；手动调整仅保存在本机，不会改写 CSV 或后台数据。</p></div>
      </aside>
    </form>
  </div>
</template>

<style scoped>
.settings-page { height: 100%; min-height: 0; overflow: auto; padding: 8px 4px 20px; }
.settings-tabs { display: flex; gap: 8px; max-width: 1500px; margin: 0 auto 14px; border-bottom: 1px solid rgba(255, 207, 135, .23); }
.settings-tabs button { padding: 10px 24px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: #d7a58d; cursor: pointer; font-size: 14px; }
.settings-tabs button.active { border-bottom-color: #ffd289; color: #ffe6bc; background: rgba(255, 190, 90, .08); }
.settings-tabs button small { margin-right: 8px; color: #d69a60; font-size: 10px; }
.settings-heading { display: flex; align-items: center; justify-content: space-between; gap: 20px; max-width: 1500px; margin: 0 auto 18px; }
.settings-heading h1 { margin: 6px 0; color: #fff0d2; font-size: 30px; letter-spacing: 3px; }
.settings-heading > div > p:last-child { color: #e0b29c; font-size: 14px; }
.settings-back, .settings-reset, .location-reset { padding: 11px 20px; border: 1px solid rgba(255, 202, 124, .4); border-radius: 4px; color: #ffdbac; background: rgba(99, 14, 17, .45); cursor: pointer; }
.settings-back:hover, .settings-reset:hover, .location-reset:hover { border-color: #ffcc78; background: rgba(199, 73, 33, .3); }
.settings-layout { display: grid; grid-template-columns: minmax(0, 1fr) 370px; gap: 18px; max-width: 1500px; margin: auto; }
.settings-form { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.settings-card, .settings-aside { padding: 20px 24px; border: 1px solid rgba(255, 199, 113, .32); border-radius: 5px; background: linear-gradient(135deg, rgba(146, 25, 27, .7), rgba(69, 8, 13, .78)); box-shadow: inset 0 1px 0 rgba(255, 220, 159, .1), 0 10px 24px rgba(37, 2, 5, .15); }
.settings-card-title { display: flex; align-items: center; gap: 13px; padding-bottom: 16px; border-bottom: 1px solid rgba(255, 207, 135, .18); }
.settings-icon { display: grid; place-items: center; width: 42px; height: 42px; border: 1px solid rgba(255, 209, 127, .55); border-radius: 50%; color: #ffda84; background: rgba(255, 183, 70, .12); font-size: 24px; }
.settings-card-title h2, .settings-aside-heading h2 { color: #ffe8c5; font-size: 18px; letter-spacing: 1px; }
.settings-card-title p { margin-top: 4px; color: #d3a18a; font-size: 12px; }
.settings-card-index { margin-left: auto; color: rgba(255, 213, 147, .4); font-size: 14px; }
.settings-row { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 15px 3px; border-bottom: 1px solid rgba(255, 207, 135, .1); }
.settings-row:last-child { padding-bottom: 0; border-bottom: 0; }
.settings-field-copy label, .settings-api-field label, .source-options legend { color: #ffe4c3; font-size: 14px; font-weight: 600; }
.settings-field-copy p, .settings-api-field p { margin-top: 6px; color: #d2a18c; font-size: 12px; line-height: 1.6; }
.settings-switch { position: relative; flex: 0 0 48px; height: 26px; cursor: pointer; }
.settings-switch input { position: absolute; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.settings-switch span { display: block; width: 100%; height: 100%; border: 1px solid rgba(255, 215, 150, .3); border-radius: 20px; background: #64181b; transition: .2s; }
.settings-switch span::before { position: absolute; top: 4px; left: 4px; width: 18px; height: 18px; border-radius: 50%; background: #d7ad91; content: ''; transition: .2s; }
.settings-switch input:checked + span { background: #d48229; }
.settings-switch input:checked + span::before { left: 26px; background: #fff0c1; }
.settings-switch input:focus-visible + span { outline: 2px solid #ffe199; outline-offset: 3px; }
.settings-number { display: flex; align-items: center; flex: 0 0 118px; border: 1px solid rgba(255, 208, 131, .35); border-radius: 4px; background: rgba(54, 6, 9, .55); }
.settings-number input { width: 100%; padding: 10px 8px 10px 12px; border: 0; outline: 0; color: #ffedc8; background: transparent; font: 16px var(--dashboard-font); }
.settings-number:focus-within, .settings-api-field input:focus { outline: 2px solid #e8ad60; outline-offset: 1px; }
.settings-number > span { padding-right: 12px; color: #cfa389; font-size: 12px; }
.source-options { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; min-width: 0; padding: 15px 0; border: 0; }
.source-options legend { padding-top: 16px; }
.source-option { display: flex; align-items: flex-start; gap: 9px; min-width: 0; padding: 13px 10px; border: 1px solid rgba(255, 207, 134, .2); border-radius: 4px; background: rgba(77, 10, 14, .35); cursor: pointer; }
.source-option.selected { border-color: #f3ba67; background: rgba(241, 150, 51, .12); }
.source-option input { margin-top: 2px; accent-color: #f4bb66; }
.source-option b, .source-option small { display: block; }
.source-option b { color: #ffe5c4; font-size: 13px; }
.source-option small { margin-top: 5px; color: #cfa08b; font-size: 11px; line-height: 1.5; }
.settings-api-field { padding-top: 3px; }
.settings-api-field label span { margin-left: 4px; color: #c8957d; font-size: 11px; font-weight: 400; }
.settings-api-field input { width: 100%; margin-top: 9px; padding: 11px 13px; border: 1px solid rgba(255, 208, 131, .35); border-radius: 4px; color: #ffedce; background: rgba(54, 6, 9, .55); font: 13px var(--dashboard-font); }
.settings-api-field input::placeholder { color: #ae7f6d; }
.settings-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.settings-save { padding: 11px 25px; border: 1px solid #ffd88c; border-radius: 4px; color: #6a1a0e; background: linear-gradient(110deg, #ffe2a0, #efaa4e); font-weight: 700; cursor: pointer; }
.settings-save span { padding-left: 12px; }
.settings-save:hover { filter: brightness(1.08); }
.settings-feedback { color: #ffdb9a; font-size: 12px; }
.settings-feedback.error { color: #ffae91; }
.settings-aside { align-self: start; }
.settings-aside-heading { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
.settings-aside-heading > span { color: #ffcb6e; font-size: 27px; }
.settings-aside-heading small { display: block; margin-bottom: 4px; color: #ce926c; font-size: 9px; letter-spacing: 1px; }
.settings-status-row { display: flex; align-items: baseline; justify-content: space-between; gap: 15px; padding: 13px 0; border-bottom: 1px solid rgba(255, 207, 135, .12); font-size: 13px; }
.settings-status-row > span { flex-shrink: 0; color: #d2a18a; }
.settings-status-row strong { overflow-wrap: anywhere; color: #ffe0aa; font-size: 13px; text-align: right; }
.settings-info { display: flex; gap: 9px; margin-top: 15px; padding: 12px; border-left: 2px solid #d99a49; background: rgba(255, 186, 78, .06); }
.settings-info > span { color: #ffcb76; font-weight: 700; }
.settings-info p { color: #d9ad93; font-size: 12px; line-height: 1.6; }
.location-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding-top: 15px; }
.location-fields label { display: flex; flex-direction: column; gap: 7px; color: #ffe4c3; font-size: 13px; font-weight: 600; }
.location-fields label small { color: #c8957d; font-weight: 400; }
.location-fields input, .location-fields select { width: 100%; min-width: 0; padding: 10px 12px; border: 1px solid rgba(255, 208, 131, .35); border-radius: 4px; background: #4a1013; color: #ffedce; font: 13px var(--dashboard-font); }
.location-fields input:focus, .location-fields select:focus { outline: 2px solid #e8ad60; outline-offset: 1px; }
.location-unit, .location-address { grid-column: 1 / -1; }
.location-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 12px 0; color: #d7a78a; font-size: 11px; }
.location-actions { padding-top: 2px; }.location-actions button:disabled { opacity: .5; cursor: not-allowed; }
.location-hint { margin-top: 12px; color: #d2a18c; font-size: 11px; line-height: 1.5; }
.font-card > label { display: block; margin-top: 18px; color: #ffe4c3; font-size: 14px; font-weight: 600; }
.font-card select { width: 100%; margin-top: 9px; padding: 11px 13px; border: 1px solid rgba(255, 208, 131, .35); border-radius: 4px; background: #4a1013; color: #ffedce; font: inherit; }
.font-card select:focus-visible { outline: 2px solid #e8ad60; outline-offset: 1px; }
.font-preview { margin-top: 17px; padding: 20px; border: 1px solid rgba(255, 207, 134, .2); background: rgba(77, 10, 14, .35); }
.font-preview small { color: #d2a18c; font-size: 12px; }.font-preview p { margin: 12px 0 8px; color: #ffe8c5; font-size: 22px; }.font-preview span { color: #e4ba9e; font-size: 14px; }
.font-hint { margin-top: 14px; color: #d2a18c; font-size: 12px; line-height: 1.5; }
@media (max-width: 1100px) { .settings-page { height: auto; min-height: 650px; overflow: visible; } .settings-layout { grid-template-columns: 1fr; } }
@media (max-width: 700px) { .settings-heading h1 { font-size: 23px; } .settings-card, .settings-aside { padding: 16px; } .source-options { grid-template-columns: 1fr; } .settings-heading { align-items: flex-start; } .settings-back { padding: 9px; white-space: nowrap; } .settings-tabs button { padding: 9px; } .location-fields { grid-template-columns: 1fr; } .location-unit, .location-address { grid-column: auto; } }
</style>
