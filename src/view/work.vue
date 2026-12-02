<script setup>
import { computed, onMounted, ref } from 'vue'
import { getData } from '@/utils/getData'
import WuhanMap from '@/components/WuhanMap.vue'
import DashboardIcon from '@/components/DashboardIcon.vue'
import { settings } from '@/config/settings'

const summary = ref(null)
const units = ref([])
const ages = ref([])
const positions = ref([])
const branches = ref([])
const loading = ref(true)
const error = ref('')
const locations = ref([])
const locationError = ref('')
const number = (value) => Number(value || 0).toLocaleString('zh-CN')
const max = (rows, key) => Math.max(1, ...rows.map((row) => Number(row[key]) || 0))
const generalLabel = (name) => ({ 分院机关: '机关', 文献中心: '文献', 亚热带所: '亚热带', 水生态所: '水生态' }[name] || name)
const ageAxis = computed(() => {
  const maximum = max(ages.value, 'member_count')
  const magnitude = 10 ** Math.floor(Math.log10(maximum / 2))
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= maximum / 2) * magnitude
  return { maximum: step * 2, ticks: [0, step, step * 2] }
})
const ageTotal = computed(() => ages.value.reduce((sum, item) => sum + Number(item.member_count || 0), 0))
const branchTypes = computed(() => branches.value.filter((item) => !item.branch_type.includes('合计')))
const branchTotal = computed(() => branchTypes.value.reduce((sum, item) => sum + Number(item.branch_count || 0), 0))
const positionTotal = computed(() => positions.value.reduce((sum, item) => sum + Number(item.member_count || 0), 0))
const positionRatio = computed(() => positions.value.reduce((sum, item) => sum + Number(item.ratio || 0), 0))
const positionStyle = computed(() => {
  const colors = ['#ffe19b', '#ffb850', '#f57740', '#d03a2d']
  let start = 0
  const total = positionRatio.value || 100
  const slices = positions.value.map((item, index) => {
    const end = start + Number(item.ratio || 0) / total * 100
    const slice = `${colors[index % colors.length]} ${start}% ${end}%`
    start = end
    return slice
  })
  return { background: `conic-gradient(${slices.join(', ') || '#70232a 0 100%'})` }
})

onMounted(async () => {
  getData('work_unit_locations').then((rows) => { locations.value = Array.isArray(rows) ? rows : [] }).catch((e) => { locationError.value = e.message })
  try {
    const [summaryRows, unitRows, ageRows, positionRows, branchRows] = await Promise.all([
      getData('work_summary'), getData('work_units'), getData('work_age_distribution'),
      getData('work_position_distribution'), getData('work_branch_distribution'),
    ])
    summary.value = summaryRows[0] || null
    units.value = unitRows
    ages.value = ageRows
    positions.value = positionRows
    branches.value = branchRows
  } catch (loadError) {
    error.value = loadError.message || '党建工作数据加载失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="work-screen">
    <div v-if="error" class="work-error" role="alert">{{ error }}。请确认 CSV 文件已同步，或检查接口配置。</div>
    <div class="work-layout">
      <div class="work-side work-side-left">
        <section class="work-panel">
          <div class="work-panel-title"><span>★</span><h2>基层党委</h2><small>成立时间 · 两委委员人数</small></div>
          <div class="committee-head"><span>单位名称</span><span>成立时间</span><span>党委委员</span><span>纪委委员</span></div>
          <div class="committee-list">
            <div v-for="(unit, index) in units" :key="unit.unit_name" class="committee-row">
              <span><i>{{ String(index + 1).padStart(2, '0') }}</i>{{ unit.unit_name }}</span>
              <span>{{ unit.established_on || '—' }}</span><strong>{{ unit.committee_member_count }}</strong><strong>{{ unit.discipline_member_count }}</strong>
            </div>
          </div>
        </section>
        <section class="work-panel">
          <div class="work-panel-title"><span>★</span><h2>党总支</h2><small>系统单位党总支分布</small></div>
          <div class="general-chart" role="img" :aria-label="`各单位党总支数量：${units.map(unit => `${unit.unit_name} ${number(unit.party_general_branch_count)}个`).join('，')}`">
            <div v-for="unit in units" :key="unit.unit_name" class="general-column" :title="`${unit.unit_name}：${number(unit.party_general_branch_count)}个`">
              <div class="general-column-plot"><b>{{ number(unit.party_general_branch_count) }}</b><i :style="{ height: `${Math.max(0, Number(unit.party_general_branch_count) || 0) / max(units, 'party_general_branch_count') * 75}%` }"></i></div>
              <span>{{ generalLabel(unit.unit_name) }}</span>
            </div>
          </div>
        </section>
        <section class="work-panel">
          <div class="work-panel-title"><span>★</span><h2>党支部</h2><small>职工 · 学生 · 离退休</small></div>
          <div class="branch-type-grid">
            <div v-for="(item, index) in branchTypes" :key="item.branch_type" class="branch-type-card">
              <div class="branch-symbol"><DashboardIcon :name="['staff', 'student', 'retired'][index] || 'staff'" /></div>
              <strong>{{ number(item.branch_count) }}<small> 个</small></strong><span>{{ item.branch_type }}</span>
            </div>
          </div>
          <div v-if="settings.debugMode" class="work-alert">分类合计 {{ branchTotal }} 个，汇总行 {{ number(summary?.party_branch_count) }} 个，口径待核对。</div>
        </section>
      </div>

      <section class="work-center">
        <div class="work-center-title"><span></span><h1>党建工作全景</h1><span></span></div>
        <div class="work-center-kpis">
          <div v-for="item in [
            { label: '党委', value: summary?.party_committee_count, icon: 'committee' },
            { label: '党总支', value: summary?.party_general_branch_count, icon: 'general' },
            { label: '党支部', value: summary?.party_branch_count, icon: 'branch' },
            { label: '党员', value: summary?.party_member_count, icon: 'member' },
          ]" :key="item.label" class="work-center-kpi">
            <span class="center-kpi-icon" :class="`center-kpi-icon--${item.icon}`" aria-hidden="true"></span><div><span>{{ item.label }}</span><strong>{{ number(item.value) }}</strong></div>
          </div>
        </div>
        <div class="work-map"><WuhanMap :units="units" :locations="locations" :location-error="locationError" /></div>
        <div class="work-groups">
          <div v-for="item in [{ name: '统战组织', icon: 'united' }, { name: '工会', icon: 'union' }, { name: '团委', icon: 'youth' }, { name: '妇工委', icon: 'women' }]" :key="item.name" class="work-group">
            <div><DashboardIcon :name="item.icon" /></div><b>{{ item.name }}</b><span>数据待接入</span>
          </div>
        </div>
      </section>

      <div class="work-side work-side-right">
        <section class="work-panel">
          <div class="work-panel-title"><span>★</span><h2>党员情况</h2><small>各单位党员分布</small></div>
          <div class="work-bars compact-bars">
            <div v-for="unit in units" :key="unit.unit_name" class="work-bar-row">
              <span>{{ unit.unit_name }}</span><div class="work-bar-track"><i :style="{ width: `${Number(unit.party_member_count) / max(units, 'party_member_count') * 100}%` }"></i></div><b>{{ number(unit.party_member_count) }}<small> 人</small></b>
            </div>
          </div>
          <div v-if="settings.debugMode" class="work-panel-note">明细 {{ units.length }} 家 <span>·</span> 汇总 {{ number(summary?.unit_count) }} 家，单位明细待补充</div>
        </section>
        <section class="work-panel">
          <div class="work-panel-title"><span>★</span><h2>党员年龄结构</h2><small>源表分年龄段统计</small></div>
          <div class="age-chart" role="img" :aria-label="`党员年龄分布：${ages.map(item => `${item.age_group} ${number(item.member_count)}人`).join('，')}`">
            <div class="age-chart-plot">
              <div v-for="tick in ageAxis.ticks" :key="tick" class="age-chart-tick" :style="{ bottom: `${tick / ageAxis.maximum * 100}%` }"><span>{{ number(tick) }}</span></div>
              <div class="age-chart-columns">
                <div v-for="item in ages" :key="item.age_group" class="age-chart-column" :title="`${item.age_group}：${number(item.member_count)}人`">
                  <div class="age-chart-bar" :style="{ height: `${Math.max(0, Number(item.member_count) || 0) / ageAxis.maximum * 100}%` }"><span class="age-chart-value">{{ number(item.member_count) }}</span></div>
                  <span class="age-chart-label">{{ item.age_group }}</span>
                </div>
              </div>
            </div>
          </div>
          <div v-if="settings.debugMode" class="work-alert">年龄区块合计 {{ number(ageTotal) }} 人，与汇总党员数 {{ number(summary?.party_member_count) }} 人的统计范围待核对。</div>
        </section>
        <section class="work-panel">
          <div class="work-panel-title"><span>★</span><h2>在职党员结构</h2><small>科研 · 管理 · 支撑 · 博士后</small></div>
          <div class="work-position-body">
            <div class="work-position-ring" :style="positionStyle"><div><strong>{{ number(positionTotal) }}</strong><span>人 · 分类合计</span></div></div>
            <div class="work-position-list"><div v-for="(item, index) in positions" :key="item.position"><i :class="`position-tone-${index}`"></i><span>{{ item.position }}</span><b>{{ number(item.member_count) }}<small> 人</small></b><strong>{{ Number(item.ratio).toFixed(1) }}%</strong></div></div>
          </div>
          <div v-if="settings.debugMode" class="work-alert">原表比例合计 {{ positionRatio.toFixed(1) }}%，圆环按比例归一化展示，原值待核对。</div>
        </section>
      </div>
    </div>
    <!-- <div class="work-screen-footnote">{{ loading ? '正在同步数据…' : `统计周期：${summary?.period || (settings.debugMode ? '待确认' : '—')} · 数据源：党建工作填报表${settings.debugMode ? '；疑点请以业务核对结果为准' : ''}` }}</div> -->
  </div>
</template>
