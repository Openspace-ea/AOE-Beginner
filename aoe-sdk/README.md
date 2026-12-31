# AOE SDK

面向 [太空地图 AOE](https://spacemapper.cn) 轨道数据接口的开源 SDK，提供 **TypeScript / JavaScript** 与 **Python** 两种实现，接口与字段定义保持一致。

本 SDK 是 [AOE Beginner](https://github.com/Openspace-ea/AOE-Beginner) 仓库下的子项目，位于 `aoe-sdk/` 目录，可独立安装使用，也可配合教学应用一起阅读。

字段释义、格式映射、坐标系转换与接口文档见 [AOE 文档站](https://openspace-ea.com/aoe-docs/)；更多社区资源见 [Awesome AOE](https://github.com/Openspace-ea/awesome-aoe)。

## 特性

- 一行代码拉取 AOE 全量轨道数据，自动兼容多种接口返回结构（数组、`data` / `list` / `records` / `rows` / `items` / `result` 包裹）
- 统一字段归一化：NORAD 编号、历元、平运动、偏心率、倾角、升交点赤经、近地点幅角、平近点角、B*、圈数等
- 自动推断目标类型：卫星载荷 `payload`、碎片 `debris`、火箭残骸 `rocketBody`
- 附带轨道换算工具：轨道周期、半长轴、平均高度、近地点 / 远地点高度，以及可直接传给 SGP4 的 OMM 结构
- 内置 19 个字段的中文词典与格式化方法，适合做教学与数据展示
- 零运行时依赖（TypeScript 版基于 `fetch`，Python 版基于标准库 `urllib`）
- 清晰的错误提示（鉴权失败、超时、接口业务错误、非法 JSON 等）

## 目录结构

```
aoe-sdk/
├── typescript/          # npm 包 @openspace-ea/aoe-sdk
│   ├── src/
│   ├── test/
│   └── examples/
├── python/              # PyPI 包 aoe-sdk
│   ├── aoe_sdk/
│   ├── tests/
│   └── examples/
├── docs/
│   └── FIELDS.md        # 字段词典
├── LICENSE
└── README.md
```

## 快速开始

### TypeScript / JavaScript

```bash
cd typescript
npm install
npm run build
```

```ts
import { AoeClient } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({ token: process.env.AOE_TOKEN! })

// 1. 测试连接（探测国际空间站 25544）
const test = await client.testConnection()
console.log(test.ok, test.message)

// 2. 拉取全量数据
const { items, meta } = await client.list(undefined, {
  onProgress: (p) => console.log(p.stage, p.detail ?? '')
})
console.log(meta.count, '个目标')

// 3. 查询单个目标
const iss = await client.getByNorad(25544)
console.log(iss?.name, iss?.inclination)

// 4. 导出快照（可直接写成 JSON 文件）
const snapshot = await client.snapshot()
```

也支持 CommonJS 之外的 ESM 环境；Node.js 需 18 及以上（内置 `fetch`）。

### Python

```bash
cd python
pip install -e .
```

```python
import os
from aoe_sdk import AoeClient

client = AoeClient(token=os.environ["AOE_TOKEN"])

print(client.test_connection().ok)

result = client.list(on_progress=lambda p: print(p.stage, p.detail))
print(len(result.items), "个目标")

iss = client.get_by_norad(25544)
print(iss.name, iss.inclination)

snapshot = client.snapshot()
```

Python 仅依赖标准库，支持 Python 3.9+。

## 核心 API

### `new AoeClient(options)` / `AoeClient(...)`

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `token` | `string` | 必填 | 太空地图 API Key，自动去除首尾空白与误粘贴的 `Bearer ` 前缀 |
| `baseUrl` | `string` | `https://spacemapper.cn` | 接口地址 |
| `channel` | `string` | `KY` | 数据通道 |
| `timeoutMs` / `timeout` | `number` | `60000` | 请求超时（毫秒 / 秒） |

### 方法

| TypeScript | Python | 说明 |
| --- | --- | --- |
| `list(params?, options?)` | `list(params=None, on_progress=None)` | 拉取列表并归一化，返回 `{ items, meta, rawSample }` |
| `testConnection(signal?)` | `test_connection()` | 用 NORAD 25544 探测 Token 是否可用 |
| `getByNorad(norad, signal?)` | `get_by_norad(norad)` | 按 NORAD 编号查询单个目标 |
| `snapshot(params?, options?)` | `snapshot(params=None, on_progress=None)` | 返回带统计摘要的完整快照 |
| `buildListUrl(params?)` | `build_list_url(params=None)` | 生成请求 URL，便于调试 |

`list` 支持的查询参数会原样透传到接口，例如 `{ catId: '25544' }`。

### 进度回调

拉取过程会依次触发 `validate` → `request` → `download` → `parse` → `normalize` → `done`，字段包含 `stage`、`label`、`detail`、`bytes`、`elapsedMs`。

### 错误处理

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

## 数据模型

`CatalogItem` 字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 归一化 ID，形如 `aoe-25544` |
| `norad` | `number` | NORAD 编目编号 |
| `name` | `string` | 目标名称 |
| `type` | `'payload' \| 'debris' \| 'rocketBody'` | 目标类型 |
| `objectId` | `string?` | 国际编号（如 `1998-067A`） |
| `epoch` | `string?` | 轨道历元（ISO UTC） |
| `meanMotion` | `number` | 平运动（圈/天） |
| `eccentricity` | `number` | 偏心率 |
| `inclination` | `number` | 倾角（度） |
| `raan` | `number` | 升交点赤经（度） |
| `argPerigee` | `number` | 近地点幅角（度） |
| `meanAnomaly` | `number` | 平近点角（度） |
| `bstar` | `number?` | B* 阻力项 |
| `revNum` | `number?` | 历元轨道圈数 |
| `raw` | `object?` | 接口返回的原始记录 |

完整字段含义见 [docs/FIELDS.md](docs/FIELDS.md)。

## 开发与测试

```bash
# TypeScript
cd typescript
npm install
npm run typecheck
npm run build
npm test

# Python
cd python
python -m unittest discover -s tests -v
```

## 许可证

[MIT](LICENSE)
