export interface AoeApiErrorOptions {
  hint?: string
  status?: number
  cause?: unknown
}

/** AOE 接口调用与数据解析相关的统一错误类型 */
export class AoeApiError extends Error {
  readonly hint?: string
  readonly status?: number
  readonly cause?: unknown

  constructor(message: string, options: AoeApiErrorOptions | string = {}) {
    super(message)
    this.name = 'AoeApiError'
    if (typeof options === 'string') {
      this.hint = options
    } else {
      this.hint = options.hint
      this.status = options.status
      this.cause = options.cause
    }
  }
}
