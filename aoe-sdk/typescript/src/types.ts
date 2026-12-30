/** 空间目标类型：卫星载荷 / 碎片 / 火箭残骸 */
export type CatalogType = 'payload' | 'debris' | 'rocketBody'

export interface CatalogItem {
  id: string
  norad: number
  name: string
  type: CatalogType
  objectId?: string
  epoch?: string
  meanMotion: number
  meanMotionDot?: number
  eccentricity: number
  inclination: number
  raan: number
  argPerigee: number
  meanAnomaly: number
  bstar?: number
  revNum?: number
  sourceObjectType?: string
  /** 接口返回的原始记录 */
  raw?: Record<string, unknown>
}

export interface SnapshotMeta {
  source?: string
  exportedAt?: string
  fetchedAt?: string
  count?: number
  sourceCount?: number
  skipped?: number
}

export interface PullProgress {
  stage: 'validate' | 'request' | 'download' | 'parse' | 'normalize' | 'done'
  label: string
  detail?: string
  bytes?: number
  elapsedMs?: number
}

export interface PullResult {
  items: CatalogItem[]
  meta: SnapshotMeta & { fetchedAt: string; skipped: number }
  rawSample?: unknown
}

export interface DatasetSummary {
  total: number
  counts: Record<CatalogType, number>
  epochMin?: string
  epochMax?: string
  starlinkCount: number
}

export interface DatasetSnapshot {
  items: CatalogItem[]
  meta: SnapshotMeta & { fetchedAt: string; skipped: number }
  summary: DatasetSummary
}

export interface ConnectionTestResult {
  ok: boolean
  message: string
  status?: number
  itemCount?: number
}

export interface AoeClientOptions {
  token: string
  baseUrl?: string
  channel?: string
  timeoutMs?: number
  /** 可注入自定义 fetch（测试或特殊运行环境） */
  fetch?: typeof fetch
}

export type ListParams = Record<string, string | number | undefined>

export interface ListOptions {
  onProgress?: (progress: PullProgress) => void
  signal?: AbortSignal
}
