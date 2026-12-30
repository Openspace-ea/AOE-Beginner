export const VERSION = '0.1.0'

export { AoeClient } from './client.js'
export { AoeApiError, type AoeApiErrorOptions } from './errors.js'
export {
  apogeeAltitudeKm,
  approximateAltitudeKm,
  orbitalPeriodMinutes,
  perigeeAltitudeKm,
  semiMajorAxisKm,
  toOmm,
  TYPE_COLOR,
  TYPE_LABEL,
  type OmmObject
} from './catalog.js'
export {
  cleanToken,
  extractApiMessage,
  extractList,
  inferType,
  normalizeBaseUrl,
  normalizeRecords,
  parseDatasetPayload,
  summarizeItems,
  toEpoch,
  type NormalizeResult
} from './normalize.js'
export {
  FIELD_DOCS,
  formatFieldValue,
  getFieldDoc,
  type FieldDoc,
  type FieldGroup
} from './fields.js'
export type {
  AoeClientOptions,
  CatalogItem,
  CatalogType,
  ConnectionTestResult,
  DatasetSnapshot,
  DatasetSummary,
  ListOptions,
  ListParams,
  PullProgress,
  PullResult,
  SnapshotMeta
} from './types.js'
