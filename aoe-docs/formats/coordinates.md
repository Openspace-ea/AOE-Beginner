# 坐标系与转换速查

AOE 给出的是**轨道根数**，回答的是「轨道长什么样」；要回答「卫星现在在哪、在地面哪个位置、在 3D 场景里画在哪」，需要把根数经过 SGP4 传播和坐标系转换。本页给出各坐标系的关系、换算公式、可直接复制的代码，以及派生量公式与在线快算器。

## 坐标系一览

| 坐标系 | 原点 / 轴 | 单位 | 在 AOE 链路中的用途 |
| --- | --- | --- | --- |
| 开普勒根数（轨道要素） | 以地球质心为焦点的一组根数 | 度、圈/天、无量纲 | AOE 的 `meanMotion`、`eccentricity`、`inclination`、`raan`、`argPerigee`、`meanAnomaly` 等 |
| TEME / ECI（准惯性系） | 地心；Z 轴指向北极，X 轴指向春分点方向 | km、km/s | SGP4 的输入与输出；`satellite.js` 的 `propagate()` 返回的位置与速度就在此系 |
| ECEF（地心地固系） | 地心；随地球自转，X 轴穿过本初子午线，Z 轴指向北极 | km、km/s | 把惯性位置转到与地球固连的坐标，便于和地面、地图对齐 |
| 大地坐标（经纬高） | WGS84 参考椭球 | 度、度、km | 显示星下点、过境预报、地面轨迹 |
| Three.js 场景坐标 | 地心；Y 轴朝上 | 1 单位 = 6371 km | 3D 渲染：地球、卫星与轨道 |

::: tip TEME 与 ECI 的差别
严格来说，SGP4 使用的是 TEME（True Equator Mean Equinox）准惯性系；日常交流和 `satellite.js` 文档里常统称为 ECI。对教学与一般可视化，直接把它当作 ECI 处理即可。
:::

## 从根数到场景坐标的流程

```text
CatalogItem（AOE 归一化记录）
   │  toOmm(item)
   ▼
OMM 对象 ──json2satrec()──▶ satrec
   │
   │  propagate(satrec, date)
   ▼
位置 / 速度（TEME / ECI，km、km/s）
   │
   ├─ gstime(date) ──▶ GMST 角 θ（弧度）
   │
   ├─ 绕 Z 轴旋转 −θ ──▶ ECEF（km）──▶ 大地坐标（经纬高）
   │
   └─ 坐标轴重排与缩放 ──▶ Three.js 场景坐标（Y 轴朝上，1 单位 = 6371 km）
```

## ECI → ECEF

把惯性系坐标绕 Z 轴旋转格林尼治恒星时角 θ = GMST（Greenwich Mean Sidereal Time）即可得到地固系坐标。`satellite.js` 的 `gstime(date)` 返回弧度：

```ts
import { gstime } from 'satellite.js'

const theta = gstime(date) // 弧度，GMST
const cos = Math.cos(theta)
const sin = Math.sin(theta)

// 位置：ECI (km) → ECEF (km)
const ex = x * cos + y * sin
const ey = -x * sin + y * cos
const ez = z

// 速度：同样的旋转（km/s）
const vex = vx * cos + vy * sin
const vey = -vx * sin + vy * cos
const vez = vz
```

公式写法：

```text
x_ecef =  x_eci · cosθ + y_eci · sinθ
y_ecef = −x_eci · sinθ + y_eci · cosθ
z_ecef =  z_eci
```

- GMST 表示春分点方向与本初子午线方向之间的夹角，随地球自转持续增大（约 360.9856°/平太阳日，恒星日约 86164.09 s）。
- ECI ↔ ECEF 是纯旋转，**不是**简单的经度加减，θ 必须按当前时刻计算。
- `satellite.js` 也提供 `eciToEcf(eci, gmst)` 直接完成该转换。

## ECEF → 大地坐标（经纬高）

`satellite.js` 的 `eciToGeodetic(positionEci, gmst)` 会先转入地固系再按 WGS84 椭球求大地坐标，返回的经纬度为**弧度**、高度为 km：

```ts
import { eciToGeodetic, radiansToDegrees } from 'satellite.js'

const geo = eciToGeodetic(positionEci, gstime(date))
const lat = radiansToDegrees(geo.latitude)   // 北纬为正
const lon = radiansToDegrees(geo.longitude)  // 东经为正
const alt = geo.height                       // km
```

若手上已经是 ECEF 坐标，可用 `satellite.js` 的 `geodeticToEcf(geodetic)` 反向验证；实际项目中最省事的是直接用 `eciToGeodetic`，避免自己实现椭球迭代。

## Three.js 场景映射

教学站用一个半径为 1 的球体表示地球（1 单位 = 6371 km），Three.js 默认 **Y 轴朝上**，而 ECEF 是 **Z 轴朝上**，所以需要重排坐标轴：

```ts
const R = 6371 // km

// ECEF (km) → Three.js 场景坐标（Y 轴朝上）
const sceneX = ex / R
const sceneY = ez / R
const sceneZ = -ey / R

// 速度方向同理（若需要画速度箭头）
const sceneVx = vex / R
const sceneVy = vez / R
const sceneVz = -vey / R
```

关于轨道线：教学站先按每条目标自己的根数在惯性系里解析出**闭合椭圆**，再把整个轨道组按恒星时旋转 `rotation.y = -gstime(date)`；卫星位置每帧传播后同步更新。这样轨道既闭环、不抖动，又能和地球自转保持一致，比每帧重新采样轨道点更稳定。

## 完整示例：国际空间站（历元时刻）

以示例快照中的国际空间站记录为例（`epoch = 2026-12-24T11:00:00Z`）：

| 步骤 | 结果 |
| --- | --- |
| 输入根数 | `meanMotion = 15.499657`、`eccentricity = 0.0006736`、`inclination = 51.633°`、`raan = 78.3463°`、`argPerigee = 163.546°`、`meanAnomaly = 89.1003°` |
| GMST（`gstime(date)`） | `4.502753 rad` ≈ `257.9887°` |
| ECI 位置（km） | `x = 3542.138`，`y = −2788.707`，`z = −5090.041` |
| ECEF 位置（km） | `x = 1990.519`，`y = 4044.930`，`z = −5090.041` |
| 大地坐标 | 纬度 `63.7981°`，经度 `−48.6479°`，高度 `433.29 km` |
| Three.js 场景坐标（R = 6371） | `x = 0.3124`，`y = −0.7989`，`z = −0.6349` |

```ts
import { gstime, json2satrec, propagate, eciToGeodetic, radiansToDegrees } from 'satellite.js'
import { toOmm } from '@openspace-ea/aoe-sdk'

const date = new Date('2026-12-24T11:00:00Z')
const satrec = json2satrec(toOmm(issItem))
const pv = propagate(satrec, date)
if (!pv.position) throw new Error('无法传播该目标')

const gmst = gstime(date)
const p = pv.position

// ECI → ECEF
const cos = Math.cos(gmst)
const sin = Math.sin(gmst)
const ex = p.x * cos + p.y * sin
const ey = -p.x * sin + p.y * cos
const ez = p.z

// ECEF → 大地坐标
const geo = eciToGeodetic(p, gmst)
console.log(
  radiansToDegrees(geo.latitude).toFixed(4),
  radiansToDegrees(geo.longitude).toFixed(4),
  geo.height.toFixed(2)
)

// Three.js 场景坐标
const R = 6371
console.log(ex / R, ez / R, -ey / R)
```

::: warning 传播时间与历元
SGP4 的位置精度随「传播时刻 − 历元」间隔增大而下降。上面的示例特意取在历元时刻，方便核对数值；实际使用时用当前时间传入 `propagate(satrec, new Date())`，并尽量选用较新的快照或实时数据。
:::

## 派生量公式

以下公式与 SDK 的 `catalog.ts` / `catalog.py` 完全一致，常量取地球半径 `R = 6371 km`、地球引力常数 `μ = 398600.4418 km³/s²`。

设平运动为 `n`（圈/天）、偏心率为 `e`：

```text
角速度（rad/s）   n_rad = n × 2π ÷ 86400
轨道周期（分钟）   T = 1440 ÷ n
半长轴（km）       a = ∛( μ ÷ n_rad² )
平均轨道高度（km） h ≈ a − R
近地点高度（km）   h_p = a × (1 − e) − R
远地点高度（km）   h_a = a × (1 + e) − R
```

SDK 对应函数：

| 公式 | TypeScript | Python |
| --- | --- | --- |
| 轨道周期 | `orbitalPeriodMinutes(item)` | `orbital_period_minutes(item)` |
| 半长轴 | `semiMajorAxisKm(item)` | `semi_major_axis_km(item)` |
| 平均高度 | `approximateAltitudeKm(item)` | `approximate_altitude_km(item)` |
| 近地点高度 | `perigeeAltitudeKm(item)` | `perigee_altitude_km(item)` |
| 远地点高度 | `apogeeAltitudeKm(item)` | `apogee_altitude_km(item)` |

### 轨道类型速判

| 平均高度 / 特征 | 典型平运动 | 说明 |
| --- | --- | --- |
| LEO（低地球轨道，约 200–2000 km） | 约 11.2–16.5 圈/天 | 国际空间站约 420 km，平运动约 15.5 圈/天，周期约 93 分钟 |
| MEO（中地球轨道） | 约 2–11 圈/天 | 导航卫星等，如 GPS 约 20200 km |
| GEO（地球静止轨道） | 约 1 圈/天（1.0027） | 高度约 35786 km，周期约 1436 分钟 |
| 大椭圆轨道 | 视周期而定 | 偏心率大，近地点低、远地点高，例如闪电型轨道 `e ≈ 0.74` |

::: tip 用半长轴反推平运动
已知高度 `h` 时：`a = h + 6371`，`n_rad = √(μ ÷ a³)`，`n = n_rad × 86400 ÷ (2π)`（圈/天）。
:::

## 在线快算器

调整平运动与偏心率，立即查看周期、半长轴与近远地点高度：

<OrbitCalculator />

## 延伸阅读

- 字段单位与含义：[字段词典](/fields/)
- TLE / OMM 与 AOE 字段的完整对照：[数据格式与字段映射](/formats/)
- SGP4 传播库：[satellite.js](https://github.com/shashwatak/satellite-js) · [python-sgp4](https://github.com/brandon-rhodes/python-sgp4)
