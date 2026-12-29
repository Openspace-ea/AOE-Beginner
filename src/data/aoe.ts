import type { CatalogItem, CatalogType } from './catalog'

export interface SnapshotMeta {
  source?: string
  exportedAt?: string
  count?: number
  sourceCount?: number
}

export interface NormalizeResult {
  items: CatalogItem[]
  total: number
  skipped: number
}

const TYPE_ALIAS: Record<string, CatalogType> = {
  PAYLOAD: 'payload',
  SATELLITE: 'payload',
  '卫星': 'payload',
  DEBRIS: 'debris',
  '碎片': 'debris',
  'ROCKET BODY': 'rocketBody',
  ROCKET_BODY: 'rocketBody',
  ROCKETBODY: 'rocketBody',
  'R/B': 'rocketBody',
  '火箭残骸': 'rocketBody'
}

const SOURCE_TYPE_LABEL: Record<CatalogType, string> = {
  payload: 'PAYLOAD',
  debris: 'DEBRIS',
  rocketBody: 'ROCKET BODY'
}

function pick(raw: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = raw[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

function toNum(value: unknown, fallback = 0): number {
  if (value === undefined || value === null || value === '') return fallback
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 把接口返回的历元时间统一成 ISO UTC；兼容 ISO 字符串与紧凑时间戳 */
export function toEpoch(value: unknown): string {
  if (value === undefined || value === null || value === '') return ''
  const text = String(value).trim()
  // 2026-12-20T01:00:00Z / 2026-12-20 01:00:00+08:00
  const iso = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(text)
  if (iso) {
    const base = `${iso[1]}T${iso[2]}`
    const date = new Date(`${base}Z`)
    if (Number.isNaN(date.getTime())) return ''
    const tz = iso[3]
    if (tz && tz.toUpperCase() !== 'Z') {
      const sign = tz[0] === '+' ? 1 : -1
      const digits = tz.slice(1).replace(':', '')
      if (digits.length === 4) {
        const offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)))
        date.setUTCMinutes(date.getUTCMinutes() - offsetMinutes)
      }
    }
    return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
  }
  // 紧凑格式：YYMMDDhhmmssSSSS（AOE 规范 16 位）
  const compact16 = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{4})$/.exec(text)
  if (compact16) {
    const year = 2000 + Number(compact16[1])
    return `${year}-${compact16[2]}-${compact16[3]}T${compact16[4]}:${compact16[5]}:${compact16[6]}Z`
  }
  // 紧凑格式：YYYYMMDDhhmmss（14 位）
  const compact14 = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(text)
  if (compact14) {
    return `${compact14[1]}-${compact14[2]}-${compact14[3]}T${compact14[4]}:${compact14[5]}:${compact14[6]}Z`
  }
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().replace(/\.\d{3}Z$/, 'Z')
  }
  return ''
}

/** 优先读取接口返回的类型字段；没有时按名称后缀推断 */
export function inferType(
  raw: Record<string, unknown>,
  name: string
): { type: CatalogType; sourceType: string } {
  const declared = pick(raw, ['OBJECT_TYPE', 'objectType', 'sourceObjectType', 'TYPE', 'type'])
  if (typeof declared === 'string' && declared.trim()) {
    const mapped = TYPE_ALIAS[declared.trim().toUpperCase()]
    if (mapped) return { type: mapped, sourceType: SOURCE_TYPE_LABEL[mapped] }
  }
  const upper = name.toUpperCase()
  if (/R\/B\b|ROCKET[ _-]?BODY/.test(upper)) return { type: 'rocketBody', sourceType: 'ROCKET BODY' }
  if (/\bDEB\b|\bDEBRIS\b/.test(upper)) return { type: 'debris', sourceType: 'DEBRIS' }
  return { type: 'payload', sourceType: 'PAYLOAD' }
}

/** 接口返回可能是数组，也可能包在 data / list / records / rows / items / result 里 */
export function extractList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of ['data', 'list', 'records', 'rows', 'items', 'result']) {
      const value = record[key]
      if (Array.isArray(value)) return value
      if (value && typeof value === 'object') {
        const inner = value as Record<string, unknown>
        for (const innerKey of ['data', 'list', 'records', 'rows', 'items', 'result']) {
          if (Array.isArray(inner[innerKey])) return inner[innerKey] as unknown[]
        }
      }
    }
  }
  return []
}

/** 读取接口返回中的业务错误（如 code=1 且 msg 提示需要登录） */
export function extractApiMessage(payload: unknown): { code?: number; msg?: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {}
  const record = payload as Record<string, unknown>
  const code = typeof record.code === 'number' ? record.code : undefined
  const msg = typeof record.msg === 'string' ? record.msg : typeof record.message === 'string' ? record.message : undefined
  return { code, msg }
}

/** 把原始记录数组归一化为统一结构（去重、校验、类型推断） */
export function normalizeRecords(records: unknown[]): NormalizeResult {
  const byNorad = new Map<number, CatalogItem>()
  let skipped = 0
  for (const entry of records) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      skipped += 1
      continue
    }
    const raw = entry as Record<string, unknown>
    const norad = Math.trunc(
      toNum(pick(raw, ['NORAD_CAT_ID', 'NORAD_ID', 'norad_id', 'NORAD', 'SSC', 'CAT_ID', 'catId', 'norad']), 0)
    )
    const epoch = toEpoch(pick(raw, ['EPOCH', 'epoch', 'EPOCH_UTC']))
    const meanMotion = toNum(pick(raw, ['MEAN_MOTION', 'meanMotion']), 0)
    if (norad <= 0 || !epoch || meanMotion <= 0) {
      skipped += 1
      continue
    }
    const name = String(pick(raw, ['OBJECT_NAME', 'objectName', 'NAME', 'name']) || '').trim() || `NORAD ${norad}`
    const objectId = String(pick(raw, ['OBJECT_ID', 'INTLDES', 'intlDesig', 'objectId']) || '').trim()
    const { type, sourceType } = inferType(raw, name)
    const item: CatalogItem = {
      id: `aoe-${norad}`,
      norad,
      name,
      type,
      objectId,
      epoch,
      meanMotion,
      meanMotionDot: toNum(pick(raw, ['MEAN_MOTION_DOT', 'meanMotionDot'])),
      eccentricity: toNum(pick(raw, ['ECCENTRICITY', 'eccentricity'])),
      inclination: toNum(pick(raw, ['INCLINATION', 'inclination'])),
      raan: toNum(pick(raw, ['RA_OF_ASC', 'RA_OF_ASC_NODE', 'RAAN', 'raan'])),
      argPerigee: toNum(pick(raw, ['ARG_OF_PER', 'ARG_OF_PERICENTER', 'ARG_PERIGEE', 'argPerigee'])),
      meanAnomaly: toNum(pick(raw, ['MEAN_ANOMALY', 'meanAnomaly'])),
      bstar: toNum(pick(raw, ['BSTAR', 'bstar'])),
      revNum: Math.trunc(toNum(pick(raw, ['REV_AT_EPOCH', 'revAtEpoch']))),
      sourceObjectType: sourceType,
      raw
    }
    byNorad.set(norad, item)
  }
  const items = [...byNorad.values()].sort((a, b) => a.norad - b.norad)
  return { items, total: records.length, skipped }
}

export interface DatasetSummary {
  total: number
  counts: Record<CatalogType, number>
  epochMin?: string
  epochMax?: string
  starlinkCount: number
}

export function summarizeItems(items: CatalogItem[]): DatasetSummary {
  const counts: Record<CatalogType, number> = { payload: 0, debris: 0, rocketBody: 0 }
  let epochMin: string | undefined
  let epochMax: string | undefined
  let starlinkCount = 0
  for (const item of items) {
    counts[item.type] += 1
    if (/STARLINK/i.test(item.name)) starlinkCount += 1
    if (item.epoch) {
      if (!epochMin || item.epoch < epochMin) epochMin = item.epoch
      if (!epochMax || item.epoch > epochMax) epochMax = item.epoch
    }
  }
  return { total: items.length, counts, epochMin, epochMax, starlinkCount }
}

/** 兼容三种输入：示例快照 {items,meta}、接口原始响应、直接是记录数组 */
export function parseDatasetPayload(payload: unknown): { records: unknown[]; meta: SnapshotMeta } {
  if (Array.isArray(payload)) return { records: payload, meta: {} }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    const items = Array.isArray(record.items) ? record.items : null
    if (items) {
      return {
        records: items,
        meta: {
          source: typeof record.source === 'string' ? record.source : undefined,
          exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : undefined,
          count: typeof record.count === 'number' ? record.count : undefined,
          sourceCount: typeof record.sourceCount === 'number' ? record.sourceCount : undefined
        }
      }
    }
  }
  return { records: extractList(payload), meta: {} }
}

/** 时间展示：2026-12-28 10:12:30 UTC */
export function formatUtc(iso?: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(
    date.getUTCHours()
  )}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())} UTC`
}
