import { reactive } from 'vue'
import type { CatalogItem } from '@/data/catalog'
import {
  normalizeRecords,
  parseDatasetPayload,
  summarizeItems,
  type DatasetSummary
} from '@/data/aoe'
import {
  cleanToken,
  normalizeBaseUrl,
  pullAoeData,
  type AoeConfig,
  type PullProgress
} from '@/services/aoeApi'

export type DatasetSource = 'api' | 'demo' | 'file'

export interface Dataset {
  source: DatasetSource
  label: string
  items: CatalogItem[]
  summary: DatasetSummary
  exportedAt?: string
  fetchedAt: string
  channel?: string
  sourceNote?: string
  skipped?: number
  rawSample?: unknown
}

export interface StepProgress {
  account: boolean
  token: boolean
  fetched: boolean
  table: boolean
  earth: boolean
}

const CONFIG_KEY = 'aoe-beginner-config'
const PROGRESS_KEY = 'aoe-beginner-progress'

function defaultConfig(): AoeConfig {
  return { token: '', baseUrl: 'https://spacemapper.cn', channel: 'KY' }
}

function loadConfig(): AoeConfig {
  try {
    const text = localStorage.getItem(CONFIG_KEY)
    if (!text) return defaultConfig()
    const parsed = JSON.parse(text) as Partial<AoeConfig>
    return {
      token: typeof parsed.token === 'string' ? parsed.token : '',
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl ? parsed.baseUrl : 'https://spacemapper.cn',
      channel: typeof parsed.channel === 'string' && parsed.channel ? parsed.channel : 'KY'
    }
  } catch {
    return defaultConfig()
  }
}

function loadProgress(): StepProgress {
  try {
    const text = localStorage.getItem(PROGRESS_KEY)
    if (!text) return { account: false, token: false, fetched: false, table: false, earth: false }
    const parsed = JSON.parse(text) as Partial<StepProgress>
    return {
      account: Boolean(parsed.account),
      token: Boolean(parsed.token),
      fetched: Boolean(parsed.fetched),
      table: Boolean(parsed.table),
      earth: Boolean(parsed.earth)
    }
  } catch {
    return { account: false, token: false, fetched: false, table: false, earth: false }
  }
}

export const aoeState = reactive({
  config: loadConfig(),
  progress: loadProgress(),
  dataset: null as Dataset | null,
  loading: false,
  error: ''
})

export function saveConfig(patch: Partial<AoeConfig>): void {
  aoeState.config = {
    token: patch.token !== undefined ? cleanToken(patch.token) : aoeState.config.token,
    baseUrl: patch.baseUrl !== undefined ? normalizeBaseUrl(patch.baseUrl) : aoeState.config.baseUrl,
    channel: patch.channel !== undefined ? patch.channel : aoeState.config.channel
  }
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(aoeState.config))
  } catch {
    // 隐私模式下存储不可用：仅本次会话有效
  }
}

export function clearToken(): void {
  saveConfig({ token: '' })
}

export function setStep(step: keyof StepProgress, done = true): void {
  if (aoeState.progress[step] === done) return
  aoeState.progress[step] = done
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(aoeState.progress))
  } catch {
    // 忽略隐私模式下存储不可用
  }
}

/** 切换当前生效的数据集（用于在 3D 教学页里切换数据来源） */
export function setActiveDataset(dataset: Dataset | null): void {
  aoeState.dataset = dataset
}

function buildDataset(
  source: DatasetSource,
  label: string,
  items: CatalogItem[],
  extra: Partial<Dataset>
): Dataset {
  const dataset: Dataset = {
    source,
    label,
    items,
    summary: summarizeItems(items),
    fetchedAt: extra.fetchedAt ?? new Date().toISOString(),
    ...extra
  }
  aoeState.dataset = dataset
  return dataset
}

/** 拉取 AOE 实时接口数据并写入全局状态 */
export async function pullDataset(onProgress: (progress: PullProgress) => void): Promise<Dataset> {
  aoeState.loading = true
  aoeState.error = ''
  try {
    saveConfig({ token: aoeState.config.token })
    const result = await pullAoeData(aoeState.config, onProgress)
    setStep('token', true)
    setStep('fetched', true)
    const dataset = buildDataset('api', 'AOE 实时接口', result.items, {
      exportedAt: result.meta.exportedAt,
      fetchedAt: result.meta.fetchedAt,
      channel: aoeState.config.channel,
      sourceNote: result.meta.source,
      skipped: result.meta.skipped,
      rawSample: result.rawSample
    })
    return dataset
  } catch (cause) {
    aoeState.error = cause instanceof Error ? cause.message : String(cause)
    throw cause
  } finally {
    aoeState.loading = false
  }
}

/** 加载项目内置示例快照（离线可用，用于没有 Token 时体验后续步骤） */
export async function loadDemoDataset(onProgress?: (progress: PullProgress) => void): Promise<Dataset> {
  aoeState.loading = true
  aoeState.error = ''
  const startedAt = performance.now()
  try {
    onProgress?.({ stage: 'request', label: '请求内置示例快照' })
    const url = `${import.meta.env.BASE_URL}data/aoeSnapshot.json`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`示例快照加载失败（HTTP ${response.status}）`)

    onProgress?.({ stage: 'download', label: '读取示例快照文件' })
    const text = await response.text()
    const elapsed = performance.now() - startedAt
    onProgress?.({
      stage: 'download',
      label: '示例快照读取完成',
      detail: `${(text.length / 1024 / 1024).toFixed(2)} MB · 耗时 ${(elapsed / 1000).toFixed(1)} 秒`,
      bytes: text.length,
      elapsedMs: elapsed
    })

    onProgress?.({ stage: 'parse', label: '解析示例快照' })
    await new Promise((resolve) => setTimeout(resolve, 30))
    const payload: unknown = JSON.parse(text)
    const { records, meta } = parseDatasetPayload(payload)

    onProgress?.({ stage: 'normalize', label: '校验并整理轨道数据', detail: `共 ${records.length.toLocaleString()} 条` })
    await new Promise((resolve) => setTimeout(resolve, 30))
    const result = normalizeRecords(records)
    if (!result.items.length) throw new Error('示例快照中没有有效的轨道数据')

    const fetchedAt = new Date().toISOString()
    onProgress?.({ stage: 'done', label: '完成', detail: `有效 ${result.items.length.toLocaleString()} 条` })
    setStep('fetched', true)
    return buildDataset('demo', '内置示例快照', result.items, {
      exportedAt: meta.exportedAt,
      fetchedAt,
      channel: 'KY',
      sourceNote: meta.source ?? 'AOE (spacemapper) 快照',
      skipped: result.skipped,
      rawSample: records[0]
    })
  } catch (cause) {
    aoeState.error = cause instanceof Error ? cause.message : String(cause)
    throw cause
  } finally {
    aoeState.loading = false
  }
}

/** 导入用户本地保存的 JSON（示例快照格式或接口原始响应均可） */
export async function importDatasetFile(file: File): Promise<Dataset> {
  aoeState.loading = true
  aoeState.error = ''
  try {
    const text = await file.text()
    let payload: unknown
    try {
      payload = JSON.parse(text)
    } catch {
      throw new Error('文件不是合法的 JSON，请确认它是 AOE 接口返回或导出的快照文件。')
    }
    const { records, meta } = parseDatasetPayload(payload)
    const result = normalizeRecords(records)
    if (!result.items.length) throw new Error('文件中没有找到有效的 AOE 轨道记录。')
    setStep('fetched', true)
    return buildDataset('file', `本地文件：${file.name}`, result.items, {
      exportedAt: meta.exportedAt,
      fetchedAt: new Date().toISOString(),
      sourceNote: meta.source ?? '本地导入文件',
      skipped: result.skipped,
      rawSample: records[0]
    })
  } catch (cause) {
    aoeState.error = cause instanceof Error ? cause.message : String(cause)
    throw cause
  } finally {
    aoeState.loading = false
  }
}

/** 进入表格或 3D 页时确保有数据：没有则自动加载示例快照 */
export async function ensureDataset(
  onProgress?: (progress: PullProgress) => void
): Promise<Dataset> {
  if (aoeState.dataset) return aoeState.dataset
  return loadDemoDataset(onProgress)
}
