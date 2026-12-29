import {
  extractApiMessage,
  extractList,
  normalizeRecords,
  type SnapshotMeta
} from '@/data/aoe'
import type { CatalogItem } from '@/data/catalog'

export interface AoeConfig {
  token: string
  baseUrl: string
  channel: string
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

export class AoeApiError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message)
    this.name = 'AoeApiError'
  }
}

/** 去掉首尾空白与误粘贴的 Bearer 前缀 */
export function cleanToken(value: string): string {
  return value.trim().replace(/^Bearer\s+/i, '').trim()
}

export function normalizeBaseUrl(value: string): string {
  return (value || 'https://spacemapper.cn').trim().replace(/\/+$/, '')
}

export function buildListUrl(config: AoeConfig, params: Record<string, string> = {}): string {
  const url = new URL(`${normalizeBaseUrl(config.baseUrl)}/cgi/orbital/aoe/list`)
  url.searchParams.set('channel', config.channel || 'KY')
  url.searchParams.set('format', 'json')
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.href
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} 秒`
}

/** 拉取 AOE 全量列表；下载阶段逐块读取并回报进度 */
export async function pullAoeData(
  config: AoeConfig,
  onProgress: (progress: PullProgress) => void,
  signal?: AbortSignal
): Promise<PullResult> {
  const startedAt = performance.now()
  onProgress({ stage: 'validate', label: '校验 API Key 与接口地址' })
  const token = cleanToken(config.token)
  if (!token) {
    throw new AoeApiError('还没有填写 API Key。请在上方输入你的 Token，或先使用内置示例快照。')
  }
  if (/\s/.test(token)) {
    throw new AoeApiError('API Key 中间包含空白字符，请检查是否复制完整。')
  }
  let url: string
  try {
    url = buildListUrl(config)
  } catch {
    throw new AoeApiError('接口地址格式不正确，请检查 Base URL（默认 https://spacemapper.cn）。')
  }

  onProgress({ stage: 'request', label: '发起请求', detail: url })
  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      cache: 'no-store',
      signal
    })
  } catch (cause) {
    if (signal?.aborted) throw new AoeApiError('已取消拉取。')
    throw new AoeApiError(
      '无法连接到 AOE 接口，请检查网络连接或 Base URL 是否正确。',
      cause instanceof Error ? cause.message : String(cause)
    )
  }

  if (response.status === 401 || response.status === 403) {
    throw new AoeApiError(
      `鉴权失败（HTTP ${response.status}）：API Key 无效、已过期，或 Token 申请尚未通过审核。`,
      '请回到个人中心确认 Token 是否完整，以及是否已开通 AOE 接口权限。'
    )
  }
  if (!response.ok) {
    const snippet = await response.text().catch(() => '')
    throw new AoeApiError(
      `接口返回异常状态 HTTP ${response.status}`,
      snippet ? snippet.slice(0, 200) : undefined
    )
  }

  // 流式读取响应体，让等待过程可见
  let text = ''
  if (response.body) {
    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    const chunks: string[] = []
    let received = 0
    let lastReport = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        received += value.byteLength
        chunks.push(decoder.decode(value, { stream: true }))
        const now = performance.now()
        if (now - lastReport > 100) {
          lastReport = now
          onProgress({
            stage: 'download',
            label: '正在接收 AOE 数据',
            detail: `已接收 ${formatBytes(received)} · 已用时 ${formatSeconds(now - startedAt)}`,
            bytes: received,
            elapsedMs: now - startedAt
          })
        }
      }
    }
    chunks.push(decoder.decode())
    text = chunks.join('')
    onProgress({
      stage: 'download',
      label: '数据接收完成',
      detail: `共接收 ${formatBytes(received)} · 耗时 ${formatSeconds(performance.now() - startedAt)}`,
      bytes: received,
      elapsedMs: performance.now() - startedAt
    })
  } else {
    text = await response.text()
  }

  onProgress({ stage: 'parse', label: '解析 JSON 数据' })
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch {
    throw new AoeApiError(
      '接口返回的内容不是合法 JSON，可能被网关拦截或 Token 权限不足。',
      text.slice(0, 200)
    )
  }

  const records = extractList(payload)
  if (!records.length) {
    const { msg } = extractApiMessage(payload)
    throw new AoeApiError(
      msg ? `接口返回提示：${msg}` : '接口返回了空列表，请检查 channel 参数或稍后重试。',
      msg ? '常见原因：API Key 无效、未登录授权、或该通道暂无数据。' : undefined
    )
  }

  onProgress({
    stage: 'normalize',
    label: '清洗与归一化字段',
    detail: `共 ${records.length.toLocaleString()} 条原始记录`
  })
  // 让出一帧，确保进度文案先渲染出来
  await new Promise((resolve) => setTimeout(resolve, 30))
  const result = normalizeRecords(records)
  if (!result.items.length) {
    throw new AoeApiError(
      '接口有返回数据，但没有一条包含有效的轨道根数（NORAD 编号、历元、平运动）。',
      '请确认请求的是 AOE 轨道列表接口，且 format=json。'
    )
  }

  const fetchedAt = new Date().toISOString()
  onProgress({
    stage: 'done',
    label: '完成',
    detail: `有效 ${result.items.length.toLocaleString()} 条，跳过 ${result.skipped} 条`
  })
  return {
    items: result.items,
    meta: {
      source: 'AOE (spacemapper) 实时接口',
      exportedAt: fetchedAt,
      fetchedAt,
      count: result.items.length,
      sourceCount: records.length,
      skipped: result.skipped
    },
    rawSample: records[0]
  }
}

/** 用单个目标（国际空间站 25544）探测 Token 是否可用 */
export async function testConnection(
  config: AoeConfig,
  signal?: AbortSignal
): Promise<{ ok: boolean; message: string }> {
  const token = cleanToken(config.token)
  if (!token) return { ok: false, message: '请先填写 API Key。' }
  let url: string
  try {
    url = buildListUrl(config, { catId: '25544' })
  } catch {
    return { ok: false, message: '接口地址格式不正确，请检查 Base URL。' }
  }
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      signal
    })
    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: `鉴权失败（HTTP ${response.status}）：API Key 无效或无权限。` }
    }
    if (!response.ok) {
      return { ok: false, message: `接口返回 HTTP ${response.status}，请稍后重试。` }
    }
    const payload: unknown = await response.json().catch(() => null)
    const list = extractList(payload)
    if (list.length > 0) {
      return { ok: true, message: `连接成功：已取到国际空间站（25544）的轨道数据。` }
    }
    const { code, msg } = extractApiMessage(payload)
    if (msg && (code === undefined || code !== 0)) {
      return { ok: false, message: `接口返回提示：${msg}` }
    }
    return { ok: true, message: '连接成功：接口可访问（该通道未返回 25544，可继续拉取全量列表）。' }
  } catch (cause) {
    if (signal?.aborted) return { ok: false, message: '已取消测试。' }
    return {
      ok: false,
      message: `无法连接接口：${cause instanceof Error ? cause.message : String(cause)}`
    }
  }
}
