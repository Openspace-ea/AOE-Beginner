# AOE 字段词典

SDK 将接口返回的原始记录归一化为统一的 `CatalogItem`，并附带每个字段的中文释义。TypeScript 与 Python 两端的字段含义一致（Python 使用 `snake_case` 命名）。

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

| 字段 / 函数 | 单位 | 计算方式 | 含义 |
| --- | --- | --- | --- |
| `orbitalPeriodMinutes` / `orbital_period_minutes` | 分钟 | `1440 ÷ meanMotion` | 绕地球一圈所需时间 |
| `semiMajorAxisKm` / `semi_major_axis_km` | km | 开普勒第三定律，由平运动反推 | 轨道半长轴 |
| `approximateAltitudeKm` / `approximate_altitude_km` | km | 半长轴 − 6371 | 等效圆轨道平均高度 |
| `perigeeAltitudeKm` / `perigee_altitude_km` | km | a × (1 − e) − 6371 | 近地点高度；低于约 200 km 易再入 |
| `apogeeAltitudeKm` / `apogee_altitude_km` | km | a × (1 + e) − 6371 | 远地点高度 |

## 常量

- `TYPE_LABEL`：`payload → 卫星载荷`，`debris → 碎片`，`rocketBody → 火箭残骸`
- `TYPE_COLOR`：`#4caf50` / `#ff4d4f` / `#ff9800`

## 格式化

```ts
formatFieldValue(item, 'inclination') // '51.6400°'
```

```python
format_field_value(item, "inclination")  # '51.6400°'
```
