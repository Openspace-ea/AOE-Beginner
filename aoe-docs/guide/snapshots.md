# 每日快照与示例数据

不想每次都申请 Token 实时拉取，或者需要离线做数据分析与复现？AOE Beginner 仓库提供了两种现成数据：**每日自动归档的 gzip 快照**与**内置示例快照**。

## 每日快照是什么

仓库通过 GitHub Actions 每天自动归档一份 AOE 全量轨道数据，发布到 GitHub Releases：

- **工作流**：[.github/workflows/daily-snapshot.yml](https://github.com/Openspace-ea/AOE-Beginner/blob/main/.github/workflows/daily-snapshot.yml)
  - 每天 UTC 02:17（北京时间 10:17）主运行；
  - UTC 05:43（北京时间 13:43）备用重试，用于降低整点调度高峰导致任务被延迟或丢弃的影响；
  - 自动运行前会检查当日 Release 是否已存在，存在则跳过；在 Actions 页面手动触发（`workflow_dispatch`）不受此限制，同一天重跑会覆盖旧 Release。
- **生成脚本**：[scripts/daily-snapshot.mjs](https://github.com/Openspace-ea/AOE-Beginner/blob/main/scripts/daily-snapshot.mjs)
  - 复用 `aoe-sdk/typescript` 拉取并归一化数据（`channel=KY`）；
  - 生成 `aoe-snapshot-YYYY-MM-DD.json.gz`（gzip 压缩的 JSON）；
  - 剔除原始记录 `raw` 以减小体积，结构与教学应用的内置示例快照一致。
- **发布形式**：每天创建一个 Release，标签为 `snapshot-YYYY-MM-DD`，附件即当日快照；Release 说明中记录目标数量、原始记录数、文件名与 **SHA-256** 校验值。
- **前置配置**：仓库 **Settings → Secrets and variables → Actions** 中需要名为 `AOE_TOKEN` 的 Secret（太空地图 API Key）。

::: warning 数据时效性
每日快照是某个 UTC 日期的静态切片，不是实时数据。不要把快照当作实时跟踪或专业分析的数据源；过期历元会让 SGP4 推算位置误差变大。
:::

## 访问与下载

- 浏览全部快照：[Releases 页面](https://github.com/Openspace-ea/AOE-Beginner/releases)，标签筛选 `snapshot-` 前缀即可。
- 直接下载指定日期：

```text
https://github.com/Openspace-ea/AOE-Beginner/releases/download/snapshot-YYYY-MM-DD/aoe-snapshot-YYYY-MM-DD.json.gz
```

例如某天发布的快照：

```bash
curl -sSL -o aoe-snapshot.json.gz \
  "https://github.com/Openspace-ea/AOE-Beginner/releases/download/snapshot-2026-12-31/aoe-snapshot-2026-12-31.json.gz"
```

把文件名与日期替换为你要的日期即可。每个 Release 的附件下载地址都可以在 Releases 页面复制。

### 快照结构

解压后是一个 JSON 文档：

```json
{
  "source": "AOE (spacemapper) 实时接口",
  "exportedAt": "2026-12-31T02:21:43.000Z",
  "sourceCount": 20129,
  "count": 20129,
  "items": [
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
      "revNum": 0,
      "sourceObjectType": "PAYLOAD"
    }
  ]
}
```

| 顶层字段 | 类型 | 说明 |
| --- | --- | --- |
| `source` | string | 数据来源说明 |
| `exportedAt` | string | 导出时间（ISO UTC，取拉取完成时刻） |
| `sourceCount` | number | 接口返回的原始记录条数 |
| `count` | number | 归一化后的有效目标数（按 NORAD 去重后） |
| `items` | array | 归一化后的 `CatalogItem` 数组，按 `norad` 升序，不含 `raw` |

::: tip 数值说明
上面示例中的头部数字取自一次实际运行的 Release 记录（`2026-12-31` 快照为 20,129 条）；`items` 里的国际空间站记录取自内置示例快照，用于说明字段结构。实际快照的数值以当日发布内容为准。
:::

## 内置示例快照

仓库的 `public/data/aoeSnapshot.json` 打包了一份历史 AOE 快照，供教学站离线体验：

- 路径：[public/data/aoeSnapshot.json](https://github.com/Openspace-ea/AOE-Beginner/blob/main/public/data/aoeSnapshot.json)
- 原始文件直链：`https://raw.githubusercontent.com/Openspace-ea/AOE-Beginner/main/public/data/aoeSnapshot.json`
- 规模：**25,079 条**（`exportedAt` 为 `2026-12-28T09:33:42Z`），其中 `payload` 20,034 条、`debris` 4,991 条、`rocketBody` 54 条；
- 说明：`source` 为 `AOE (spacemapper) daily snapshot + retained CelesTrak debris`，在 AOE 记录之外保留了部分空间碎片数据，因此 `count` 大于 `sourceCount`（20,096）；文件未压缩，可直接下载练习字段解析。

教学站的「配置并拉取」页面提供「加载内置示例快照」按钮，无需 Token 即可走完表格读字段与 3D 看卫星流程。

## 用代码加载快照

快照里的 `items` 已经是归一化结构，**直接使用即可**，不要再交给 `normalizeRecords` 重复处理。下面示例展示读取 gzip 快照、筛选与轨道换算。

::: code-group

```ts [TypeScript / Node.js]
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  toOmm,
  orbitalPeriodMinutes,
  approximateAltitudeKm,
  TYPE_LABEL
} from '@openspace-ea/aoe-sdk'

const snapshot = JSON.parse(gunzipSync(readFileSync('aoe-snapshot-2026-12-31.json.gz')).toString('utf8'))

const items = snapshot.items // CatalogItem[]
console.log(snapshot.exportedAt, snapshot.count, '条')

const payloads = items.filter((item: { type: string }) => item.type === 'payload')
const iss = items.find((item: { norad: number }) => item.norad === 25544)

if (iss) {
  console.log(iss.name, TYPE_LABEL[iss.type as keyof typeof TYPE_LABEL])
  console.log('周期（分钟）：', orbitalPeriodMinutes(iss).toFixed(1))
  console.log('平均高度（km）：', approximateAltitudeKm(iss).toFixed(0))
  console.log('可直接传给 satellite.js：', toOmm(iss))
}
```

```python [Python]
import gzip
import json
from aoe_sdk import CatalogItem, TYPE_LABEL, to_omm

with gzip.open("aoe-snapshot-2026-12-31.json.gz", "rt", encoding="utf-8") as f:
    snapshot = json.load(f)

items = snapshot["items"]  # 已归一化，字段为 camelCase
print(snapshot["exportedAt"], snapshot["count"], "条")

iss_raw = next((item for item in items if item["norad"] == 25544), None)
if iss_raw:
    print(iss_raw["name"], TYPE_LABEL[iss_raw["type"]])
    print(iss_raw["inclination"], iss_raw["epoch"])

    # 快照字段是 camelCase，转换为 Python CatalogItem 后可继续使用 SDK 工具
    item = CatalogItem(
        id=iss_raw["id"],
        norad=iss_raw["norad"],
        name=iss_raw["name"],
        type=iss_raw["type"],
        object_id=iss_raw.get("objectId", ""),
        epoch=iss_raw.get("epoch", ""),
        mean_motion=iss_raw.get("meanMotion", 0.0),
        mean_motion_dot=iss_raw.get("meanMotionDot", 0.0),
        eccentricity=iss_raw.get("eccentricity", 0.0),
        inclination=iss_raw.get("inclination", 0.0),
        raan=iss_raw.get("raan", 0.0),
        arg_perigee=iss_raw.get("argPerigee", 0.0),
        mean_anomaly=iss_raw.get("meanAnomaly", 0.0),
        bstar=iss_raw.get("bstar", 0.0),
        rev_num=iss_raw.get("revNum", 0),
        source_object_type=iss_raw.get("sourceObjectType", ""),
    )
    print(to_omm(item)["OBJECT_NAME"])
```

:::

::: tip 不压缩的内置示例快照
如果要直接读取仓库内置的未压缩示例快照，把上面代码中的 gzip 读取换成 `readFileSync('aoeSnapshot.json', 'utf8')` / `open('aoeSnapshot.json', encoding='utf-8')` 即可。
:::

## 自己生成一份快照

在本地具备 Node.js 18+ 与 API Key 时，也可以运行仓库脚本手动生成：

```bash
npm ci --prefix aoe-sdk/typescript
npm run build --prefix aoe-sdk/typescript
AOE_TOKEN=你的Token node scripts/daily-snapshot.mjs   # 输出到 snapshots/（已加入 .gitignore）
```

脚本会打印目标数量、压缩后大小与 SHA-256，方便校验文件完整性。

## 下一步

- 想按字段逐项理解快照内容：[字段词典](/fields/)
- 想做 ECI/ECEF 转换或 3D 渲染：[坐标系与转换速查](/formats/coordinates)
- 想直接调接口拉取最新数据：[API 参考](/api/)
