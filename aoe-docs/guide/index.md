# 文档导览

这份文档面向所有需要读懂、处理或展示 **AOE（ADS Orbital Elements）** 卫星轨道数据的人。它把散落在接口、SDK 与教学项目中的字段含义、格式差异和坐标换算集中到一处，作为社区的权威参考。

- 如果你完全没有接触过卫星数据：建议先在 [AOE Beginner 教学站](https://openspace-ea.com/aoe-beginner/) 走一遍申请 API Key → 配置拉取 → 表格读字段 → 3D 看卫星的流程，再回来查细节。
- 如果你已经拿到数据：直接跳到 [字段词典](/fields/) 或 [数据格式与字段映射](/formats/)。
- 如果你要写代码：看 [API 参考](/api/) 与 [SDK 使用指南](/api/sdk)。

## AOE 是什么

AOE 是 [太空地图（SpaceMapper）](https://spacemapper.cn) 提供的太空目标轨道元素集合。可以把 AOE 理解为一张「太空物体登记表」：**每一个空间目标占一条记录**，包含编号、名称、类型与一组描述轨道的根数：

- **标识信息**：目标名称、NORAD / AOE 编目编号、国际编号、目标类型、轨道历元；
- **轨道根数**：平运动、偏心率、倾角、升交点赤经、近地点幅角、平近点角、B* 阻力项、历元圈数等；
- **派生量**：由上述根数换算出的轨道周期、半长轴、平均 / 近地 / 远地点高度。

目标类型分为三类：`payload`（卫星载荷）、`debris`（碎片）与 `rocketBody`（火箭残骸）。碎片与火箭残骸在近地轨道物体中占据大多数。

## 文档地图

| 章节 | 你会看到什么 | 适合什么时候读 |
| --- | --- | --- |
| [字段词典](/fields/) | 19 个字段的单位、接口原始字段、中文释义、示例值与「怎么看」；可交互搜索和按分组筛选 | 拿到数据后逐字段理解 |
| [数据格式与字段映射](/formats/) | 接口原始记录 vs SDK 归一化结构、JSON 示例、TLE 两行根数位次、OMM 字段映射、快照结构 | 对接接口、写解析或做格式转换时 |
| [坐标系与转换速查](/formats/coordinates) | 开普勒根数、TEME/ECI、ECEF、经纬高与 Three.js 场景轴系的关系；ECI → ECEF → 经纬度公式；派生量公式与在线快算 | 做 3D 渲染、地图定位或轨道计算时 |
| [API 参考](/api/) | 端点、鉴权、查询参数、响应包裹结构、错误处理与安全提醒 | 直接调用接口时 |
| [OpenAPI 3.1 规范](/api/openapi) | 可交互浏览的规范页面，可下载 YAML 导入 Swagger Editor、Postman 或代码生成器 | 需要标准接口描述时 |
| [Postman 与 curl](/api/postman) | 可导入的 Postman 集合与环境变量、curl / SDK 示例、常见报错排查 | 想快速调通接口时 |
| [SDK 使用指南](/api/sdk) | TypeScript 与 Python SDK 的安装、方法、字段工具与错误处理 | 要在项目里复用数据能力时 |
| [每日快照与示例数据](/guide/snapshots) | 每日自动归档的 gzip JSON 快照、命名与下载方式、离线加载示例 | 需要现成全量数据时 |
| [社区与生态](/resources) | 教学站、SDK 源码、快照 Releases、Awesome AOE 与反馈入口 | 想继续探索或参与贡献时 |

## 五分钟上手路径

1. **准备凭据**：在太空地图个人中心申请 API Key，并确认已开通 AOE 接口权限（流程见 [教学站](https://openspace-ea.com/aoe-beginner/)）。
2. **调通接口**：在终端设置环境变量后执行最小请求，或直接导入 [Postman 集合](/api/postman)。
3. **读懂返回**：对照 [字段词典](/fields/) 理解每个字段的单位与含义；接口原始字段与归一化字段的差异见 [数据格式](/formats/)。
4. **处理数据**：用 [SDK](/api/sdk) 一行归一化，或下载 [每日快照](/guide/snapshots) 离线分析。
5. **算位置与渲染**：需要卫星经纬度或 3D 场景坐标时，按 [坐标系速查](/formats/coordinates) 使用 SGP4 与 GMST 换算。

### 最小请求

```bash
export AOE_TOKEN="你的太空地图 API Key"

curl -sS \
  -H "Authorization: Bearer $AOE_TOKEN" \
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544"
```

国际空间站（NORAD `25544`）归一化后长这样：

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
  "revNum": 0,
  "sourceObjectType": "PAYLOAD"
}
```

::: tip 关于这份示例
上面记录取自 AOE Beginner 仓库内置的示例快照（历元 `2026-12-24T11:00:00Z`），字段定义与 SDK `normalizeRecords` 输出一致。实时接口返回的数值与历元会随时间更新。
:::

## 约定与说明

- **字段命名**：TypeScript 使用 `camelCase`（如 `meanMotion`、`argPerigee`），Python 使用 `snake_case`（如 `mean_motion`、`arg_perigee`），含义完全一致。字段词典同时列出两种命名与接口原始字段名。
- **接口通道**：文档与 SDK 固定使用 `channel=KY`、`format=json`。
- **数据性质**：AOE 数据用于学习与一般分析，不用于专业定轨、碰撞预警或实时跟踪。第三方资源收录不代表背书。
- **内容来源**：本文档的字段定义与 SDK 的 `FIELD_DOCS` 同源（共 19 项），接口行为以当前已公开且 SDK 实际兼容的情况为准；若官方后续发布完整规范，再行补充。
- **参与完善**：发现错误或有补充，欢迎到 [AOE Beginner Issues](https://github.com/Openspace-ea/AOE-Beginner/issues) 反馈，或在 [Awesome AOE](https://github.com/Openspace-ea/awesome-aoe) 推荐更多资源。
