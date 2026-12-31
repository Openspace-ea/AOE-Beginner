# 字段词典

SDK 将接口返回的原始记录归一化为统一的 `CatalogItem`，并附带每个字段的中文释义。TypeScript 与 Python 两端的字段含义一致（Python 使用 `snake_case` 命名）。

全表共 **19 个字段**：6 个标识信息、9 个轨道根数、4 个派生量。字段定义与 [aoe-sdk/typescript/src/fields.ts](https://github.com/Openspace-ea/AOE-Beginner/blob/main/aoe-sdk/typescript/src/fields.ts) 及 [aoe-sdk/docs/FIELDS.md](https://github.com/Openspace-ea/AOE-Beginner/blob/main/aoe-sdk/docs/FIELDS.md) 同源。

## 标识信息（identity）

| 字段（TS / Python） | 单位 | 接口原始字段 | 含义 | 怎么看 |
| --- | --- | --- | --- | --- |
| `name` | — | `OBJECT_NAME` / `NAME` | 空间目标名称 | 名称可能重复，唯一标识是 NORAD 编号；含 `DEB` 多为碎片，`R/B` 多为火箭残骸，`STARLINK` 为星链卫星 |
| `norad` | — | `NORAD_CAT_ID` / `NORAD_ID` / `CAT_ID` 等 | NORAD / AOE 编目编号 | 国际空间站 `25544`，中国空间站天和核心舱 `48274` |
| `type` | — | `OBJECT_TYPE` / `type`（无则按名称推断） | 目标类型：`payload` 卫星载荷 / `debris` 碎片 / `rocketBody` 火箭残骸 | 碎片与火箭残骸占近地轨道物体大多数 |
| `objectId` / `object_id` | — | `OBJECT_ID` / `INTLDES` | 国际编号，如 `2024-169A` | 前 4 位年份，中间为当年发射序号，末尾字母区分同批次物体，`R/B` 表示箭体 |
| `epoch` | UTC 时间 | `EPOCH` / `EPOCH_UTC` | 轨道根数对应的历元时刻 | 历元越旧，SGP4 推算误差越大 |
| `sourceObjectType` / `source_object_type` | — | `OBJECT_TYPE`（原文） | 数据源给出的原始类型标注 | 用于核对中文类型 |

## 轨道根数（orbit）

| 字段（TS / Python） | 单位 | 接口原始字段 | 含义 | 怎么看 |
| --- | --- | --- | --- | --- |
| `meanMotion` / `mean_motion` | 圈/天 | `MEAN_MOTION` | 平运动，每天绕地球圈数 | 约 15.5 ≈ 400 km LEO；约 1 ≈ 35786 km GEO |
| `meanMotionDot` / `mean_motion_dot` | 圈/天² | `MEAN_MOTION_DOT` | 平运动一阶导数 | 正值表示轨道衰减，常见量级 10⁻⁶ ~ 10⁻⁴ |
| `eccentricity` | 0 ~ 1 | `ECCENTRICITY` | 偏心率，描述轨道有多扁 | 0.001 接近正圆；0.1 以上椭圆明显 |
| `inclination` | 度 | `INCLINATION` | 轨道倾角，轨道面与赤道面夹角 | 卫星能到达的最高纬度约等于倾角 |
| `raan` | 度 | `RA_OF_ASC_NODE` / `RA_OF_ASC` | 升交点赤经 | 决定轨道平面朝向；同壳层星座的倾角与 RAAN 接近 |
| `argPerigee` / `arg_perigee` | 度 | `ARG_OF_PERIGEE` / `ARG_OF_PERICENTER` | 近地点幅角 | 从升交点量到近地点的角度，圆轨道参考意义不大 |
| `meanAnomaly` / `mean_anomaly` | 度 | `MEAN_ANOMALY` | 平近点角，历元时目标在轨道上的位置 | 0° 在近地点附近，180° 在远地点附近 |
| `bstar` | 1/地球半径 | `BSTAR` | B* 大气阻力项 | 数值越大衰减越快；紧凑科学计数法 `98593-4` 表示 0.98593×10⁻⁴ |
| `revNum` / `rev_num` | 圈 | `REV_AT_EPOCH` | 历元轨道累计圈数 | 圈数大可粗略反映在轨时间较长 |

## 派生量（derived）

派生量不是接口直接返回的字段，而是 SDK 的工具函数按下面公式计算得到。公式推导与在线快算器见 [坐标系与转换速查 · 派生量公式](/formats/coordinates#派生量公式)。

| 字段 / 函数 | 单位 | 计算方式 | 含义 |
| --- | --- | --- | --- |
| `orbitalPeriodMinutes` / `orbital_period_minutes` | 分钟 | `1440 ÷ meanMotion` | 绕地球一圈所需时间 |
| `semiMajorAxisKm` / `semi_major_axis_km` | km | 开普勒第三定律，由平运动反推 | 轨道半长轴 |
| `approximateAltitudeKm` / `approximate_altitude_km` | km | 半长轴 − 6371 | 等效圆轨道平均高度 |
| `perigeeAltitudeKm` / `perigee_altitude_km` | km | a × (1 − e) − 6371 | 近地点高度；低于约 200 km 易再入 |
| `apogeeAltitudeKm` / `apogee_altitude_km` | km | a × (1 + e) − 6371 | 远地点高度 |

## 交互式字段速查

按分组筛选或输入关键词（字段名、原始字段、含义）即时过滤，示例值来自内置快照中的国际空间站记录：

<FieldExplorer />

## 归一化与类型推断

SDK 的 `normalizeRecords`（Python：`normalize_records`）负责把接口原始记录转换为统一的 `CatalogItem`，规则如下：

- **必要条件**：`NORAD / AOE 编号 > 0`、历元可解析、`MEAN_MOTION > 0`，三者缺一即跳过并计入 `skipped`。
- **去重与排序**：以 `norad` 为键去重，后出现的同编号记录覆盖先前的记录；结果按 `norad` 升序排列。
- **ID 生成**：`id = "aoe-" + norad`，例如 `aoe-25544`。
- **名称兜底**：缺少名称时使用 `NORAD <编号>` 作为名称。
- **字段别名**：读取字段时按固定优先级尝试多个别名，例如编号尝试 `NORAD_CAT_ID` → `NORAD_ID` → `norad_id` → `NORAD` → `SSC` → `CAT_ID` → `catId` → `norad`。
- **数值兜底**：数值字段缺失或无法解析时回退为 `0`，不会抛出异常；原始记录仍保存在 `raw` 字段中（发布每日快照时剔除）。

### 历元格式

`toEpoch` / `to_epoch` 会把以下格式统一为 ISO UTC（去掉毫秒，以 `Z` 结尾）：

| 输入形式 | 示例 | 说明 |
| --- | --- | --- |
| ISO 8601（带时区或偏移） | `2026-12-20T01:00:00Z`、`2026-12-20 09:00:00+08:00` | 统一转换为 UTC |
| 紧凑格式 16 位 | `2612200100000000` | `YYMMDDhhmmss` + 4 位小数秒（AOE 规范），秒的小数部分被丢弃 |
| 紧凑格式 14 位 | `20261220010000` | `YYYYMMDDhhmmss` |
| 紧凑格式 12 位 | `261220010000` | `YYMMDDhhmmss`（旧版应用兼容，SDK 同样支持） |
| 其他可被 `Date` 解析的日期 | `2026-12-20` | 仅作为兜底；不含 `-`、`T` 或空格的纯数字串不会被当作时间 |

### 目标类型推断

SDK 优先读取接口返回的类型字段（`OBJECT_TYPE` / `objectType` / `sourceObjectType` / `TYPE` / `type`），按别名映射：

| 接口原文（不区分大小写） | 归一化类型 | 中文标签 |
| --- | --- | --- |
| `PAYLOAD`、`SATELLITE`、`卫星` | `payload` | 卫星载荷 |
| `DEBRIS`、`碎片` | `debris` | 碎片 |
| `ROCKET BODY`、`ROCKET_BODY`、`ROCKETBODY`、`R/B`、`火箭残骸` | `rocketBody` | 火箭残骸 |

接口未返回可识别类型时，按名称推断：

- 名称含 `R/B`（词边界）或 `ROCKET BODY` → `rocketBody`
- 名称含 `DEB` 或 `DEBRIS`（词边界） → `debris`
- 其余视为 `payload`

同时 `sourceObjectType` 会被写入规范化后的原始类型标签（`PAYLOAD` / `DEBRIS` / `ROCKET BODY`），方便核对。

### 响应包裹兼容

接口返回可能是数组，也可能把记录数组包在 `data`、`list`、`records`、`rows`、`items` 或 `result` 中（支持一层嵌套，例如 `{ data: { items: [...] } }`）。`extractList` 会按上述顺序提取。若列表为空，SDK 会读取响应中的 `code` 与 `msg` / `message`，抛出带提示的 `AoeApiError`。

### 格式化与词典 API

```ts
import { FIELD_DOCS, getFieldDoc, formatFieldValue, TYPE_LABEL, TYPE_COLOR } from '@openspace-ea/aoe-sdk'

formatFieldValue(item, 'inclination') // '51.6330°'
formatFieldValue(item, 'bstar')       // '9.8700e-5'
getFieldDoc('meanMotion')             // 完整字段释义对象
```

```python
from aoe_sdk import FIELD_DOCS, format_field_value

format_field_value(item, "inclination")  # '51.6330°'
```

`TYPE_LABEL` 与 `TYPE_COLOR` 提供目标类型的中文标签与展示颜色：

| 类型 | 标签 | 颜色 |
| --- | --- | --- |
| `payload` | 卫星载荷 | `#4caf50` |
| `debris` | 碎片 | `#ff4d4f` |
| `rocketBody` | 火箭残骸 | `#ff9800` |
