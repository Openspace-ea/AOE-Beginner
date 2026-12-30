import type { CatalogItem, CatalogType } from './types.js'

const EARTH_RADIUS_KM = 6371
const EARTH_MU = 398600.4418

/** 与 satellite.js 的 OMMJsonObject 兼容的 OMM 结构 */
export interface OmmObject {
  OBJECT_NAME: string
  OBJECT_ID: string
  EPOCH: string
  MEAN_MOTION: number
  ECCENTRICITY: number
  INCLINATION: number
  RA_OF_ASC_NODE: number
  ARG_OF_PERICENTER: number
  MEAN_ANOMALY: number
  NORAD_CAT_ID: number
  ELEMENT_SET_NO: number
  BSTAR: number
  MEAN_MOTION_DOT: number
  REV_AT_EPOCH: number
  MEAN_MOTION_DDOT: number
}

/** 转为 SGP4 需要的 OMM 结构，使用每条目标自己的真实星历 */
export function toOmm(item: CatalogItem): OmmObject {
  return {
    OBJECT_NAME: item.name,
    OBJECT_ID: item.objectId || `AOE-${item.norad}`,
    EPOCH: item.epoch || new Date().toISOString(),
    MEAN_MOTION: item.meanMotion,
    ECCENTRICITY: item.eccentricity,
    INCLINATION: item.inclination,
    RA_OF_ASC_NODE: item.raan,
    ARG_OF_PERICENTER: item.argPerigee,
    MEAN_ANOMALY: item.meanAnomaly,
    NORAD_CAT_ID: item.norad,
    ELEMENT_SET_NO: 1,
    BSTAR: item.bstar ?? 0.00005,
    MEAN_MOTION_DOT: item.meanMotionDot ?? 0,
    REV_AT_EPOCH: item.revNum ?? 0,
    MEAN_MOTION_DDOT: 0
  }
}

/** 轨道周期（分钟）= 1440 / 平运动（圈/天） */
export function orbitalPeriodMinutes(item: CatalogItem): number {
  if (!item.meanMotion) return 0
  return 1440 / item.meanMotion
}

/** 半长轴（km），由开普勒第三定律从平运动反推 */
export function semiMajorAxisKm(item: CatalogItem): number {
  const n = (item.meanMotion * Math.PI * 2) / 86400
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.cbrt(EARTH_MU / (n * n))
}

/** 平均轨道高度（km）：等效圆轨道高度 */
export function approximateAltitudeKm(item: CatalogItem): number {
  const a = semiMajorAxisKm(item)
  return a > 0 ? a - EARTH_RADIUS_KM : 0
}

/** 近地点高度（km） */
export function perigeeAltitudeKm(item: CatalogItem): number {
  const a = semiMajorAxisKm(item)
  if (!a) return 0
  return a * (1 - item.eccentricity) - EARTH_RADIUS_KM
}

/** 远地点高度（km） */
export function apogeeAltitudeKm(item: CatalogItem): number {
  const a = semiMajorAxisKm(item)
  if (!a) return 0
  return a * (1 + item.eccentricity) - EARTH_RADIUS_KM
}

export const TYPE_LABEL: Record<CatalogType, string> = {
  payload: '卫星载荷',
  debris: '碎片',
  rocketBody: '火箭残骸'
}

export const TYPE_COLOR: Record<CatalogType, string> = {
  payload: '#4caf50',
  debris: '#ff4d4f',
  rocketBody: '#ff9800'
}
