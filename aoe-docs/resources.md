# 社区与生态

这份文档不是一个孤立的页面，而是 AOE 社区资源链路的中枢。下面按「入口 → 文档 → SDK / 快照 → 教学实践」的顺序列出所有相关入口，方便你从任意位置开始。

## 完整链路

```text
Awesome AOE（社区入口）
   │  发现官方资源、教程、SDK、工具与数据镜像
   ▼
AOE 文档站（当前站点）
   │  查字段、查格式、查坐标系、下载 OpenAPI / Postman
   ├──▶ AOE SDK（TypeScript / Python）── 写代码拉取与换算
   ├──▶ 每日快照（GitHub Releases）───── 拿现成数据离线分析
   └──▶ AOE Beginner 教学站 ──────────── 跟着步骤动手做一遍
```

## 入口

| 入口 | 链接 | 说明 |
| --- | --- | --- |
| Awesome AOE | [github.com/Openspace-ea/awesome-aoe](https://github.com/Openspace-ea/awesome-aoe) | 社区资源列表：官方资源、本组织项目、数据与镜像、学习教程、开发库与 SDK、可视化工具 |
| AOE Beginner 教学站 | [openspace-ea.com/aoe-beginner](https://openspace-ea.com/aoe-beginner/) | 零基础动手教程：申请 API Key、配置拉取、表格读字段、Three.js 3D 看卫星与闭环轨道 |
| AOE Beginner 源码 | [github.com/Openspace-ea/AOE-Beginner](https://github.com/Openspace-ea/AOE-Beginner) | 教学应用、AOE SDK、每日快照工作流与内置示例快照 |
| AOE 文档站 | [openspace-ea.com/aoe-docs](https://openspace-ea.com/aoe-docs/) | 字段词典、格式与坐标系、API 与工具 |

## 文档站内的高频入口

- [字段词典](/fields/)：19 个字段的单位、原始字段、示例值与「怎么看」
- [数据格式与字段映射](/formats/)：原始 JSON、归一化结构、TLE 两行根数与 OMM 对照
- [坐标系与转换速查](/formats/coordinates)：ECI → ECEF → 经纬高、Three.js 场景映射、派生量公式与快算器
- [API 参考](/api/) · [OpenAPI 3.1 规范](/api/openapi) · [Postman 与 curl](/api/postman)
- [每日快照与示例数据](/guide/snapshots)

## SDK 与数据

| 资源 | 链接 | 说明 |
| --- | --- | --- |
| AOE SDK（TypeScript） | [aoe-sdk/typescript](https://github.com/Openspace-ea/AOE-Beginner/tree/main/aoe-sdk/typescript) | `@openspace-ea/aoe-sdk`，零运行时依赖，Node.js 18+ |
| AOE SDK（Python） | [aoe-sdk/python](https://github.com/Openspace-ea/AOE-Beginner/tree/main/aoe-sdk/python) | `aoe-sdk`，仅依赖标准库，Python 3.9+ |
| SDK 使用指南 | [SDK 使用指南](/api/sdk) | 安装、配置、方法、字段工具与错误处理 |
| 每日快照 | [Releases](https://github.com/Openspace-ea/AOE-Beginner/releases) | 每天自动归档的 gzip JSON 快照，标签 `snapshot-YYYY-MM-DD` |
| 内置示例快照 | [public/data/aoeSnapshot.json](https://github.com/Openspace-ea/AOE-Beginner/blob/main/public/data/aoeSnapshot.json) | 约 2.5 万条历史数据，离线可用，教学站内置 |
| 字段词典源文件 | [aoe-sdk/docs/FIELDS.md](https://github.com/Openspace-ea/AOE-Beginner/blob/main/aoe-sdk/docs/FIELDS.md) | Markdown 格式的字段词典，与本页同源 |

## 调试与规范文件

- [OpenAPI 3.1 YAML](/openapi/aoe-openapi.yaml)
- [Postman 集合](/postman/aoe.postman_collection.json) · [Postman 环境](/postman/aoe.postman_environment.json)
- [归一化记录示例](/examples/iss-25544.normalized.json) · [原始字段示例](/examples/aoe-raw-record.sample.json)

## 参与贡献

- 发现文档错误、接口变化或有新字段说明：欢迎在 [AOE Beginner Issues](https://github.com/Openspace-ea/AOE-Beginner/issues) 反馈。
- 推荐更多官方文档、教程、工具或数据源：请按 [Awesome AOE 贡献指南](https://github.com/Openspace-ea/awesome-aoe/blob/main/CONTRIBUTING.md) 提交 Issue 或 Pull Request。
- SDK 字段词典与文档站的字段列表保持同源：修改 `aoe-sdk/typescript/src/fields.ts` 后运行 `aoe-docs/scripts/sync-data.mjs` 即可同步示例数据。

## 许可与声明

- 文档站与 AOE SDK 采用 [MIT License](https://github.com/Openspace-ea/AOE-Beginner/blob/main/LICENSE)。
- AOE 数据由太空地图（SpaceMapper）提供；第三方资源收录不代表背书，请自行确认其许可证与数据使用条款。
- 请勿在公开仓库、截图或 Issue 中泄露 API Key。
