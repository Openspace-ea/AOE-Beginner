<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import LoadingPanel from '@/components/LoadingPanel.vue'
import { formatUtc } from '@/data/aoe'
import { TYPE_COLOR, TYPE_LABEL } from '@/data/catalog'
import {
  cleanToken,
  testConnection,
  type AoeConfig,
  type PullProgress
} from '@/services/aoeApi'
import {
  aoeState,
  importDatasetFile,
  loadDemoDataset,
  pullDataset,
  saveConfig,
  setStep
} from '@/stores/aoeStore'

const router = useRouter()

const tokenInput = ref(aoeState.config.token)
const baseUrlInput = ref(aoeState.config.baseUrl)
const showToken = ref(false)
const advancedOpen = ref(false)
const savedHint = ref('')

const testState = reactive<{ testing: boolean; ok: boolean | null; message: string }>({
  testing: false,
  ok: null,
  message: ''
})

interface StageDef {
  stage: string
  label: string
}

interface LoadingStep {
  label: string
  detail?: string
  status: 'pending' | 'active' | 'done' | 'error'
}

const PULL_STAGES: StageDef[] = [
  { stage: 'validate', label: '校验 API Key 与接口地址' },
  { stage: 'request', label: '发起请求' },
  { stage: 'download', label: '下载 AOE 数据' },
  { stage: 'parse', label: '解析 JSON' },
  { stage: 'normalize', label: '清洗与归一化字段' },
  { stage: 'done', label: '完成' }
]

const DEMO_STAGES: StageDef[] = [
  { stage: 'request', label: '请求内置示例快照' },
  { stage: 'download', label: '读取快照文件' },
  { stage: 'parse', label: '解析 JSON' },
  { stage: 'normalize', label: '校验并整理轨道数据' },
  { stage: 'done', label: '完成' }
]

function initialSteps(stages: StageDef[]): LoadingStep[] {
  return stages.map((stage) => ({ label: stage.label, status: 'pending' }))
}

function applyProgress(stages: StageDef[], progress: PullProgress): LoadingStep[] {
  const currentIndex = stages.findIndex((stage) => stage.stage === progress.stage)
  return stages.map((stage, index) => {
    if (index < currentIndex) return { label: stage.label, status: 'done' }
    if (index === currentIndex) {
      return {
        label: stage.label,
        detail: progress.detail ?? progress.label,
        status: progress.stage === 'done' ? 'done' : 'active'
      }
    }
    return { label: stage.label, status: 'pending' }
  })
}

function markActiveError(steps: LoadingStep[]): LoadingStep[] {
  let marked = false
  return steps.map((step) => {
    if (!marked && step.status === 'active') {
      marked = true
      return { ...step, status: 'error' }
    }
    return step
  })
}

const pulling = ref(false)
const pullSteps = ref<LoadingStep[]>(initialSteps(PULL_STAGES))
const pullElapsed = ref(0)
const pullError = ref('')
const pullHint = ref('')
const pulledJustNow = ref(false)
let pullTimer: number | undefined

const demoLoading = ref(false)
const demoSteps = ref<LoadingStep[]>(initialSteps(DEMO_STAGES))
const demoElapsed = ref(0)
const demoError = ref('')
let demoTimer: number | undefined

const fileError = ref('')

function startTimer(target: typeof pullElapsed): void {
  target.value = 0
  const startedAt = performance.now()
  const timer = window.setInterval(() => {
    target.value = performance.now() - startedAt
  }, 100)
  if (target === pullElapsed) pullTimer = timer
  else demoTimer = timer
}

function stopTimer(which: 'pull' | 'demo'): void {
  if (which === 'pull' && pullTimer) {
    window.clearInterval(pullTimer)
    pullTimer = undefined
  }
  if (which === 'demo' && demoTimer) {
    window.clearInterval(demoTimer)
    demoTimer = undefined
  }
}

onBeforeUnmount(() => {
  stopTimer('pull')
  stopTimer('demo')
})

function currentConfig(): AoeConfig {
  return {
    token: cleanToken(tokenInput.value),
    baseUrl: baseUrlInput.value.trim() || 'https://spacemapper.cn',
    channel: 'KY'
  }
}

function persist(): void {
  saveConfig(currentConfig())
  savedHint.value = '已保存（仅本次页面有效）'
  window.setTimeout(() => {
    if (savedHint.value) savedHint.value = ''
  }, 2200)
}

function onTokenInput(): void {
  testState.ok = null
  testState.message = ''
}

async function runTest(): Promise<void> {
  if (testState.testing) return
  testState.testing = true
  testState.ok = null
  testState.message = '正在请求接口测试 Token…'
  const result = await testConnection(currentConfig())
  testState.testing = false
  testState.ok = result.ok
  testState.message = result.message
  if (result.ok) {
    saveConfig(currentConfig())
    setStep('token', true)
  }
}

async function runPull(): Promise<void> {
  if (pulling.value) return
  persist()
  pulling.value = true
  pulledJustNow.value = false
  pullError.value = ''
  pullHint.value = ''
  pullSteps.value = initialSteps(PULL_STAGES)
  startTimer(pullElapsed)
  try {
    await pullDataset((progress) => {
      pullSteps.value = applyProgress(PULL_STAGES, progress)
    })
    pulledJustNow.value = true
  } catch (cause) {
    pullSteps.value = markActiveError(pullSteps.value)
    pullError.value = cause instanceof Error ? cause.message : String(cause)
    pullHint.value = typeof (cause as { hint?: unknown })?.hint === 'string' ? String((cause as { hint?: string }).hint) : ''
  } finally {
    stopTimer('pull')
    pulling.value = false
  }
}

async function runDemo(): Promise<void> {
  if (demoLoading.value) return
  demoLoading.value = true
  pulledJustNow.value = false
  demoError.value = ''
  demoSteps.value = initialSteps(DEMO_STAGES)
  startTimer(demoElapsed)
  try {
    await loadDemoDataset((progress) => {
      demoSteps.value = applyProgress(DEMO_STAGES, progress)
    })
  } catch (cause) {
    demoSteps.value = markActiveError(demoSteps.value)
    demoError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    stopTimer('demo')
    demoLoading.value = false
  }
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  fileError.value = ''
  pulledJustNow.value = false
  try {
    await importDatasetFile(file)
  } catch (cause) {
    fileError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    input.value = ''
  }
}

const dataset = computed(() => aoeState.dataset)
const rawPreview = computed(() => {
  const sample = dataset.value?.rawSample
  if (!sample) return ''
  return JSON.stringify(sample, null, 2)
})
const typeEntries = computed(() => {
  const summary = dataset.value?.summary
  if (!summary) return []
  return (['payload', 'debris', 'rocketBody'] as const).map((type) => ({
    type,
    label: TYPE_LABEL[type],
    color: TYPE_COLOR[type],
    count: summary.counts[type]
  }))
})
</script>

<template>
  <div class="page connect">
    <header class="page-head">
      <p class="eyebrow">第二步 · 配置 API Key 并拉取 AOE 数据</p>
      <h1>把你的 API Key 接上 AOE 数据源</h1>
      <p class="lead">
        填入上一步拿到的 API Token，点击拉取即可从太空地图获取 AOE 轨道列表。
        Token 只保存在当前页面内存中（刷新即清除，不写入浏览器存储），请求直接从浏览器发往 spacemapper.cn，不经过任何第三方服务器。
      </p>
    </header>

    <section class="card">
      <div class="card-head">
        <h2 class="card-title">API Key 配置</h2>
        <span v-if="savedHint" class="badge badge-success">{{ savedHint }}</span>
      </div>

      <div class="form-grid">
        <div class="form-row">
          <label class="field-label" for="token-input">API Token</label>
          <div class="token-row">
            <input
              id="token-input"
              v-model="tokenInput"
              class="input mono"
              :type="showToken ? 'text' : 'password'"
              placeholder="粘贴你的 API Token（不需要加 Bearer 前缀）"
              autocomplete="off"
              spellcheck="false"
              @input="onTokenInput"
            >
            <button class="btn btn-ghost btn-sm" type="button" @click="showToken = !showToken">
              {{ showToken ? '隐藏' : '显示' }}
            </button>
          </div>
          <p class="hint">
            还没有 Token？<router-link to="/apply">查看申请步骤 →</router-link>
            　Token 仅保存在当前页面内存，刷新页面后需重新填写。
          </p>
        </div>

      </div>

      <button class="advanced-toggle" type="button" @click="advancedOpen = !advancedOpen">
        {{ advancedOpen ? '收起高级设置 ▲' : '高级设置（接口地址）▼' }}
      </button>
      <div v-if="advancedOpen" class="form-row advanced">
        <label class="field-label" for="base-input">接口 Base URL</label>
        <input id="base-input" v-model="baseUrlInput" class="input mono" placeholder="https://spacemapper.cn" spellcheck="false">
        <p class="hint">默认使用官方地址 https://spacemapper.cn，一般无需修改。</p>
      </div>

      <div class="actions">
        <button class="btn" type="button" :disabled="testState.testing || pulling" @click="runTest">
          <span v-if="testState.testing" class="spinner" />
          {{ testState.testing ? '测试中…' : '测试连接' }}
        </button>
        <button class="btn btn-primary" type="button" :disabled="pulling" @click="runPull">
          <span v-if="pulling" class="spinner" />
          {{ pulling ? '正在拉取…' : '保存并拉取 AOE 数据' }}
        </button>
        <button class="btn btn-ghost" type="button" :disabled="pulling" @click="persist">仅保存配置</button>
      </div>

      <div
        v-if="testState.message"
        class="test-result"
        :class="testState.ok === true ? 'notice notice-success' : testState.ok === false ? 'notice notice-danger' : 'notice'"
      >
        {{ testState.message }}
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2 class="card-title">拉取进度与结果</h2>
        <span v-if="dataset" class="badge badge-accent">{{ dataset.label }} · {{ dataset.summary.total.toLocaleString() }} 条</span>
      </div>

      <LoadingPanel
        v-if="pulling || pullError"
        :title="pulling ? '正在拉取 AOE 数据' : '拉取失败'"
        :steps="pullSteps"
        :elapsed-ms="pulling ? pullElapsed : undefined"
      />

      <div v-if="pullError" class="error-box">
        <p class="error-title">{{ pullError }}</p>
        <p v-if="pullHint" class="error-hint">{{ pullHint }}</p>
        <ul class="error-tips">
          <li>确认 API Token 已完整复制，且没有多余空格或换行。</li>
          <li>确认申请已通过审核，账号已开通 AOE 接口权限。</li>
          <li>检查网络是否可访问 spacemapper.cn；如仍失败，可先用内置示例快照继续学习。</li>
        </ul>
      </div>

      <div v-if="dataset" class="result">
        <div v-if="pulledJustNow" class="notice notice-success">拉取成功！数据已加载，可以进入表格页查看每个字段的含义。</div>
        <dl class="summary-grid">
          <div>
            <dt>数据来源</dt>
            <dd>{{ dataset.sourceNote || dataset.label }}</dd>
          </div>
          <div>
            <dt>{{ dataset.source === 'api' ? '拉取时间（UTC）' : '快照导出时间（UTC）' }}</dt>
            <dd>{{ formatUtc(dataset.source === 'api' ? dataset.fetchedAt : dataset.exportedAt || dataset.fetchedAt) }}</dd>
          </div>
          <div>
            <dt>有效记录</dt>
            <dd>{{ dataset.summary.total.toLocaleString() }} 条</dd>
          </div>
          <div>
            <dt>通道 / 跳过</dt>
            <dd>{{ dataset.channel || '—' }} / 跳过 {{ dataset.skipped ?? 0 }} 条</dd>
          </div>
        </dl>
        <div class="type-chips">
          <span v-for="entry in typeEntries" :key="entry.type" class="badge">
            <span class="chip-dot" :style="{ background: entry.color }" />
            {{ entry.label }} {{ entry.count.toLocaleString() }}
          </span>
          <span class="badge">星链 {{ dataset.summary.starlinkCount.toLocaleString() }}</span>
        </div>

        <details v-if="rawPreview" class="raw-preview">
          <summary>查看接口返回的第一条原始记录（对照字段用）</summary>
          <pre class="code-block">{{ rawPreview }}</pre>
        </details>

        <div class="next-actions">
          <button class="btn btn-primary" type="button" @click="router.push('/table')">下一步：用表格读懂字段 →</button>
          <button class="btn" type="button" @click="router.push('/earth')">直接去 3D 地球看卫星 →</button>
        </div>
      </div>

      <p v-else-if="!pulling && !pullError" class="empty-hint dim">
        还没有数据。填入 Token 后点击「保存并拉取 AOE 数据」，或者在下方加载内置示例快照。
      </p>
    </section>

    <section class="card demo-card">
      <h2 class="card-title">没有 Token？先用示例数据体验</h2>
      <p class="dim">
        内置示例快照来自太空地图 AOE 接口的历史导出（含保留的碎片基线），仅用于学习与演示。
        加载后表格页和 3D 地球页都可以正常使用。
      </p>
      <div class="demo-actions">
        <button class="btn" type="button" :disabled="demoLoading" @click="runDemo">
          <span v-if="demoLoading" class="spinner" />
          {{ demoLoading ? '正在加载示例快照…' : '加载内置示例快照' }}
        </button>
        <label class="btn btn-ghost file-btn">
          导入本地 JSON 文件
          <input type="file" accept=".json,application/json" :disabled="demoLoading" @change="onFileChange">
        </label>
      </div>

      <LoadingPanel
        v-if="demoLoading || demoError"
        class="demo-progress"
        :title="demoLoading ? '正在加载示例快照' : '示例快照加载失败'"
        :steps="demoSteps"
        :elapsed-ms="demoLoading ? demoElapsed : undefined"
      />
      <div v-if="demoError || fileError" class="notice notice-danger demo-error">{{ demoError || fileError }}</div>
    </section>
  </div>
</template>

<style scoped>
.connect {
  max-width: 980px;
}

.card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.card-head .card-title {
  margin-bottom: 0;
}

.form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
}

.form-row {
  min-width: 0;
}

.token-row {
  display: flex;
  gap: 8px;
}

.token-row .input {
  flex: 1;
  min-width: 0;
}

.hint {
  margin-top: 6px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.advanced-toggle {
  margin-top: 14px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-dim);
  font-size: 12.5px;
}

.advanced-toggle:hover {
  color: var(--accent);
}

.advanced {
  margin-top: 10px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.test-result {
  margin-top: 14px;
  word-break: break-word;
}

.error-box {
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid rgba(255, 107, 107, 0.4);
  border-radius: 10px;
  background: rgba(255, 107, 107, 0.07);
}

.error-title {
  color: #ffc4c4;
  font-size: 13.5px;
  font-weight: 600;
  word-break: break-word;
}

.error-hint {
  margin-top: 4px;
  color: var(--text-dim);
  font-size: 12.5px;
}

.error-tips {
  margin: 10px 0 0;
  padding-left: 18px;
  color: var(--text-dim);
  font-size: 12.5px;
  line-height: 1.8;
}

.result {
  margin-top: 16px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 14px 0 0;
}

.summary-grid > div {
  padding: 11px 13px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg-elev);
}

.summary-grid dt {
  color: var(--text-muted);
  font-size: 12px;
}

.summary-grid dd {
  margin: 4px 0 0;
  font-size: 13.5px;
  word-break: break-word;
}

.type-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.chip-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.raw-preview {
  margin-top: 14px;
}

.raw-preview summary {
  color: var(--text-dim);
  font-size: 13px;
  cursor: pointer;
}

.raw-preview .code-block {
  max-height: 320px;
  margin-top: 10px;
  overflow: auto;
}

.next-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.empty-hint {
  font-size: 13px;
}

.demo-card .dim {
  font-size: 13px;
  line-height: 1.75;
}

.demo-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.file-btn {
  position: relative;
  overflow: hidden;
}

.file-btn input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.demo-progress {
  margin-top: 14px;
}

.demo-error {
  margin-top: 12px;
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }

  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
