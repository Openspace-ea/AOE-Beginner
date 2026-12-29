<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FieldDocModal from '@/components/FieldDocModal.vue'
import FieldDictionaryModal from '@/components/FieldDictionaryModal.vue'
import LoadingPanel from '@/components/LoadingPanel.vue'
import { formatUtc } from '@/data/aoe'
import type { CatalogItem, CatalogType } from '@/data/catalog'
import {
  TYPE_COLOR,
  TYPE_LABEL,
  approximateAltitudeKm,
  orbitalPeriodMinutes
} from '@/data/catalog'
import { FIELD_DOCS, formatFieldValue, getFieldDoc } from '@/data/fields'
import { aoeState, loadDemoDataset, setStep } from '@/stores/aoeStore'

const route = useRoute()
const router = useRouter()

interface LoadingStep {
  label: string
  detail?: string
  status: 'pending' | 'active' | 'done' | 'error'
}

const DEMO_STAGES = ['request', 'download', 'parse', 'normalize', 'done']
const DEMO_LABELS: Record<string, string> = {
  request: '请求内置示例快照',
  download: '读取快照文件',
  parse: '解析 JSON',
  normalize: '校验并整理轨道数据',
  done: '完成'
}

function demoSteps(activeStage = ''): LoadingStep[] {
  const currentIndex = DEMO_STAGES.indexOf(activeStage)
  return DEMO_STAGES.map((stage, index) => ({
    label: DEMO_LABELS[stage],
    status: activeStage ? (index < currentIndex ? 'done' : index === currentIndex ? (stage === 'done' ? 'done' : 'active') : 'pending') : 'pending'
  }))
}

const loadingDemo = ref(false)
const loadSteps = ref<LoadingStep[]>(demoSteps())
const loadError = ref('')

const dataset = computed(() => aoeState.dataset)
const itemMap = computed(() => new Map((dataset.value?.items ?? []).map((item) => [item.id, item])))

const search = ref('')
const typeFilter = ref<'all' | CatalogType>('all')
const sortKey = ref('norad')
const sortDir = ref<'asc' | 'desc'>('asc')
const page = ref(1)
const pageSize = ref(50)

const typeOptions = computed(() => {
  const counts = dataset.value?.summary.counts
  return [
    { id: 'all' as const, label: '全部', count: dataset.value?.summary.total ?? 0, color: '#8fa2bd' },
    { id: 'payload' as const, label: TYPE_LABEL.payload, count: counts?.payload ?? 0, color: TYPE_COLOR.payload },
    { id: 'debris' as const, label: TYPE_LABEL.debris, count: counts?.debris ?? 0, color: TYPE_COLOR.debris },
    { id: 'rocketBody' as const, label: TYPE_LABEL.rocketBody, count: counts?.rocketBody ?? 0, color: TYPE_COLOR.rocketBody }
  ]
})

interface Column {
  key: string
  label: string
  unit?: string
  width?: number
  numeric?: boolean
}

const columns: Column[] = [
  { key: 'name', label: '目标名称', width: 196 },
  { key: 'norad', label: 'NORAD', width: 88, numeric: true },
  { key: 'type', label: '类型', width: 96 },
  { key: 'objectId', label: '国际编号', width: 106 },
  { key: 'epoch', label: '历元', unit: 'UTC', width: 164 },
  { key: 'inclination', label: '倾角', unit: '°', width: 96, numeric: true },
  { key: 'meanMotion', label: '平运动', unit: '圈/天', width: 108, numeric: true },
  { key: 'period', label: '周期', unit: '分钟', width: 98, numeric: true },
  { key: 'altitude', label: '平均高度', unit: 'km', width: 104, numeric: true },
  { key: 'eccentricity', label: '偏心率', width: 108, numeric: true },
  { key: 'raan', label: '升交点赤经', unit: '°', width: 112, numeric: true },
  { key: 'argPerigee', label: '近地点幅角', unit: '°', width: 112, numeric: true },
  { key: 'meanAnomaly', label: '平近点角', unit: '°', width: 108, numeric: true },
  { key: 'bstar', label: 'B* 阻力项', width: 112, numeric: true },
  { key: 'revNum', label: '圈数', width: 86, numeric: true }
]

function sortValue(item: CatalogItem, key: string): string | number {
  switch (key) {
    case 'name':
      return item.name
    case 'type':
      return TYPE_LABEL[item.type]
    case 'objectId':
      return item.objectId ?? ''
    case 'epoch':
      return item.epoch ?? ''
    case 'period':
      return orbitalPeriodMinutes(item)
    case 'altitude':
      return approximateAltitudeKm(item)
    default: {
      const value = (item as unknown as Record<string, unknown>)[key]
      return typeof value === 'number' ? value : 0
    }
  }
}

const filtered = computed(() => {
  const items = dataset.value?.items ?? []
  const keyword = search.value.trim().toLowerCase()
  return items.filter((item) => {
    if (typeFilter.value !== 'all' && item.type !== typeFilter.value) return false
    if (!keyword) return true
    return (
      item.name.toLowerCase().includes(keyword) ||
      String(item.norad).includes(keyword) ||
      (item.objectId ?? '').toLowerCase().includes(keyword) ||
      item.id.toLowerCase().includes(keyword)
    )
  })
})

const sorted = computed(() => {
  const list = [...filtered.value]
  const key = sortKey.value
  const dir = sortDir.value === 'asc' ? 1 : -1
  list.sort((a, b) => {
    const va = sortValue(a, key)
    const vb = sortValue(b, key)
    if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb) * dir
    return ((va as number) - (vb as number)) * dir
  })
  return list
})

const totalPages = computed(() => Math.max(1, Math.ceil(sorted.value.length / pageSize.value)))
const paged = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return sorted.value.slice(start, start + pageSize.value)
})
const rangeStart = computed(() => (sorted.value.length ? (page.value - 1) * pageSize.value + 1 : 0))
const rangeEnd = computed(() => Math.min(page.value * pageSize.value, sorted.value.length))

watch([search, typeFilter, sortKey, sortDir, pageSize], () => {
  page.value = 1
})

watch(totalPages, (total) => {
  if (page.value > total) page.value = total
})

function toggleSort(key: string): void {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDir.value = 'asc'
  }
}

function cellText(item: CatalogItem, column: Column): string {
  switch (column.key) {
    case 'name':
      return item.name
    case 'norad':
      return String(item.norad)
    case 'type':
      return TYPE_LABEL[item.type]
    case 'objectId':
      return item.objectId || '—'
    case 'epoch':
      return item.epoch ? item.epoch.replace('T', ' ').replace('Z', '') : '—'
    case 'inclination':
      return item.inclination.toFixed(2)
    case 'meanMotion':
      return item.meanMotion.toFixed(4)
    case 'period':
      return orbitalPeriodMinutes(item).toFixed(1)
    case 'altitude':
      return approximateAltitudeKm(item).toFixed(0)
    case 'eccentricity':
      return item.eccentricity.toFixed(5)
    case 'raan':
      return item.raan.toFixed(2)
    case 'argPerigee':
      return item.argPerigee.toFixed(2)
    case 'meanAnomaly':
      return item.meanAnomaly.toFixed(2)
    case 'bstar':
      return (item.bstar ?? 0).toExponential(2)
    case 'revNum':
      return String(item.revNum ?? 0)
    default:
      return '—'
  }
}

/* ---------- 字段说明与词典 ---------- */
const fieldKey = ref<string | null>(null)
const dictionaryOpen = ref(false)

function openFieldDoc(key: string): void {
  fieldKey.value = key
}

/* ---------- 详情抽屉 ---------- */
const selectedId = ref<string | null>(null)
const detailItem = computed(() => (selectedId.value ? itemMap.value.get(selectedId.value) : undefined))

const detailSections: { title: string; keys: string[] }[] = [
  { title: '身份信息', keys: ['name', 'norad', 'type', 'objectId', 'epoch', 'sourceObjectType'] },
  { title: '轨道根数', keys: ['meanMotion', 'meanMotionDot', 'eccentricity', 'inclination', 'raan', 'argPerigee', 'meanAnomaly', 'bstar', 'revNum'] },
  { title: '换算结果', keys: ['period', 'altitude', 'perigee', 'apogee'] }
]

function openDetail(item: CatalogItem): void {
  selectedId.value = item.id
}

function closeDetail(): void {
  selectedId.value = null
}

function viewInEarth(item: CatalogItem): void {
  router.push({ path: '/earth', query: { focus: item.id } })
}

const rawJson = computed(() => {
  if (!detailItem.value?.raw) return ''
  return JSON.stringify(detailItem.value.raw, null, 2)
})

function docSummary(key: string): string {
  return getFieldDoc(key)?.summary ?? ''
}

/* ---------- 数据准备 ---------- */
async function loadDemo(): Promise<void> {
  if (loadingDemo.value) return
  loadingDemo.value = true
  loadError.value = ''
  loadSteps.value = demoSteps('request')
  try {
    await loadDemoDataset((progress) => {
      loadSteps.value = demoSteps(progress.stage)
    })
  } catch (cause) {
    loadError.value = cause instanceof Error ? cause.message : String(cause)
    loadSteps.value = loadSteps.value.map((step) => (step.status === 'active' ? { ...step, status: 'error' as const } : step))
  } finally {
    loadingDemo.value = false
  }
}

function applyQueryFocus(): void {
  const id = route.query.id
  if (typeof id === 'string' && itemMap.value.has(id)) {
    selectedId.value = id
  }
}

watch(() => route.query.id, applyQueryFocus)

onMounted(async () => {
  if (!dataset.value) await loadDemo()
  if (dataset.value) {
    setStep('table', true)
    applyQueryFocus()
  }
})

function resetFilters(): void {
  search.value = ''
  typeFilter.value = 'all'
  sortKey.value = 'norad'
  sortDir.value = 'asc'
}
</script>

<template>
  <div class="page page--wide table-page">
    <header class="page-head">
      <p class="eyebrow">第三步 · 用表格读懂每个字段</p>
      <h1>AOE 轨道数据表</h1>
      <p class="lead">
        每一行就是一个空间目标。点击表头可排序，点击任意列头的「?」查看该字段的中文解释；
        点击任意一行可以打开详情，逐字段读懂这条记录，还能一键跳到 3D 地球查看它。
      </p>
    </header>

    <section v-if="loadingDemo || loadError" class="card">
      <LoadingPanel
        :title="loadingDemo ? '正在加载示例数据' : '示例数据加载失败'"
        :steps="loadSteps"
      />
      <div v-if="loadError" class="notice notice-danger load-error">{{ loadError }}</div>
    </section>

    <template v-if="dataset">
      <section class="summary-bar card">
        <div class="summary-info">
          <span class="badge badge-accent">{{ dataset.label }}</span>
          <span class="badge">共 {{ dataset.summary.total.toLocaleString() }} 条</span>
          <span class="badge">
            {{ dataset.source === 'api' ? '拉取' : '快照导出' }} {{ formatUtc(dataset.source === 'api' ? dataset.fetchedAt : dataset.exportedAt || dataset.fetchedAt) }}
          </span>
          <span class="badge">通道 {{ dataset.channel || '—' }}</span>
          <span v-if="dataset.skipped" class="badge badge-warning">跳过 {{ dataset.skipped }} 条</span>
          <span v-if="dataset.source !== 'api'" class="badge">示例 / 本地数据</span>
        </div>
        <div class="summary-actions">
          <button class="btn btn-sm" type="button" @click="dictionaryOpen = true">
            字段词典（{{ FIELD_DOCS.length }} 项）
          </button>
          <button class="btn btn-ghost btn-sm" type="button" @click="router.push('/connect')">更换数据 →</button>
        </div>
      </section>

      <section class="toolbar">
        <div class="search-box">
          <input
            v-model="search"
            class="input"
            type="search"
            placeholder="搜索名称、NORAD 编号或国际编号，例如 25544 / STARLINK / 2024-169"
            autocomplete="off"
          >
        </div>
        <div class="filter-chips">
          <button
            v-for="option in typeOptions"
            :key="option.id"
            type="button"
            class="filter-chip"
            :class="{ active: typeFilter === option.id }"
            @click="typeFilter = option.id"
          >
            <span class="chip-dot" :style="{ background: option.color }" />
            {{ option.label }}
            <small>{{ option.count.toLocaleString() }}</small>
          </button>
        </div>
        <div class="toolbar-right">
          <span class="dim count-text">
            筛选出 {{ filtered.length.toLocaleString() }} 条
            <button v-if="search || typeFilter !== 'all'" class="reset-link" type="button" @click="resetFilters">清除筛选</button>
          </span>
          <label class="page-size">
            每页
            <select v-model.number="pageSize" class="select">
              <option :value="20">20</option>
              <option :value="50">50</option>
              <option :value="100">100</option>
            </select>
            条
          </label>
        </div>
      </section>

      <section class="table-wrap">
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th v-for="column in columns" :key="column.key" :style="{ minWidth: `${column.width}px` }">
                  <div class="th-inner">
                    <button
                      class="th-sort"
                      :class="{ active: sortKey === column.key, numeric: column.numeric }"
                      type="button"
                      :title="`按${column.label}排序`"
                      @click="toggleSort(column.key)"
                    >
                      <span>{{ column.label }}</span>
                      <small v-if="column.unit">{{ column.unit }}</small>
                      <span v-if="sortKey === column.key" class="sort-arrow">{{ sortDir === 'asc' ? '▲' : '▼' }}</span>
                    </button>
                    <button
                      class="th-help"
                      type="button"
                      :aria-label="`查看${column.label}字段说明`"
                      :title="`${column.label}：点击查看字段说明`"
                      @click="openFieldDoc(column.key)"
                    >?</button>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in paged"
                :key="item.id"
                :class="{ selected: selectedId === item.id }"
                @click="openDetail(item)"
              >
                <td v-for="column in columns" :key="column.key" :class="{ num: column.numeric }">
                  <template v-if="column.key === 'type'">
                    <span class="type-cell">
                      <span class="chip-dot" :style="{ background: TYPE_COLOR[item.type] }" />
                      {{ TYPE_LABEL[item.type] }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'name'">
                    <span class="name-cell" :title="item.name">{{ item.name }}</span>
                  </template>
                  <template v-else>{{ cellText(item, column) }}</template>
                </td>
              </tr>
              <tr v-if="!paged.length">
                <td :colspan="columns.length" class="empty-cell">
                  没有匹配的记录，试试换个关键词或清除筛选。
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <footer class="pagination">
          <span class="dim">
            第 {{ rangeStart.toLocaleString() }}–{{ rangeEnd.toLocaleString() }} 条，共 {{ sorted.length.toLocaleString() }} 条
          </span>
          <div class="pager">
            <button class="btn btn-sm btn-ghost" type="button" :disabled="page <= 1" @click="page = 1">首页</button>
            <button class="btn btn-sm" type="button" :disabled="page <= 1" @click="page -= 1">上一页</button>
            <span class="page-indicator">第 {{ page }} / {{ totalPages }} 页</span>
            <button class="btn btn-sm" type="button" :disabled="page >= totalPages" @click="page += 1">下一页</button>
            <button class="btn btn-sm btn-ghost" type="button" :disabled="page >= totalPages" @click="page = totalPages">末页</button>
          </div>
        </footer>
      </section>
    </template>

    <!-- 详情抽屉 -->
    <aside v-if="detailItem" class="drawer" aria-label="记录详情">
      <header class="drawer-head">
        <div class="drawer-title">
          <p class="eyebrow">记录详情</p>
          <h2>{{ detailItem.name }}</h2>
          <div class="drawer-badges">
            <span class="badge">
              <span class="chip-dot" :style="{ background: TYPE_COLOR[detailItem.type] }" />
              {{ TYPE_LABEL[detailItem.type] }}
            </span>
            <span class="badge">NORAD {{ detailItem.norad }}</span>
            <span class="badge">{{ detailItem.objectId || '无国际编号' }}</span>
          </div>
        </div>
        <button class="drawer-close" type="button" aria-label="关闭详情" @click="closeDetail">×</button>
      </header>

      <div class="drawer-actions">
        <button class="btn btn-primary btn-sm" type="button" @click="viewInEarth(detailItem)">在 3D 地球中查看 →</button>
      </div>

      <div class="drawer-body">
        <section v-for="section in detailSections" :key="section.title" class="detail-section">
          <h3>{{ section.title }}</h3>
          <div v-for="key in section.keys" :key="key" class="detail-row">
            <div class="detail-row-head">
              <span class="detail-label">
                {{ getFieldDoc(key)?.label }}
                <small v-if="getFieldDoc(key)?.unit">（{{ getFieldDoc(key)?.unit }}）</small>
              </span>
              <button class="th-help" type="button" :aria-label="`查看${getFieldDoc(key)?.label}字段说明`" @click="openFieldDoc(key)">?</button>
            </div>
            <div class="detail-value mono">{{ formatFieldValue(detailItem, key) }}</div>
            <p class="detail-summary">{{ docSummary(key) }}</p>
          </div>
        </section>

        <details v-if="rawJson" class="raw-json">
          <summary>查看这条记录的原始 JSON</summary>
          <pre class="code-block">{{ rawJson }}</pre>
        </details>
      </div>
    </aside>

    <FieldDocModal :field-key="fieldKey" :item="detailItem" @close="fieldKey = null" />
    <FieldDictionaryModal :open="dictionaryOpen" @close="dictionaryOpen = false" />
  </div>
</template>

<style scoped>
.summary-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 18px;
}

.summary-info {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.summary-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}

.search-box {
  flex: 1 1 320px;
  min-width: 240px;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-panel);
  color: var(--text-dim);
  font-size: 12.5px;
}

.filter-chip small {
  color: var(--text-muted);
  font-size: 11px;
}

.filter-chip:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

.filter-chip.active {
  border-color: rgba(77, 163, 255, 0.55);
  background: var(--accent-soft);
  color: var(--accent);
}

.chip-dot {
  display: inline-block;
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-left: auto;
  font-size: 12.5px;
}

.count-text {
  white-space: nowrap;
}

.reset-link {
  margin-left: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font-size: 12.5px;
}

.reset-link:hover {
  text-decoration: underline;
}

.page-size {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-dim);
  white-space: nowrap;
}

.page-size .select {
  width: auto;
  padding: 4px 26px 4px 8px;
  font-size: 12.5px;
}

.table-wrap {
  margin-top: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-panel);
}

.table-scroll {
  max-height: calc(100vh - 330px);
  min-height: 320px;
  overflow: auto;
  border-radius: var(--radius) var(--radius) 0 0;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.data-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  padding: 0;
  border-bottom: 1px solid var(--border-strong);
  background: var(--bg-panel-2);
  text-align: left;
  white-space: nowrap;
}

.th-inner {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 7px 6px 7px 11px;
}

.th-sort {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 2px 0;
  border: 0;
  background: none;
  color: var(--text-dim);
  font-size: 12px;
  font-weight: 600;
}

.th-sort small {
  color: var(--text-muted);
  font-size: 10.5px;
  font-weight: 400;
}

.th-sort:hover,
.th-sort.active {
  color: var(--accent);
}

.sort-arrow {
  font-size: 8px;
  color: var(--accent);
}

.th-help {
  display: inline-flex;
  flex: 0 0 16px;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 50%;
  background: transparent;
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}

.th-help:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.data-table tbody tr {
  cursor: pointer;
  border-bottom: 1px solid rgba(30, 44, 68, 0.55);
}

.data-table tbody tr:hover {
  background: rgba(77, 163, 255, 0.06);
}

.data-table tbody tr.selected {
  background: rgba(77, 163, 255, 0.13);
}

.data-table td {
  padding: 8px 11px;
  color: var(--text-dim);
  white-space: nowrap;
}

.data-table td.num {
  text-align: right;
  font-family: "Cascadia Code", Consolas, monospace;
  font-size: 12px;
}

.data-table tbody tr.selected td {
  color: var(--text);
}

.name-cell {
  display: inline-block;
  max-width: 178px;
  overflow: hidden;
  color: var(--text);
  text-overflow: ellipsis;
  vertical-align: bottom;
}

.type-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.empty-cell {
  padding: 40px 16px !important;
  color: var(--text-muted) !important;
  text-align: center;
}

.pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  font-size: 12.5px;
}

.pager {
  display: flex;
  align-items: center;
  gap: 6px;
}

.page-indicator {
  min-width: 96px;
  color: var(--text-dim);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.load-error {
  margin-top: 12px;
}

/* ---------- 详情抽屉 ---------- */
.drawer {
  position: fixed;
  top: var(--header-h);
  right: 0;
  bottom: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(440px, 100vw);
  border-left: 1px solid var(--border-strong);
  background: var(--bg-panel);
  box-shadow: -14px 0 40px rgba(0, 0, 0, 0.45);
}

.drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 12px;
  border-bottom: 1px solid var(--border);
}

.drawer-title h2 {
  margin: 2px 0 8px;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
  word-break: break-word;
}

.drawer-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.drawer-close {
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-elev);
  color: var(--text-dim);
  font-size: 18px;
  line-height: 1;
}

.drawer-close:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.drawer-actions {
  padding: 12px 20px;
  border-bottom: 1px solid var(--border);
}

.drawer-body {
  flex: 1;
  padding: 6px 20px 26px;
  overflow-y: auto;
}

.detail-section {
  margin-top: 16px;
}

.detail-section h3 {
  margin-bottom: 6px;
  color: var(--accent);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.detail-row {
  padding: 9px 0;
  border-bottom: 1px solid rgba(30, 44, 68, 0.65);
}

.detail-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.detail-label {
  color: var(--text-dim);
  font-size: 12px;
}

.detail-label small {
  color: var(--text-muted);
  font-size: 11px;
}

.detail-value {
  margin-top: 2px;
  color: var(--text);
  font-size: 13.5px;
  word-break: break-word;
}

.detail-summary {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.raw-json {
  margin-top: 18px;
}

.raw-json summary {
  color: var(--text-dim);
  font-size: 12.5px;
  cursor: pointer;
}

.raw-json .code-block {
  max-height: 300px;
  margin-top: 8px;
  overflow: auto;
  font-size: 11.5px;
}

@media (max-width: 900px) {
  .table-scroll {
    max-height: none;
  }

  .toolbar-right {
    margin-left: 0;
  }
}

@media (max-width: 640px) {
  .drawer {
    top: var(--header-h);
    width: 100vw;
  }
}
</style>
