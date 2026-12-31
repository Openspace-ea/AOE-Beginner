# API 参考

AOE 轨道数据通过太空地图（SpaceMapper）的列表接口提供。本页汇总当前已公开、且被 AOE SDK 实际适配的接口行为；更细的机器可读描述见 [OpenAPI 3.1 规范](/api/openapi)。

## 端点

| 项目 | 值 |
| --- | --- |
| 基础地址 | `https://spacemapper.cn` |
| 方法 | `GET` |
| 路径 | `/cgi/orbital/aoe/list` |
| 鉴权 | `Authorization: Bearer <Token>` |
| 默认通道 | `channel=KY` |
| 响应格式 | `format=json` |

完整请求地址示例：

```text
https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json
```

## 请求参数

| 参数 | 位置 | 必填 | 说明 |
| --- | --- | --- | --- |
| `channel` | query | 否 | 数据通道。AOE Beginner 与 AOE SDK 固定使用 `KY` |
| `format` | query | 否 | 响应格式。文档与 SDK 固定请求 `json` |
| `catId` | query | 否 | 按 NORAD / AOE 编目编号查询单个目标，例如 `25544`；不传则返回当前通道的全量列表 |

SDK 的 `list(params)` 会把传入的查询参数原样追加到 URL，例如 `client.list({ catId: '25544' })`。除上表外的参数是否生效取决于官方接口，文档未逐一验证。

## 鉴权

1. 在 [太空地图](https://spacemapper.cn) 注册账号，在个人中心申请 API Key，并确认已开通 AOE 接口权限（操作步骤见 [AOE Beginner 教学站](https://openspace-ea.com/aoe-beginner/)）。
2. 每次请求携带请求头：

```http
Authorization: Bearer <你的 API Key>
Accept: application/json
```

- SDK 会自动去掉首尾空白与误粘贴的 `Bearer ` 前缀；用 curl 时请自己写完整 `Bearer <Token>`。
- API Key 等同于账号凭据：**不要**提交到 Git 仓库、截图、Issue 或前端公开代码中。本仓库的教学站与文档站都不会把你的 Token 写入浏览器持久存储。

## 响应结构

### 列表包裹

接口成功时可能直接返回记录数组，也可能把数组放在 `data`、`list`、`records`、`rows`、`items` 或 `result` 中（支持一层嵌套，例如 `{ "data": { "items": [...] } }`）：

```json
{
  "code": 0,
  "msg": "ok",
  "data": [
    {
      "OBJECT_NAME": "ISS (ZARYA)",
      "NORAD_CAT_ID": 25544,
      "EPOCH": "2026-12-24T11:00:00Z",
      "MEAN_MOTION": 15.499657,
      "ECCENTRICITY": 0.0006736,
      "INCLINATION": 51.633,
      "RA_OF_ASC_NODE": 78.3463,
      "ARG_OF_PERICENTER": 163.546,
      "MEAN_ANOMALY": 89.1003
    }
  ]
}
```

SDK 的 `extractList` 会按上述顺序提取记录数组；你不需要自己判断是哪一种包裹。原始字段的完整列表与别名见 [数据格式与字段映射](/formats/)。

### 归一化结果

SDK 会把每条原始记录归一化为 `CatalogItem`，去重、按 NORAD 排序并推断目标类型：

```json
{
  "id": "aoe-25544",
  "norad": 25544,
  "name": "ISS (ZARYA)",
  "type": "payload",
  "objectId": "1998-067A",
  "epoch": "2026-12-24T11:00:00Z",
  "meanMotion": 15.499657,
  "eccentricity": 0.0006736,
  "inclination": 51.633,
  "raan": 78.3463,
  "argPerigee": 163.546,
  "meanAnomaly": 89.1003,
  "bstar": 0.0000987,
  "revNum": 0
}
```

字段单位与含义见 [字段词典](/fields/)。

### 空列表与业务提示

如果返回的 JSON 中解析不到记录数组，SDK 会读取响应里的业务字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `code` | number | 业务状态码；`0` 通常表示正常 |
| `msg` / `message` | string | 业务提示，例如 Token 无效、需要授权、通道暂无数据 |

当 `code` 非 0（或缺失）且存在 `msg` 时，SDK 抛出 `AoeApiError("接口返回提示：…")`；若没有任何提示且列表为空，则提示检查参数或稍后重试。

## 错误处理

### HTTP 状态与 SDK 行为

| 情况 | SDK 行为（TypeScript / Python 一致） |
| --- | --- |
| HTTP 401 / 403 | 抛出 `AoeApiError`：「鉴权失败：API Key 无效、已过期，或 Token 申请尚未通过审核」 |
| 其他非 2xx 状态 | 抛出 `AoeApiError`：「接口返回异常状态 HTTP xxx」，`hint` 附带响应前 200 字符 |
| 连接失败 / 超时 | 抛出 `AoeApiError`，分别提示检查网络 / 请求超时（默认 60000 ms，Python 默认 60 s） |
| 响应不是合法 JSON | 抛出 `AoeApiError`：「接口返回的内容不是合法 JSON，可能被网关拦截或 Token 权限不足」 |
| 有返回但无有效轨道根数 | 抛出 `AoeApiError`：没有任何一条包含有效的 NORAD 编号、历元与平运动 |
| 主动取消（仅 TypeScript `AbortSignal`） | 抛出 `AoeApiError`：「已取消请求」 |

`AoeApiError` 带有 `message`、`hint` 与可选的 `status`：

```ts
import { AoeClient, AoeApiError } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({ token: process.env.AOE_TOKEN! })
try {
  const { items, meta } = await client.list()
  console.log(meta.count, items[0]?.name)
} catch (error) {
  if (error instanceof AoeApiError) {
    console.error(error.message, error.hint, error.status)
  } else {
    throw error
  }
}
```

```python
import os
from aoe_sdk import AoeApiError, AoeClient

client = AoeClient(token=os.environ["AOE_TOKEN"])
try:
  result = client.list()
  print(result.meta.count, result.items[0].name)
except AoeApiError as error:
  print(error.message, error.hint, error.status)
```

### 排查清单

- **401 / 403**：确认 Token 是否复制完整、是否已通过审核并开通 AOE 接口权限；用 `catId=25544` 做最小探测。
- **返回非 JSON**：多半是网关拦截、地址写错或缺少权限，先检查 URL 是否包含 `/cgi/orbital/aoe/list`。
- **拉取很慢或超时**：全量响应体积较大，可先用 `catId` 单目标验证；SDK 调用可调大 `timeoutMs` / `timeout`，或在 TypeScript 中传入 `AbortSignal` 取消。
- **单目标查不到**：`catId` 使用的是 NORAD / AOE 编号（字符串），确认编号是否正确；也可以先拉全量再在本地筛选。

## 浏览器调用说明

AOE Beginner 教学站直接从浏览器向 `https://spacemapper.cn` 发起请求，不经过第三方服务器；Token 只保存在页面内存中，刷新即清除。如果你在自己的网页中跨域调用遇到限制，请使用 SDK 在服务端请求，**不要**把 Token 硬编码进前端代码或公共代理。

## 配套工具

- [OpenAPI 3.1 规范](/api/openapi)：可下载的 YAML 描述与可交互浏览页面
- [Postman 与 curl](/api/postman)：可导入的集合、环境变量与命令行示例
- [SDK 使用指南](/api/sdk)：TypeScript / Python 封装与轨道换算
