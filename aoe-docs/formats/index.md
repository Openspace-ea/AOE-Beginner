# 数据格式与字段映射

AOE 数据在不同环节有几种常见形态：接口返回的**原始 JSON 记录**、SDK 归一化后的 **`CatalogItem`**、轨道传播常用的 **TLE 两行根数**与 **OMM**，以及每天归档的**快照 JSON**。本页给出它们之间的字段对应关系与可直接参考的示例。

::: tip 先看结论
日常开发推荐直接使用 SDK 的归一化结构 `CatalogItem`；需要交给 SGP4 传播时调用 `toOmm(item)`，不必手工拼接 TLE。TLE 字段位次主要用于读懂其他数据源或做交叉对照。
:::

## 跨格式字段总对照

| 概念 | TypeScript `CatalogItem` | Python `CatalogItem` | OMM 关键字 | TLE 位置 |
| --- | --- | --- | --- | --- |
| 目标名称 | `name` | `name` | `OBJECT_NAME` | —（不在 TLE 中） |
| 编目编号 | `norad` | `norad` | `NORAD_CAT_ID` | 第 1 行 3–7 列、第 2 行 3–7 列 |
| 国际编号 | `objectId` | `object_id` | `OBJECT_ID` | 第 1 行 10–17 列（第 9 列为空格） |
| 历元 | `epoch` | `epoch` | `EPOCH` | 第 1 行 19–32 列 |
| 平运动 | `meanMotion` | `mean_motion` | `MEAN_MOTION` | 第 2 行 53–63 列 |
| 平运动一阶导数 | `meanMotionDot` | `mean_motion_dot` | `MEAN_MOTION_DOT` | 第 1 行 34–43 列 |
| 偏心率 | `eccentricity` | `eccentricity` | `ECCENTRICITY` | 第 2 行 27–33 列 |
| 轨道倾角 | `inclination` | `inclination` | `INCLINATION` | 第 2 行 9–16 列 |
| 升交点赤经 | `raan` | `raan` | `RA_OF_ASC_NODE` | 第 2 行 18–25 列 |
| 近地点幅角 | `argPerigee` | `arg_perigee` | `ARG_OF_PERICENTER` | 第 2 行 35–42 列 |
| 平近点角 | `meanAnomaly` | `mean_anomaly` | `MEAN_ANOMALY` | 第 2 行 44–51 列 |
| B* 阻力项 | `bstar` | `bstar` | `BSTAR` | 第 1 行 54–61 列 |
| 历元圈数 | `revNum` | `rev_num` | `REV_AT_EPOCH` | 第 2 行 64–68 列 |
| 目标类型 | `type` | `type` | — | — |
| 原始类型标注 | `sourceObjectType` | `source_object_type` | — | — |
| 原始记录 | `raw` | `raw` | — | — |

## 接口原始记录 → 归一化记录

接口原始记录使用大写蛇形字段，且不同批次可能返回别名、紧凑时间戳或紧凑科学计数法；SDK 会把它们统一归一化。下面是一份**接口字段命名示意**（数值取自示例快照中的国际空间站，用来说明字段对应关系）：

```json
{
  "OBJECT_NAME": "ISS (ZARYA)",
  "OBJECT_ID": "1998-067A",
  "NORAD_CAT_ID": 25544,
  "OBJECT_TYPE": "PAYLOAD",
  "EPOCH": "2026-12-24T11:00:00Z",
  "MEAN_MOTION": 15.499657,
  "MEAN_MOTION_DOT": 0,
  "ECCENTRICITY": 0.0006736,
  "INCLINATION": 51.633,
  "RA_OF_ASC_NODE": 78.3463,
  "ARG_OF_PERICENTER": 163.546,
  "MEAN_ANOMALY": 89.1003,
  "BSTAR": 0.0000987,
  "REV_AT_EPOCH": 0
}
```

[下载原始字段示例](/examples/aoe-raw-record.sample.json)

经 `normalizeRecords` / `normalize_records` 处理后得到统一的 `CatalogItem`：

```json
{
  "id": "aoe-25544",
  "norad": 25544,
  "name": "ISS (ZARYA)",
  "type": "payload",
  "objectId": "1998-067A",
  "epoch": "2026-12-24T11:00:00Z",
  "meanMotion": 15.499657,
  "meanMotionDot": 0,
  "eccentricity": 0.0006736,
  "inclination": 51.633,
  "raan": 78.3463,
  "argPerigee": 163.546,
  "meanAnomaly": 89.1003,
  "bstar": 0.0000987,
  "revNum": 0,
  "sourceObjectType": "PAYLOAD"
}
```

[下载归一化示例](/examples/iss-25544.normalized.json)

### 数值与时间格式要点

| 项目 | 接口中可能出现的形式 | SDK 处理方式 |
| --- | --- | --- |
| 历元 | ISO 时间、16 位 `YYMMDDhhmmssSSSS`、14 位 `YYYYMMDDhhmmss`、12 位 `YYMMDDhhmmss` | 统一为 `YYYY-MM-DDTHH:mm:ssZ`，丢弃小数秒 |
| B* 阻力项 | 紧凑科学计数法，如 `98593-4` 表示 `0.98593 × 10⁻⁴`；或普通小数 | 归一化为浮点数（如 `0.0000987`） |
| 平运动一阶导数 | 可能为 `0.00002060`、`20600-4` 等形式 | 归一化为浮点数 |
| 目标类型 | `OBJECT_TYPE` 原文、中文、或缺失 | 读取并按别名映射；缺失时按名称推断 |
| 缺失字段 | 空字符串、`null`、缺键 | 数值回退为 `0`；字符串回退为 `""`；名称回退为 `NORAD <编号>` |

完整的别名优先级、类型推断规则见 [字段词典 · 归一化与类型推断](/fields/#归一化与类型推断)。

## TLE 两行根数

TLE（Two-Line Element Set）用固定宽度的两行文本（每行 69 列）记录一个目标的轨道根数。下面是用国际空间站参数拼出的**字段位次示意**（仅用于对照列号，不是可直接用于传播的有效 TLE，校验位未按规则计算）：

```text
列号:   123456789012345678901234567890123456789012345678901234567890123456789
第 1 行: 1 25544U 98067A   26 358.50000000 -.00002182  00000-0  98593-4 0  9990
第 2 行: 2 25544  51.6330  78.3463 0006736 163.5460  89.1003 15.49965700    00
```

上面两行均为标准 69 列宽度：第 1 行第 9 列为空格，国际编号从第 10 列开始；`列号:` 与 `第 N 行:` 只是标注，不属于 TLE 内容。

### 第 1 行字段

| 列号（1 起） | TLE 字段 | 对应 AOE / OMM 字段 | 说明 |
| --- | --- | --- | --- |
| 1–2 | 行号 `1 ` | — | 固定为 `1` 加一个空格 |
| 3–7 | 卫星编目编号 | `norad` / `NORAD_CAT_ID` | 5 位数字；编号超过 99999 时使用 Alpha-5 编码 |
| 8 | 密级分类 | — | `U` 为公开（Unclassified） |
| 10–17 | 国际编号 | `objectId` / `OBJECT_ID` | 第 9 列为空格；10–11 列发射年份，12–14 列当年发射序号，15–17 列件号（右侧补空格） |
| 19–20 | 历元年份 | `epoch` / `EPOCH`（年份部分） | 两位年份；57–99 表示 1957–1999，00–56 表示 2000–2056 |
| 21–32 | 历元日（年积日与小数） | `epoch` / `EPOCH`（日期与时间部分） | 例如 `358.50000000` 表示当年第 358 天正午 UTC |
| 34–43 | 平运动一阶导数 | `meanMotionDot` / `MEAN_MOTION_DOT` | 带符号、隐含小数点；TLE 规范将该字段定义为平运动一阶导数的一半，与 OMM 定义不同，**不要手工直接互转** |
| 45–52 | 平运动二阶导数（除以 6） | — | SDK 的 `toOmm` 固定输出 `MEAN_MOTION_DDOT: 0` |
| 54–61 | B* 阻力项 | `bstar` / `BSTAR` | 紧凑指数格式，例如 `-11606-4` 表示 `-0.11606 × 10⁻⁴` |
| 63 | 星历类型 | — | 通常为 `0`（SGP4） |
| 65–68 | 元素集编号 | `ELEMENT_SET_NO` | SDK 的 `toOmm` 固定输出 `1` |
| 69 | 校验位 | — | 前 68 列中数字按数值累加、负号按 1 计，字母 / 空格 / 句点 / 正号计 0，求和后对 10 取模 |

### 第 2 行字段

| 列号（1 起） | TLE 字段 | 对应 AOE / OMM 字段 | 说明 |
| --- | --- | --- | --- |
| 1–2 | 行号 `2 ` | — | 固定为 `2` 加一个空格 |
| 3–7 | 卫星编目编号 | `norad` / `NORAD_CAT_ID` | 与第 1 行一致 |
| 9–16 | 轨道倾角（度） | `inclination` / `INCLINATION` | 范围 0–180 |
| 18–25 | 升交点赤经（度） | `raan` / `RA_OF_ASC_NODE` | 范围 0–360 |
| 27–33 | 偏心率 | `eccentricity` / `ECCENTRICITY` | 7 位整数、隐含前导小数点，如 `0006736` 表示 `0.0006736` |
| 35–42 | 近地点幅角（度） | `argPerigee` / `ARG_OF_PERICENTER` | 范围 0–360 |
| 44–51 | 平近点角（度） | `meanAnomaly` / `MEAN_ANOMALY` | 范围 0–360 |
| 53–63 | 平运动（圈/天） | `meanMotion` / `MEAN_MOTION` | 11 列宽，带小数 |
| 64–68 | 历元圈数 | `revNum` / `REV_AT_EPOCH` | 5 位整数 |
| 69 | 校验位 | — | 前 68 列中数字按数值累加、负号按 1 计，字母 / 空格 / 句点 / 正号计 0，求和后对 10 取模 |

::: warning 关于 TLE 与 AOE 的差别
- TLE **不包含**目标名称、目标类型，这两项来自编目目录或按名称推断；
- TLE 的一阶导数、二阶导数按 TLE 规范编码（部分字段是「除以 2」或紧凑指数格式），而 AOE 归一化与 OMM 使用十进制浮点；混用时容易差一个系数；
- 用 AOE 数据做 SGP4 传播时，直接把 `toOmm(item)` 交给 `satellite.js` 的 `json2satrec()` 即可，无需先转成 TLE。
:::

## OMM 字段映射

OMM（Orbit Mean-Elements Message）使用与 CCSDS 标准一致的字段名，是 AOE 数据进入 SGP4 的桥梁。SDK 提供 `toOmm(item)`（Python：`to_omm(item)`）完成 `CatalogItem` → OMM 的转换：

| OMM 关键字 | 来自 `CatalogItem` | 缺失时的取值（SDK） |
| --- | --- | --- |
| `OBJECT_NAME` | `name` | — |
| `OBJECT_ID` | `objectId` / `object_id` | `AOE-<norad>` |
| `EPOCH` | `epoch` | 当前时间 ISO（仅兜底，不建议依赖） |
| `MEAN_MOTION` | `meanMotion` / `mean_motion` | — |
| `ECCENTRICITY` | `eccentricity` | — |
| `INCLINATION` | `inclination` | — |
| `RA_OF_ASC_NODE` | `raan` | — |
| `ARG_OF_PERICENTER` | `argPerigee` / `arg_perigee` | — |
| `MEAN_ANOMALY` | `meanAnomaly` / `mean_anomaly` | — |
| `NORAD_CAT_ID` | `norad` | — |
| `ELEMENT_SET_NO` | — | 固定 `1` |
| `BSTAR` | `bstar` | `0.00005` |
| `MEAN_MOTION_DOT` | `meanMotionDot` / `mean_motion_dot` | `0` |
| `REV_AT_EPOCH` | `revNum` / `rev_num` | `0` |
| `MEAN_MOTION_DDOT` | — | 固定 `0` |

国际空间站的 `toOmm(item)` 输出：

```json
{
  "OBJECT_NAME": "ISS (ZARYA)",
  "OBJECT_ID": "1998-067A",
  "EPOCH": "2026-12-24T11:00:00Z",
  "MEAN_MOTION": 15.499657,
  "ECCENTRICITY": 0.0006736,
  "INCLINATION": 51.633,
  "RA_OF_ASC_NODE": 78.3463,
  "ARG_OF_PERICENTER": 163.546,
  "MEAN_ANOMALY": 89.1003,
  "NORAD_CAT_ID": 25544,
  "ELEMENT_SET_NO": 1,
  "BSTAR": 0.0000987,
  "MEAN_MOTION_DOT": 0,
  "REV_AT_EPOCH": 0,
  "MEAN_MOTION_DDOT": 0
}
```

### 交给 SGP4 传播

```ts
import { json2satrec, propagate } from 'satellite.js'
import { toOmm } from '@openspace-ea/aoe-sdk'

const satrec = json2satrec(toOmm(item))
const pv = propagate(satrec, new Date()) // position / velocity 单位均为 km、km/s
```

```python
from aoe_sdk import to_omm

omm = to_omm(item)  # dict，键名与 OMM 规范一致
print(omm["OBJECT_NAME"], omm["MEAN_MOTION"])
```

`toOmm` 输出的 `OMMJsonObject` 与 `satellite.js` 的 `json2satrec` 直接兼容；Python 端输出的字典可传入任何接受 OMM 关键字（`MEAN_MOTION`、`ECCENTRICITY` 等）的 SGP4 实现。

## 快照 JSON 格式

每日快照与仓库内置示例快照都是 JSON 文档，解压后结构如下：

```json
{
  "source": "AOE (spacemapper) 实时接口",
  "exportedAt": "2026-12-31T02:21:43.000Z",
  "sourceCount": 20129,
  "count": 20129,
  "items": [
    { "id": "aoe-25544", "norad": 25544, "name": "ISS (ZARYA)", "type": "payload", "...": "…" }
  ]
}
```

| 顶层字段 | 类型 | 说明 |
| --- | --- | --- |
| `source` | string | 数据来源说明 |
| `exportedAt` | string | 快照导出的 ISO UTC 时间（取拉取完成时刻） |
| `sourceCount` | number | 接口返回的原始记录条数 |
| `count` | number | 归一化后的有效目标数（按 NORAD 去重后） |
| `items` | array | 归一化后的 `CatalogItem` 数组，按 `norad` 升序；**不含 `raw` 字段**，以减小体积 |

- **每日快照**：由 GitHub Actions 生成并发布到 Releases，文件名 `aoe-snapshot-YYYY-MM-DD.json.gz`，标签 `snapshot-YYYY-MM-DD`。详见 [每日快照与示例数据](/guide/snapshots)。
- **内置示例快照**：位于仓库 `public/data/aoeSnapshot.json`，共 25,079 条（`exportedAt` 为 `2026-12-28T09:33:42Z`），除 AOE 记录外还保留了部分空间碎片数据，因此 `count` 可能大于 `sourceCount`；文件未压缩，可直接用于离线练习。

::: tip 加载快照时注意
快照里的 `items` 已经是归一化结构（camelCase 字段），直接按 `CatalogItem` 使用即可，不需要再次调用 `normalizeRecords`——它面向的是接口原始记录，重复归一化可能丢失 `revNum` 等别名不覆盖的字段。
:::

## 下一步

- 想看每个字段的中文释义与示例值：[字段词典](/fields/)
- 想把位置算到经纬度或 3D 场景：[坐标系与转换速查](/formats/coordinates)
- 想直接拉取或下载数据：[API 参考](/api/) · [每日快照](/guide/snapshots)
