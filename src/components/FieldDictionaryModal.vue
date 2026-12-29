<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { FIELD_DOCS, type FieldDoc, type FieldGroup } from '@/data/fields'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const GROUPS: { id: FieldGroup; title: string; description: string }[] = [
  { id: 'identity', title: '身份信息', description: '这个目标是谁、数据是什么时候的' },
  { id: 'orbit', title: '轨道根数', description: '描述轨道形状、朝向和卫星位置的核心参数' },
  { id: 'derived', title: '换算结果', description: '由轨道根数直接算出的直观指标' }
]

function docsOf(group: FieldGroup): FieldDoc[] {
  return FIELD_DOCS.filter((doc) => doc.group === group)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-mask" @click.self="emit('close')">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="字段词典">
        <header class="modal-head">
          <div>
            <p class="modal-eyebrow">字段词典</p>
            <h3>AOE 轨道数据字段一览</h3>
            <p class="modal-sub">共 {{ FIELD_DOCS.length }} 个字段。表格中的每一列都能在这里找到解释。</p>
          </div>
          <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">×</button>
        </header>

        <div class="modal-body">
          <section v-for="group in GROUPS" :key="group.id" class="group">
            <div class="group-head">
              <h4>{{ group.title }}</h4>
              <span>{{ group.description }}</span>
            </div>
            <article v-for="doc in docsOf(group.id)" :key="doc.key" class="doc-card">
              <div class="doc-card-head">
                <strong>{{ doc.label }}</strong>
                <span v-if="doc.unit" class="badge">{{ doc.unit }}</span>
                <span class="doc-keys">
                  <code v-for="key in doc.rawKeys" :key="key" class="inline-code">{{ key }}</code>
                </span>
              </div>
              <p class="doc-summary">{{ doc.summary }}</p>
              <p class="doc-detail">{{ doc.detail }}</p>
              <p class="doc-reading"><span>怎么读</span>{{ doc.reading }}</p>
            </article>
          </section>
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
  width: min(860px, 100%);
  max-height: min(86vh, 860px);
  overflow-y: auto;
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  background: var(--bg-panel);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
}

.modal-head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 24px 14px;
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
  font-size: 20px;
  font-weight: 600;
}

.modal-sub {
  margin-top: 4px;
  color: var(--text-dim);
  font-size: 12.5px;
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
  padding: 8px 24px 26px;
}

.group {
  margin-top: 20px;
}

.group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin-bottom: 10px;
}

.group-head h4 {
  color: var(--accent);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.group-head span {
  color: var(--text-muted);
  font-size: 12px;
}

.doc-card {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-elev);
}

.doc-card + .doc-card {
  margin-top: 10px;
}

.doc-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.doc-card-head strong {
  font-size: 14px;
}

.doc-keys {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-left: auto;
}

.doc-summary {
  margin-top: 6px;
  color: var(--text);
  font-size: 13px;
}

.doc-detail {
  margin-top: 4px;
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.7;
}

.doc-reading {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--border);
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.7;
}

.doc-reading span {
  display: inline-block;
  margin-right: 8px;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 11px;
  font-weight: 600;
}
</style>
