# @openspace-ea/aoe-sdk

太空地图 AOE 轨道数据接口的 TypeScript / JavaScript SDK。零运行时依赖，Node.js 18+（内置 `fetch`），也可在浏览器中使用。

字段词典、格式与坐标系速查、OpenAPI 规范与 Postman 集合见 [AOE 文档站](https://openspace-ea.com/aoe-docs/)。

## 安装

```bash
npm install @openspace-ea/aoe-sdk
```

本地开发：

```bash
npm install
npm run build
```

## 使用

```ts
import { AoeClient } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({
  token: process.env.AOE_TOKEN!,
  // baseUrl: 'https://spacemapper.cn',
  // channel: 'KY',
  // timeoutMs: 60000
})

// 测试连接
console.log(await client.testConnection())

// 拉取全量数据（带进度回调与取消信号）
const controller = new AbortController()
const { items, meta } = await client.list(undefined, {
  signal: controller.signal,
  onProgress: (p) => console.log(p.stage, p.label, p.detail ?? '')
})
console.log(meta.count, items[0])

// 单个目标
const iss = await client.getByNorad(25544)

// 带统计摘要的快照
const snapshot = await client.snapshot()
console.log(snapshot.summary.counts)
```

## 工具函数

```ts
import {
  toOmm,
  orbitalPeriodMinutes,
  semiMajorAxisKm,
  approximateAltitudeKm,
  perigeeAltitudeKm,
  apogeeAltitudeKm,
  TYPE_LABEL,
  FIELD_DOCS,
  formatFieldValue,
  normalizeRecords,
  summarizeItems
} from '@openspace-ea/aoe-sdk'

const item = items[0]
toOmm(item) // 可直接交给 satellite.js 的 json2satrec
orbitalPeriodMinutes(item) // 轨道周期（分钟）
approximateAltitudeKm(item) // 平均高度（km）
formatFieldValue(item, 'inclination') // '51.6400°'
```

## 错误处理

所有接口与解析错误统一抛出 `AoeApiError`，包含 `message`、`hint`、`status`。

```ts
import { AoeApiError } from '@openspace-ea/aoe-sdk'

try {
  await client.list()
} catch (error) {
  if (error instanceof AoeApiError) {
    console.error(error.message, error.hint, error.status)
  }
}
```

## 开发

```bash
npm run typecheck
npm run build
npm test
```

完整字段说明见仓库根目录 [docs/FIELDS.md](../docs/FIELDS.md)。
