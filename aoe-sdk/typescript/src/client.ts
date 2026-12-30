import { AoeApiError } from './errors.js'
import {
  cleanToken,
  extractApiMessage,
  extractList,
  normalizeBaseUrl,
  normalizeRecords,
  summarizeItems
} from './normalize.js'
import type {
  AoeClientOptions,
  CatalogItem,
  ConnectionTestResult,
  DatasetSnapshot,
  ListOptions,
  ListParams,
  PullProgress,
  PullResult
} from './types.js'

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} 秒`
}

/** AOE 轨道数据客户端 */
export class AoeClient {
  readonly token: string
  readonly baseUrl: string
  readonly channel: string
  readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: AoeClientOptions) {
    if (!options || typeof options !== 'object') {
      throw new AoeApiError('创建 AoeClient 需要传入 options（至少包含 token）。')
    }
    this.token = cleanToken(options.token)
    this.baseUrl = normalizeBaseUrl(options.baseUrl)
    this.channel = (options.channel || 'KY').trim()
    this.timeoutMs = options.timeoutMs ?? 60000
    const fetchImpl = options.fetch ?? globalThis.fetch
    if (typeof fetchImpl !== 'function') {
      throw new AoeApiError(
        '当前运行环境没有 fetch，请使用 Node.js 18+，或在 options 中传入 fetch 实现。'
      )
    }
    this.fetchImpl = fetchImpl
  }

  /** 生成列表接口 URL，便于调试 */
  buildListUrl(params: ListParams = {}): string {
    let url: URL
    try {
      url = new URL(`${this.baseUrl}/cgi/orbital/aoe/list`)
    } catch (cause) {
      throw new AoeApiError('接口地址格式不正确，请检查 baseUrl（默认 https://spacemapper.cn）。', {
        cause
      })
    }
    url.searchParams.set('channel', this.channel)
    url.searchParams.set('format', 'json')
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value))
      }
    }
    return url.href
  }

  private assertToken(): void {
    if (!this.token) {
      throw new AoeApiError('还没有填写 API Key，请传入 token。')
    }
    if (/\s/.test(this.token)) {
      throw new AoeApiError('API Key 中间包含空白字符，请检查是否复制完整。')
    }
  }

  /** 发起请求并返回解析后的 JSON */
  private async request(
    params: ListParams,
    signal?: AbortSignal
  ): Promise<{ payload: unknown; text: string }> {
    const url = this.buildListUrl(params)
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, this.timeoutMs)
    const onExternalAbort = (): void => controller.abort()
    if (signal) {
      if (signal.aborted) controller.abort()
      else signal.addEventListener('abort', onExternalAbort, { once: true })
    }

    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/json'
        },
        signal: controller.signal
      })
    } catch (cause) {
      if (timedOut) {
        throw new AoeApiError(`请求超时（${this.timeoutMs} ms），请检查网络或稍后重试。`, {
          cause
        })
      }
      if (signal?.aborted) {
        throw new AoeApiError('已取消请求。', { cause })
      }
      throw new AoeApiError('无法连接到 AOE 接口，请检查网络连接或 baseUrl 是否正确。', {
        hint: cause instanceof Error ? cause.message : String(cause),
        cause
      })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onExternalAbort)
    }

    if (response.status === 401 || response.status === 403) {
      throw new AoeApiError(
        `鉴权失败（HTTP ${response.status}）：API Key 无效、已过期，或 Token 申请尚未通过审核。`,
        {
          status: response.status,
          hint: '请确认 Token 是否完整，以及是否已开通 AOE 接口权限。'
        }
      )
    }
    if (!response.ok) {
      const snippet = await response.text().catch(() => '')
      throw new AoeApiError(`接口返回异常状态 HTTP ${response.status}`, {
        status: response.status,
        hint: snippet ? snippet.slice(0, 200) : undefined
      })
    }

    let text: string
    try {
      text = await response.text()
    } catch (cause) {
      if (timedOut) {
        throw new AoeApiError(`请求超时（${this.timeoutMs} ms），请检查网络或稍后重试。`, {
          cause
        })
      }
      if (signal?.aborted) {
        throw new AoeApiError('已取消请求。', { cause })
      }
      throw new AoeApiError('读取响应内容失败，请检查网络连接后重试。', { cause })
    }
    let payload: unknown
    try {
      payload = JSON.parse(text)
    } catch (cause) {
      throw new AoeApiError('接口返回的内容不是合法 JSON，可能被网关拦截或 Token 权限不足。', {
        hint: text.slice(0, 200),
        cause
      })
    }
    return { payload, text }
  }

  private async fetchRecords(params: ListParams, signal?: AbortSignal): Promise<unknown[]> {
    this.assertToken()
    const { payload } = await this.request(params, signal)
    const records = extractList(payload)
    if (!records.length) {
      const { code, msg } = extractApiMessage(payload)
      if (msg && (code === undefined || code !== 0)) {
        throw new AoeApiError(`接口返回提示：${msg}`, {
          hint: '常见原因：API Key 无效、未登录授权、或该通道暂无数据。'
        })
      }
    }
    return records
  }

  /** 拉取 AOE 列表并归一化 */
  async list(params: ListParams = {}, options: ListOptions = {}): Promise<PullResult> {
    const startedAt = performance.now()
    const report = (progress: PullProgress): void => {
      options.onProgress?.(progress)
    }
    report({ stage: 'validate', label: '校验 API Key 与接口地址' })
    this.assertToken()
    const url = this.buildListUrl(params)

    report({ stage: 'request', label: '发起请求', detail: url })
    const { payload } = await this.request(params, options.signal)

    const elapsed = performance.now() - startedAt
    report({
      stage: 'download',
      label: '数据接收完成',
      detail: `耗时 ${formatSeconds(elapsed)}`,
      elapsedMs: elapsed
    })

    report({ stage: 'parse', label: '解析 JSON 数据' })
    const records = extractList(payload)
    if (!records.length) {
      const { msg } = extractApiMessage(payload)
      throw new AoeApiError(
        msg ? `接口返回提示：${msg}` : '接口返回了空列表，请检查参数或稍后重试。',
        {
          hint: msg ? '常见原因：API Key 无效、未登录授权、或该通道暂无数据。' : undefined
        }
      )
    }

    report({
      stage: 'normalize',
      label: '清洗与归一化字段',
      detail: `共 ${records.length} 条原始记录`
    })
    const result = normalizeRecords(records)
    if (!result.items.length) {
      throw new AoeApiError(
        '接口有返回数据，但没有一条包含有效的轨道根数（NORAD 编号、历元、平运动）。',
        { hint: '请确认请求的是 AOE 轨道列表接口，且 format=json。' }
      )
    }

    const fetchedAt = new Date().toISOString()
    report({
      stage: 'done',
      label: '完成',
      detail: `有效 ${result.items.length} 条，跳过 ${result.skipped} 条`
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

  /** 用单个目标（默认国际空间站 25544）探测 Token 是否可用 */
  async testConnection(
    signal?: AbortSignal,
    norad = 25544
  ): Promise<ConnectionTestResult> {
    if (!this.token) return { ok: false, message: '请先填写 API Key。' }
    try {
      const records = await this.fetchRecords({ catId: String(norad) }, signal)
      if (records.length > 0) {
        return {
          ok: true,
          message: `连接成功：已取到目标 ${norad} 的轨道数据。`,
          itemCount: records.length
        }
      }
      return {
        ok: true,
        message: `连接成功：接口可访问（未返回 ${norad}，可继续拉取全量列表）。`,
        itemCount: 0
      }
    } catch (error) {
      if (error instanceof AoeApiError) {
        return { ok: false, message: error.hint ? `${error.message}（${error.hint}）` : error.message }
      }
      return { ok: false, message: `连接失败：${error instanceof Error ? error.message : String(error)}` }
    }
  }

  /** 按 NORAD 编号查询单个目标；未找到返回 undefined */
  async getByNorad(norad: number, signal?: AbortSignal): Promise<CatalogItem | undefined> {
    const records = await this.fetchRecords({ catId: String(norad) }, signal)
    const { items } = normalizeRecords(records)
    return items.find((item) => item.norad === norad) ?? items[0]
  }

  /** 拉取并返回带统计摘要的快照 */
  async snapshot(params: ListParams = {}, options: ListOptions = {}): Promise<DatasetSnapshot> {
    const result = await this.list(params, options)
    return {
      items: result.items,
      meta: result.meta,
      summary: summarizeItems(result.items)
    }
  }
}
