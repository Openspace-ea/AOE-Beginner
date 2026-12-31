<script setup lang="ts">
import { computed, ref } from 'vue'
import rawData from '../../data/fields.json'

interface FieldItem {
  key: string
  label: string
  unit?: string
  rawKeys: string[]
  group: 'identity' | 'orbit' | 'derived'
  summary: string
  detail: string
  reading: string
  sample: string
}

interface FieldData {
  generatedAt: string
  example: { name: string; norad: number; epoch: string }
  fields: FieldItem[]
}

const data = rawData as FieldData
const keyword = ref('')
const group = ref<'all' | FieldItem['group']>('all')

const groups: Array<{ value: 'all' | FieldItem['group']; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'identity', label: '标识信息' },
  { value: 'orbit', label: '轨道根数' },
  { value: 'derived', label: '派生量' }
]

const groupLabel: Record<FieldItem['group'], string> = {
  identity: '标识信息',
  orbit: '轨道根数',
  derived: '派生量'
}

const filtered = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return data.fields.filter((field) => {
    if (group.value !== 'all' && field.group !== group.value) return false
    if (!q) return true
    const haystack = [field.label, field.key, field.summary, field.detail, field.reading, field.unit ?? '', ...field.rawKeys]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

function groupCount(g: 'all' | FieldItem['group']): number {
  if (g === 'all') return data.fields.length
  return data.fields.filter((f) => f.group === g).length
}
</script>

<template>
  <section class="fe">
    <div class="fe-head">
      <div>
        <p class="fe-eyebrow">Interactive Field Explorer</p>
        <h2 class="fe-title">交互式字段速查</h2>
        <p class="fe-sub">
          共 {{ data.fields.length }} 个字段，示例值来自内置快照中的
          <code>{{ data.example.name }}</code>（NORAD {{ data.example.norad }}，历元 {{ data.example.epoch }}）。
        </p>
      </div>
    </div>

    <div class="fe-toolbar">
      <div class="fe-tabs" role="tablist" aria-label="字段分组">
        <button
          v-for="g in groups"
          :key="g.value"
          type="button"
          class="fe-tab"
          :class="{ active: group === g.value }"
          role="tab"
          :aria-selected="group === g.value"
          @click="group = g.value"
        >
          {{ g.label }}
          <span class="fe-tab-count">{{ groupCount(g.value) }}</span>
        </button>
      </div>
      <input
        v-model="keyword"
        class="fe-search"
        type="search"
        placeholder="搜索字段名、原始字段、含义，例如：BSTAR、倾角、epoch"
        aria-label="搜索字段"
      />
    </div>

    <p class="fe-result">找到 {{ filtered.length }} 个字段</p>

    <div v-if="filtered.length" class="fe-list">
      <article v-for="field in filtered" :key="field.key" class="fe-card">
        <header class="fe-card-head">
          <div class="fe-card-title">
            <span class="fe-badge" :class="'fe-badge--' + field.group">{{ groupLabel[field.group] }}</span>
            <h3>{{ field.label }}</h3>
            <code class="fe-key">{{ field.key }}</code>
          </div>
          <div class="fe-sample" :title="'示例值（' + data.example.name + '）'">
            <span>示例值</span>
            <strong>{{ field.sample }}</strong>
          </div>
        </header>

        <div class="fe-meta">
          <span v-if="field.unit"><em>单位</em>{{ field.unit }}</span>
          <span v-else><em>单位</em>无量纲</span>
          <span class="fe-meta-raw">
            <em>接口原始字段</em>
            <code v-for="key in field.rawKeys" :key="key">{{ key }}</code>
          </span>
        </div>

        <p class="fe-summary">{{ field.summary }}</p>
        <p class="fe-detail">{{ field.detail }}</p>
        <p class="fe-reading"><span>怎么看</span>{{ field.reading }}</p>
      </article>
    </div>

    <div v-else class="fe-empty">
      没有匹配的字段，换个关键词试试。
    </div>
  </section>
</template>

<style scoped>
.fe {
  margin: 26px 0 8px;
  font-size: 14px;
}

.fe-eyebrow {
  margin: 0 0 4px;
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.fe-title {
  margin: 0;
  padding: 0;
  border: 0;
  font-size: 20px;
  color: var(--vp-c-text-1);
}

.fe-sub {
  margin: 6px 0 0;
  color: var(--vp-c-text-2);
  font-size: 13px;
}

.fe-sub code {
  font-family: var(--aoe-mono);
  font-size: 12px;
}

.fe-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
}

.fe-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.fe-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--aoe-border);
  background: var(--aoe-panel);
  color: var(--vp-c-text-2);
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.fe-tab:hover {
  border-color: rgba(77, 163, 255, 0.5);
  color: var(--vp-c-text-1);
}

.fe-tab.active {
  border-color: rgba(77, 163, 255, 0.65);
  background: rgba(77, 163, 255, 0.14);
  color: #d9ecff;
}

.fe-tab-count {
  font-family: var(--aoe-mono);
  font-size: 11px;
  opacity: 0.75;
}

.fe-search {
  flex: 1 1 260px;
  max-width: 380px;
  padding: 8px 13px;
  border-radius: 10px;
  border: 1px solid var(--aoe-border);
  background: #080e19;
  color: var(--vp-c-text-1);
  font-size: 13px;
  outline: none;
  transition: border-color 0.18s ease;
}

.fe-search:focus {
  border-color: rgba(77, 163, 255, 0.65);
}

.fe-search::placeholder {
  color: var(--vp-c-text-3);
}

.fe-result {
  margin: 12px 0 10px;
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.fe-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fe-card {
  border: 1px solid var(--aoe-border);
  border-radius: 14px;
  background: linear-gradient(180deg, #0c1424, #090f1b);
  padding: 16px 18px;
}

.fe-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.fe-card-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.fe-card-title h3 {
  margin: 0;
  font-size: 15px;
  color: var(--vp-c-text-1);
}

.fe-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid transparent;
  white-space: nowrap;
}

.fe-badge--identity {
  color: #8cc4ff;
  background: rgba(77, 163, 255, 0.1);
  border-color: rgba(77, 163, 255, 0.28);
}

.fe-badge--orbit {
  color: #7fe0b1;
  background: rgba(95, 211, 154, 0.1);
  border-color: rgba(95, 211, 154, 0.28);
}

.fe-badge--derived {
  color: #ffc578;
  background: rgba(255, 180, 84, 0.1);
  border-color: rgba(255, 180, 84, 0.28);
}

.fe-key {
  font-family: var(--aoe-mono);
  font-size: 12px;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(77, 163, 255, 0.09);
  color: #8cc4ff;
}

.fe-sample {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 8px;
  background: #080e19;
  border: 1px solid var(--aoe-border);
}

.fe-sample span {
  color: var(--vp-c-text-3);
  font-size: 11px;
}

.fe-sample strong {
  font-family: var(--aoe-mono);
  font-size: 12px;
  color: #d9ecff;
  font-weight: 500;
}

.fe-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 10px;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
}

.fe-meta em {
  font-style: normal;
  color: var(--vp-c-text-3);
  margin-right: 6px;
}

.fe-meta code {
  font-family: var(--aoe-mono);
  font-size: 11.5px;
  margin-right: 5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(44, 66, 100, 0.35);
  color: #b7c9e2;
}

.fe-summary {
  margin: 12px 0 4px;
  color: var(--vp-c-text-1);
  font-size: 13.5px;
  font-weight: 600;
}

.fe-detail {
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.75;
}

.fe-reading {
  margin: 10px 0 0;
  padding: 8px 11px;
  border-radius: 9px;
  background: rgba(95, 211, 154, 0.06);
  border: 1px solid rgba(95, 211, 154, 0.16);
  color: #b7d6c7;
  font-size: 12.5px;
  line-height: 1.7;
}

.fe-reading span {
  display: inline-block;
  margin-right: 7px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(95, 211, 154, 0.14);
  color: #7fe0b1;
  font-size: 11px;
  font-weight: 600;
}

.fe-empty {
  padding: 24px;
  border: 1px dashed var(--aoe-border);
  border-radius: 12px;
  text-align: center;
  color: var(--vp-c-text-3);
  font-size: 13px;
}
</style>
