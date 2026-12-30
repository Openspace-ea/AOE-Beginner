import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AoeApiError,
  AoeClient,
  FIELD_DOCS,
  apogeeAltitudeKm,
  approximateAltitudeKm,
  cleanToken,
  extractList,
  formatFieldValue,
  getFieldDoc,
  inferType,
  normalizeRecords,
  orbitalPeriodMinutes,
  parseDatasetPayload,
  perigeeAltitudeKm,
  summarizeItems,
  toEpoch,
  toOmm
} from '../dist/index.js'

const RAW_ISS = {
  OBJECT_NAME: 'ISS (ZARYA)',
  OBJECT_ID: '1998-067A',
  NORAD_CAT_ID: 25544,
  EPOCH: '2612280933420000',
  MEAN_MOTION: 15.5031,
  MEAN_MOTION_DOT: 0.0000206,
  ECCENTRICITY: 0.0006,
  INCLINATION: 51.64,
  RA_OF_ASC_NODE: 120.5,
  ARG_OF_PERICENTER: 80.1,
  MEAN_ANOMALY: 40.2,
  BSTAR: 0.00012,
  REV_AT_EPOCH: 45000
}

const RAW_DEBRIS = {
  OBJECT_NAME: 'COSMOS 1408 DEB',
  NORAD_CAT_ID: 49275,
  EPOCH: '2026-12-28T09:33:42Z',
  MEAN_MOTION: 15.1,
  ECCENTRICITY: 0.01,
  INCLINATION: 82.5
}

const RAW_RB = {
  OBJECT_NAME: 'CZ-4C R/B',
  NORAD_CAT_ID: 40001,
  EPOCH: '2026-12-27T00:00:00Z',
  MEAN_MOTION: 15.0
}

test('toEpoch 兼容紧凑 16 位与 ISO 时间', () => {
  assert.equal(toEpoch('2612280933420000'), '2026-12-28T09:33:42Z')
  assert.equal(toEpoch('261228093342'), '2026-12-28T09:33:42Z')
  assert.equal(toEpoch('2026-12-28T09:33:42Z'), '2026-12-28T09:33:42Z')
  assert.equal(toEpoch('20261228093342'), '2026-12-28T09:33:42Z')
  assert.equal(toEpoch(''), '')
})

test('inferType 优先读取类型字段，否则按名称推断', () => {
  assert.equal(inferType({ OBJECT_TYPE: 'DEBRIS' }, 'X').type, 'debris')
  assert.equal(inferType({}, 'COSMOS 1408 DEB').type, 'debris')
  assert.equal(inferType({}, 'CZ-4C R/B').type, 'rocketBody')
  assert.equal(inferType({}, 'ISS (ZARYA)').type, 'payload')
})

test('extractList 支持多种包裹结构', () => {
  assert.deepEqual(extractList([1, 2]), [1, 2])
  assert.deepEqual(extractList({ data: { list: [3] } }), [3])
  assert.deepEqual(extractList({ result: { rows: [4] } }), [4])
  assert.deepEqual(extractList({ code: 1, msg: 'need login' }), [])
})

test('normalizeRecords 归一化、去重、跳过无效记录并排序', () => {
  const result = normalizeRecords([
    RAW_ISS,
    { ...RAW_ISS, OBJECT_NAME: 'ISS DUPLICATE' },
    RAW_DEBRIS,
    RAW_RB,
    { OBJECT_NAME: 'BROKEN', NORAD_CAT_ID: 0 },
    null,
    'oops'
  ])
  assert.equal(result.total, 7)
  assert.equal(result.skipped, 3)
  assert.equal(result.items.length, 3)
  assert.deepEqual(
    result.items.map((item) => item.norad),
    [25544, 40001, 49275]
  )
  const iss = result.items[0]
  assert.equal(iss.id, 'aoe-25544')
  assert.equal(iss.type, 'payload')
  assert.equal(iss.epoch, '2026-12-28T09:33:42Z')
  assert.equal(iss.meanMotion, 15.5031)
  assert.equal(result.items[1].type, 'rocketBody')
  assert.equal(result.items[2].type, 'debris')
})

test('catalog 换算与 OMM 结构', () => {
  const [iss] = normalizeRecords([RAW_ISS]).items
  const period = orbitalPeriodMinutes(iss)
  assert.ok(Math.abs(period - 92.885) < 0.01)
  const altitude = approximateAltitudeKm(iss)
  assert.ok(altitude > 380 && altitude < 430)
  assert.ok(perigeeAltitudeKm(iss) < altitude)
  assert.ok(apogeeAltitudeKm(iss) > altitude)
  const omm = toOmm(iss)
  assert.equal(omm.OBJECT_NAME, 'ISS (ZARYA)')
  assert.equal(omm.NORAD_CAT_ID, 25544)
  assert.equal(omm.RA_OF_ASC_NODE, 120.5)
  assert.equal(omm.BSTAR, 0.00012)
})

test('summarizeItems 统计类型、历元范围与星链数量', () => {
  const items = normalizeRecords([
    RAW_ISS,
    RAW_DEBRIS,
    RAW_RB,
    { ...RAW_ISS, NORAD_CAT_ID: 50000, OBJECT_NAME: 'STARLINK-1001' }
  ]).items
  const summary = summarizeItems(items)
  assert.equal(summary.total, 4)
  assert.deepEqual(summary.counts, { payload: 2, debris: 1, rocketBody: 1 })
  assert.equal(summary.starlinkCount, 1)
  assert.equal(summary.epochMin, '2026-12-27T00:00:00Z')
  assert.equal(summary.epochMax, '2026-12-28T09:33:42Z')
})

test('parseDatasetPayload 兼容快照与原始响应', () => {
  const fromSnapshot = parseDatasetPayload({ items: [RAW_ISS], meta: { count: 1 } })
  assert.equal(fromSnapshot.records.length, 1)
  const fromApi = parseDatasetPayload({ code: 0, data: [RAW_ISS, RAW_DEBRIS] })
  assert.equal(fromApi.records.length, 2)
})

test('字段词典与格式化', () => {
  assert.equal(FIELD_DOCS.length, 19)
  assert.equal(getFieldDoc('inclination')?.unit, '度（°）')
  assert.equal(getFieldDoc('not-exist'), undefined)
  const [iss] = normalizeRecords([RAW_ISS]).items
  assert.equal(formatFieldValue(iss, 'norad'), '25544')
  assert.equal(formatFieldValue(iss, 'type'), '卫星载荷')
  assert.equal(formatFieldValue(iss, 'inclination'), '51.6400°')
  assert.equal(formatFieldValue(iss, 'epoch'), '2026-12-28 09:33:42 UTC')
})

test('cleanToken 去除空白与 Bearer 前缀', () => {
  assert.equal(cleanToken('  Bearer abc123  '), 'abc123')
})

test('AoeClient 请求、进度回调与错误处理', async () => {
  const calls = []
  const mockFetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ code: 0, data: [RAW_ISS, RAW_DEBRIS] }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }
  const client = new AoeClient({ token: 'Bearer test-token', fetch: mockFetch })
  assert.equal(
    client.buildListUrl({ catId: '25544' }),
    'https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544'
  )

  const stages = []
  const result = await client.list({}, { onProgress: (p) => stages.push(p.stage) })
  assert.deepEqual(stages, ['validate', 'request', 'download', 'parse', 'normalize', 'done'])
  assert.equal(result.items.length, 2)
  assert.equal(result.meta.count, 2)
  assert.equal(result.meta.skipped, 0)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-token')

  const snapshot = await client.snapshot()
  assert.equal(snapshot.summary.total, 2)
  assert.equal(snapshot.summary.counts.payload, 1)

  const item = await client.getByNorad(25544)
  assert.equal(item.name, 'ISS (ZARYA)')
})

test('AoeClient 鉴权失败、超时与业务错误提示', async () => {
  const unauthorized = new AoeClient({
    token: 'bad',
    fetch: async () => new Response('unauthorized', { status: 401 })
  })
  await assert.rejects(
    () => unauthorized.list(),
    (error) => {
      assert.ok(error instanceof AoeApiError)
      assert.equal(error.status, 401)
      assert.match(error.message, /鉴权失败/)
      assert.ok(error.hint)
      return true
    }
  )

  const businessError = new AoeClient({
    token: 'token',
    fetch: async () => new Response(JSON.stringify({ code: 1, msg: 'need login' }), { status: 200 })
  })
  await assert.rejects(
    () => businessError.list(),
    (error) => error instanceof AoeApiError && /need login/.test(error.message)
  )

  const timeout = new AoeClient({
    token: 'token',
    timeoutMs: 20,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')))
      })
  })
  await assert.rejects(
    () => timeout.list(),
    (error) => error instanceof AoeApiError && /超时/.test(error.message)
  )
})

test('testConnection 返回成功与失败信息', async () => {
  const okClient = new AoeClient({
    token: 'token',
    fetch: async () => new Response(JSON.stringify({ data: [RAW_ISS] }), { status: 200 })
  })
  const ok = await okClient.testConnection()
  assert.equal(ok.ok, true)
  assert.equal(ok.itemCount, 1)

  const badClient = new AoeClient({
    token: 'token',
    fetch: async () => new Response('forbidden', { status: 403 })
  })
  const bad = await badClient.testConnection()
  assert.equal(bad.ok, false)
  assert.match(bad.message, /鉴权失败/)
})
