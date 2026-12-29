<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import type { CatalogItem } from '@/data/catalog'
import { formatFieldValue, getFieldDoc } from '@/data/fields'

const props = defineProps<{
  fieldKey: string | null
  item?: CatalogItem | null
}>()

const emit = defineEmits<{ close: [] }>()

const doc = computed(() => (props.fieldKey ? getFieldDoc(props.fieldKey) : undefined))
const sampleValue = computed(() => {
  if (!doc.value) return '—'
  if (props.item) return formatFieldValue(props.item, doc.value.key)
  return FALLBACK_EXAMPLES[doc.value.key] ?? '—'
})

const FALLBACK_EXAMPLES: Record<string, string> = {
  name: 'STARLINK-5823',
  norad: '25544',
  type: '卫星载荷',
  objectId: '2026-293B',
  epoch: '2026-12-20 01:00:00 UTC',
  meanMotion: '15.50120',
  meanMotionDot: '2.0600e-5',
  eccentricity: '0.0006000',
  inclination: '51.6400°',
  raan: '68.0000°',
  argPerigee: '72.0000°',
  meanAnomaly: '130.0000°',
  bstar: '9.8593e-5',
  revNum: '5532',
  sourceObjectType: 'PAYLOAD',
  period: '92.9',
  altitude: '408',
  perigee: '404',
  apogee: '412'
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.fieldKey) emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="doc" class="modal-mask" @click.self="emit('close')">
      <div class="modal-card" role="dialog" aria-modal="true" :aria-label="`字段说明：${doc.label}`">
        <header class="modal-head">
          <div>
            <p class="modal-eyebrow">字段说明</p>
            <h3>
              {{ doc.label }}
              <span v-if="doc.unit" class="modal-unit">单位：{{ doc.unit }}</span>
            </h3>
          </div>
          <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">×</button>
        </header>

        <div class="modal-body">
          <div class="doc-row">
            <span class="doc-key">接口 / 规范字段名</span>
            <div class="doc-chips">
              <code v-for="key in doc.rawKeys" :key="key" class="inline-code">{{ key }}</code>
            </div>
          </div>
          <div class="doc-row">
            <span class="doc-key">{{ item ? '当前记录的值' : '示例值' }}</span>
            <div class="doc-sample mono">{{ sampleValue }}</div>
          </div>
          <div class="doc-block">
            <h4>它是什么</h4>
            <p>{{ doc.detail }}</p>
          </div>
          <div class="doc-block">
            <h4>怎么读懂它</h4>
            <p>{{ doc.reading }}</p>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(2, 5, 10, 0.78);
}

.modal-card {
  width: min(560px, 100%);
  max-height: min(80vh, 720px);
  overflow-y: auto;
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  background: var(--bg-panel);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
}

.modal-head {
  position: sticky;
  top: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-panel);
}

.modal-eyebrow {
  color: var(--accent);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.modal-head h3 {
  margin-top: 4px;
  font-size: 19px;
  font-weight: 600;
}

.modal-unit {
  margin-left: 10px;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 400;
}

.modal-close {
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

.modal-close:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.modal-body {
  padding: 18px 22px 22px;
}

.doc-row {
  margin-bottom: 14px;
}

.doc-key {
  display: block;
  margin-bottom: 6px;
  color: var(--text-muted);
  font-size: 12px;
}

.doc-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.doc-sample {
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-input);
  color: #cfe0f5;
  font-size: 13px;
  word-break: break-all;
}

.doc-block {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.doc-block h4 {
  margin-bottom: 6px;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.doc-block p {
  color: var(--text-dim);
  font-size: 13.5px;
  line-height: 1.75;
}
</style>
