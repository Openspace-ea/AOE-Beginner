# SDK 使用指南

AOE SDK 提供 **TypeScript / JavaScript** 与 **Python** 两种实现，接口与字段定义保持一致，位于 [AOE Beginner 仓库的 `aoe-sdk/` 目录](https://github.com/Openspace-ea/AOE-Beginner/tree/main/aoe-sdk)。它把拉取、归一化、类型推断、轨道换算与字段词典封装成零依赖的小库，适合直接复用在脚本、后端服务或教学项目中。

| 实现 | 运行环境 | 依赖 | 包名 | 源码 |
| --- | --- | --- | --- | --- |
| TypeScript / JavaScript | Node.js 18+（内置 `fetch`），也可在浏览器使用 | 零运行时依赖 | `@openspace-ea/aoe-sdk` | [aoe-sdk/typescript](https://github.com/Openspace-ea/AOE-Beginner/tree/main/aoe-sdk/typescript) |
| Python | Python 3.9+ | 仅标准库（`urllib`） | `aoe-sdk` | [aoe-sdk/python](https://github.com/Openspace-ea/AOE-Beginner/tree/main/aoe-sdk/python) |

## 安装

::: code-group

```bash [TypeScript]
npm install @openspace-ea/aoe-sdk

# 或者从仓库源码构建
cd aoe-sdk/typescript
npm install
npm run build
```

```bash [Python]
pip install aoe-sdk

# 或者从仓库源码安装
cd aoe-sdk/python
pip install -e .
```

:::

当前 SDK 版本为 `0.1.0`，核心逻辑与教学应用共享同一套字段归一化、类型推断、轨道换算与中文词典。

## 快速开始

::: code-group

```ts [TypeScript]
import { AoeClient, orbitalPeriodMinutes, TYPE_LABEL } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({
  token: process.env.AOE_TOKEN!,
  // baseUrl: 'https://spacemapper.cn',
  // channel: 'KY',
  // timeoutMs: 60000
})

// 1. 测试连接（默认探测国际空间站 25544）
const test = await client.testConnection()
console.log(test.ok, test.message)

// 2. 拉取全量并归一化
const { items, meta } = await client.list(undefined, {
  onProgress: (p) => console.log(`[${p.stage}] ${p.label}${p.detail ? ' - ' + p.detail : ''}`)
})
console.log(meta.count, '个目标；示例：', items[0].name, TYPE_LABEL[items[0].type])

// 3. 查询单个目标
const iss = await client.getByNorad(25544)
if (iss) console.log(iss.name, iss.inclination, orbitalPeriodMinutes(iss) / 60, '小时')

// 4. 带统计摘要的快照
const snapshot = await client.snapshot()
console.log(snapshot.summary.total, snapshot.summary.counts)
```

```python [Python]
import os
from aoe_sdk import AoeClient, TYPE_LABEL, orbital_period_minutes

client = AoeClient(
    token=os.environ["AOE_TOKEN"],
    # base_url="https://spacemapper.cn",
    # channel="KY",
    # timeout=60.0,
)

# 1. 测试连接（默认探测国际空间站 25544）
test = client.test_connection()
print(test.ok, test.message)

# 2. 拉取全量并归一化
result = client.list(
    on_progress=lambda p: print(f"[{p.stage}] {p.label} {p.detail or ''}")
)
print(result.meta.count, "个目标；示例：", result.items[0].name, TYPE_LABEL[result.items[0].type])

# 3. 查询单个目标
iss = client.get_by_norad(25544)
if iss:
    print(iss.name, iss.inclination, orbital_period_minutes(iss) / 60, "小时")

# 4. 带统计摘要的快照
snapshot = client.snapshot()
print(snapshot.summary.total, snapshot.summary.counts)
```

:::

## 客户端配置

### TypeScript `new AoeClient(options)`

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `token` | `string` | 必填 | 太空地图 API Key，自动去除首尾空白与误粘贴的 `Bearer ` 前缀 |
| `baseUrl` | `string` | `https://spacemapper.cn` | 接口地址，末尾斜杠会被去掉 |
| `channel` | `string` | `KY` | 数据通道 |
| `timeoutMs` | `number` | `60000` | 请求超时（毫秒） |
| `fetch` | `typeof fetch` | 全局 `fetch` | 可注入自定义 `fetch`，用于测试或特殊运行环境 |

### Python `AoeClient(...)`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `token` | `str` | 必填 | 太空地图 API Key，同样会清理空白与 `Bearer ` 前缀 |
| `base_url` | `str` | `https://spacemapper.cn` | 接口地址 |
| `channel` | `str` | `KY` | 数据通道 |
| `timeout` | `float` | `60.0` | 请求超时（秒） |
| `transport` | `Callable` | 基于 `urllib` | 可注入自定义传输函数，便于测试或替换网络实现 |

## 方法一览

| TypeScript | Python | 返回值 | 说明 |
| --- | --- | --- | --- |
| `list(params?, options?)` | `list(params=None, on_progress=None)` | `PullResult` | 拉取列表并归一化；`params` 会透传到查询参数，例如 `{ catId: '25544' }` |
| `testConnection(signal?, norad = 25544)` | `test_connection(norad=25544)` | `ConnectionTestResult` | 用单目标探测 Token 是否可用，不抛异常，返回 `{ ok, message, itemCount }` |
| `getByNorad(norad, signal?)` | `get_by_norad(norad)` | `CatalogItem \| undefined`（Python 为 `Optional[CatalogItem]`） | 按 NORAD 编号查询单个目标，未找到时返回空 |
| `snapshot(params?, options?)` | `snapshot(params=None, on_progress=None)` | `DatasetSnapshot` | 拉取并附带 `summary` 统计摘要（类型计数、历元范围、星链数量） |
| `buildListUrl(params?)` | `build_list_url(params=None)` | `string` | 生成请求 URL，便于调试 |

### 返回结构

- `PullResult`：`{ items, meta, rawSample }`（Python：`PullResult(items, meta, raw_sample)`），`meta` 包含 `source`、`exportedAt`、`fetchedAt`、`count`、`sourceCount`、`skipped`。
- `DatasetSnapshot`：`{ items, meta, summary }`，`summary` 包含 `total`、`counts`（`payload` / `debris` / `rocketBody`）、`epochMin`、`epochMax`、`starlinkCount`（Python 对应属性为 `epoch_min`、`epoch_max`、`starlink_count`，可用 `to_dict()` 输出 camelCase 字典）。
- `CatalogItem`：归一化后的空间目标，字段定义见 [字段词典](/fields/)。Python 的 `item.to_dict()` 输出与 TypeScript 相同的 camelCase 键名。

### 进度回调

拉取过程会依次触发以下阶段，字段包含 `stage`、`label`、`detail`、`bytes`、`elapsedMs`（Python 为 `elapsed_ms`）：

```text
validate → request → download → parse → normalize → done
```

TypeScript 的 `list` / `snapshot` 支持 `options.signal`（`AbortSignal`）取消请求；`testConnection` 与 `getByNorad` 也接受可选的 `signal` 参数。

## 字段与轨道工具

| 功能 | TypeScript | Python | 说明 |
| --- | --- | --- | --- |
| 字段词典（19 项） | `FIELD_DOCS`、`getFieldDoc(key)` | `FIELD_DOCS`、`get_field_doc(key)` | 与本文档字段词典同源 |
| 字段格式化 | `formatFieldValue(item, key)` | `format_field_value(item, key)` | 例如 `formatFieldValue(item, 'inclination')` → `'51.6330°'` |
| 类型标签 / 颜色 | `TYPE_LABEL`、`TYPE_COLOR` | `TYPE_LABEL`、`TYPE_COLOR` | 中文标签与展示颜色 |
| 转 OMM | `toOmm(item)` | `to_omm(item)` | 见 [OMM 字段映射](/formats/#omm-字段映射) |
| 轨道周期 | `orbitalPeriodMinutes(item)` | `orbital_period_minutes(item)` | 分钟 |
| 半长轴 | `semiMajorAxisKm(item)` | `semi_major_axis_km(item)` | km |
| 平均高度 | `approximateAltitudeKm(item)` | `approximate_altitude_km(item)` | km |
| 近地点高度 | `perigeeAltitudeKm(item)` | `perigee_altitude_km(item)` | km |
| 远地点高度 | `apogeeAltitudeKm(item)` | `apogee_altitude_km(item)` | km |
| 归一化记录 | `normalizeRecords(records)` | `normalize_records(records)` | TS 返回 `{ items, total, skipped }`；Python 返回 `(items, total, skipped)` |
| 提取列表 | `extractList(payload)` | `extract_list(payload)` | 兼容多种包裹结构 |
| 读取业务提示 | `extractApiMessage(payload)` | `extract_api_message(payload)` | 读取 `code` 与 `msg` / `message` |
| 解析快照 | `parseDatasetPayload(payload)` | `parse_dataset_payload(payload)` | 兼容快照、接口响应与记录数组，返回记录与元信息 |
| 汇总统计 | `summarizeItems(items)` | `summarize_items(items)` | 类型计数、历元范围、星链数量 |
| 历元转换 | `toEpoch(value)` | `to_epoch(value)` | 统一为 ISO UTC |
| 类型推断 | `inferType(raw, name)` | `infer_type(raw, name)` | 返回 `{ type, sourceType }` / 元组 |
| 清理 Token | `cleanToken(value)` | `clean_token(value)` | 去掉空白与 `Bearer ` 前缀 |
| 规范化地址 | `normalizeBaseUrl(value)` | `normalize_base_url(value)` | 去掉末尾斜杠并补默认值 |

## 错误处理

接口与解析错误统一抛出 `AoeApiError`，包含 `message`、`hint` 与可选的 `status`（TypeScript 另有 `cause`）：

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

```python
from aoe_sdk import AoeApiError

try:
    client.list()
except AoeApiError as error:
    print(error.message, error.hint, error.status)
```

各错误的含义与排查方式见 [API 参考 · 错误处理](/api/#错误处理)。

## 配合快照离线使用

每日快照与内置示例快照里的 `items` 已经是归一化结构（camelCase 字段），TypeScript 端可以直接当作 `CatalogItem[]` 使用；Python 端可以先按需转成 `CatalogItem`。完整示例见 [每日快照与示例数据](/guide/snapshots)。

## 开发与测试

```bash
# TypeScript
cd aoe-sdk/typescript
npm install
npm run typecheck
npm run build
npm test

# Python
cd aoe-sdk/python
python -m unittest discover -s tests -v
```

更多示例与源码说明见仓库中的 [aoe-sdk/README.md](https://github.com/Openspace-ea/AOE-Beginner/blob/main/aoe-sdk/README.md)。
