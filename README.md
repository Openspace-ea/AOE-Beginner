# AOE Beginner · 卫星轨道数据入门

写给「从未接触过卫星数据」的人的动手教程站点：从申请太空地图（spacemapper.cn）账号和 API Key 开始，拉取 AOE（ADS Orbital Elements）轨道数据，用表格读懂每个字段，最后用 Three.js 把地球和卫星亲手渲染到 3D 场景里。

本仓库同时包含教学应用、**AOE 字段与格式文档站** 与可独立使用的 **AOE SDK** 子项目，方便学完之后查阅字段、复用同一套数据能力。

- 在线教学站：https://openspace-ea.com/aoe-beginner/
- 字段与格式文档站：https://openspace-ea.com/aoe-docs/
- 社区资源入口：[Awesome AOE](https://github.com/Openspace-ea/awesome-aoe)
- 每日快照：[Releases](https://github.com/Openspace-ea/AOE-Beginner/releases)
- 仓库地址：https://github.com/Openspace-ea/AOE-Beginner

完整的社区链路：**Awesome AOE（入口）→ AOE 文档站（字段 / 格式 / API）→ AOE SDK 与每日快照（动手使用）→ AOE Beginner 教学站（从零实践）**。

## 教学应用功能

- **概览**：学习路径、进度状态与 AOE 数据简介；右侧展示 Jason-2 卫星 3D 模型，镜头缓慢自动环绕，并支持鼠标拖拽旋转与滚轮缩放。
- **申请 API Key**：官方申请流程与逐项勾选清单，说明 API Token 与 API 密钥的区别，并给出最小 curl 示例。
- **配置并拉取**：填写 API Token 测试连接并流式拉取 AOE 数据；也支持加载内置示例快照（约 2.5 万条，离线可用）或导入本地 JSON 文件。接口固定使用 `channel=KY`，不提供国际轨道数据库通道。Token 与所有完成状态只保存在当前页面内存中，刷新页面即清除，不写入浏览器存储。
- **表格读字段**：分页浏览数据，点击任意字段查看中文解释、单位、原始字段名与读懂要点；可跳转到 3D 页查看指定卫星。
- **3D 看卫星**：引导式教学页面
  1. 用 Three.js 一步步渲染地球：场景与相机 → 球体贴图 → 昼夜、云层、大气辉光着色器；
  2. 选择 AOE 数据来源，可指定单颗卫星或默认抽样 20 颗代表性目标；
  3. 通过 SGP4 传播位置并渲染卫星模型，同时为全部已渲染卫星绘制闭环轨道（解析椭圆 + 惯性系固定，按格林尼治恒星时整体旋转，无首尾缺口与抖动），支持点选、搜索、镜头跟随、时间暂停与倍速。

## 仓库结构

```
AOE Beginner/
├── src/                        教学应用源码
│   ├── views/                  五个页面（概览 / 申请 / 配置拉取 / 表格 / 3D）
│   ├── engine/                 Three.js 地球、卫星图层、场景与首页模型
│   ├── services/aoeApi.ts      AOE 接口请求与流式拉取
│   ├── stores/aoeStore.ts      配置、数据与学习进度状态（仅内存）
│   ├── data/                   字段词典、归一化与轨道换算
│   └── components/             通用组件（加载面板、字段词典弹窗等）
├── public/data/aoeSnapshot.json  内置示例快照（约 2.5 万条）
├── static/models, static/draco   卫星模型与 Draco 解码器（构建时复制到 assets/）
├── aoe-sdk/                    子项目：AOE SDK（TypeScript / Python 双实现）
│   ├── typescript/             npm 包 @openspace-ea/aoe-sdk
│   ├── python/                 PyPI 包 aoe-sdk
│   └── docs/FIELDS.md          字段词典
├── aoe-docs/                   子项目：AOE 字段与格式文档站（VitePress）
│   ├── .vitepress/             站点配置、主题与交互组件
│   ├── guide/ fields/ formats/ api/   文档页面
│   ├── public/openapi/         OpenAPI 3.1 规范
│   ├── public/postman/         Postman 集合与环境变量
│   └── scripts/                字段数据同步脚本
├── index.html
├── vite.config.ts
└── package.json
```

## 子项目：AOE SDK

`aoe-sdk/` 提供可独立安装的开源 SDK，与教学应用共享同一套字段归一化、类型推断、轨道换算与中文词典逻辑：

- **TypeScript / JavaScript**（`aoe-sdk/typescript/`）：零运行时依赖，Node.js 18+，支持进度回调、超时与 `AbortSignal`。
- **Python**（`aoe-sdk/python/`）：仅依赖标准库，Python 3.9+。

核心能力：

- 一行拉取 AOE 全量数据，自动兼容数组及 `data` / `list` / `records` / `rows` / `items` / `result` 等包裹结构
- 归一化字段并去重、按 NORAD 排序，自动推断目标类型（`payload` / `debris` / `rocketBody`）
- 轨道换算：周期、半长轴、平均高度、近地点 / 远地点高度，以及可直接用于 SGP4 的 `toOmm`
- 内置 19 个字段的中文词典与格式化方法
- 统一 `AoeApiError`，覆盖鉴权失败、超时、业务错误与非法 JSON

### TypeScript 快速开始

```bash
cd aoe-sdk/typescript
npm install
npm run build
```

```ts
import { AoeClient } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({ token: process.env.AOE_TOKEN! })
const { items, meta } = await client.list()
console.log(meta.count, items[0].name)
```

### Python 快速开始

```bash
cd aoe-sdk/python
pip install -e .
```

```python
import os
from aoe_sdk import AoeClient

client = AoeClient(token=os.environ["AOE_TOKEN"])
result = client.list()
print(result.meta.count, result.items[0].name)
```

更多用法、参数、错误处理与字段说明见 [aoe-sdk/README.md](aoe-sdk/README.md) 与 [aoe-sdk/docs/FIELDS.md](aoe-sdk/docs/FIELDS.md)。

## 子项目：AOE 文档站

`aoe-docs/` 是基于 VitePress 的静态文档站，线上地址 https://openspace-ea.com/aoe-docs/，内容与 SDK 字段定义同源：

- **字段词典**：19 个字段的单位、接口原始字段、中文释义、示例值与「怎么看」，支持分组筛选与关键词搜索的交互式速查。
- **格式与坐标系**：JSON 原始记录与归一化结构对照、TLE 两行根数位次、OMM 字段映射、快照结构；ECI → ECEF → 经纬高与 Three.js 场景映射、派生量公式与轨道参数快算器。
- **API 与工具**：接口参考与错误处理、可交互浏览的 OpenAPI 3.1 规范、可导入的 Postman 集合与环境变量、curl / SDK 示例。
- **数据与生态**：每日快照与内置示例数据的加载方式、AOE 社区链路入口。

```bash
npm run docs:dev      # 本地开发，http://127.0.0.1:5174/aoe-docs/
npm run docs:build    # 生产构建，输出到 aoe-docs/.vitepress/dist/
npm run docs:preview  # 预览构建产物
npm run docs:sync     # 从 SDK 的 FIELD_DOCS 重新生成文档字段数据
```

> 首次运行需先在 `aoe-docs/` 下执行 `npm install`；`docs:sync` 需要先构建 `aoe-sdk/typescript`。

## 每日快照机制

仓库通过 GitHub Actions 每天自动归档一份 AOE 全量轨道数据快照，发布到 GitHub Releases，供社区下载与复现分析：

- 工作流：[.github/workflows/daily-snapshot.yml](.github/workflows/daily-snapshot.yml)，每天 UTC 02:17（北京时间 10:17）主运行，UTC 05:43 备用重试（避开整点调度高峰；若当日快照已存在则跳过），也支持在 Actions 页面手动触发（`workflow_dispatch`）。
- 脚本：[scripts/daily-snapshot.mjs](scripts/daily-snapshot.mjs)，复用 `aoe-sdk/typescript` 拉取并归一化数据，生成 `aoe-snapshot-YYYY-MM-DD.json.gz`。
- 存储：每天创建一个 Release，标签为 `snapshot-YYYY-MM-DD`，附件即当日快照；快照不提交进 Git 仓库，避免仓库膨胀。
- 格式：gzip 压缩的 JSON，解压后为 `{ source, exportedAt, sourceCount, count, items }`，`items` 字段与教学应用内置示例快照一致（不含原始 `raw` 记录）。

启用前需要在 GitHub 仓库的 **Settings → Secrets and variables → Actions** 中添加名为 `AOE_TOKEN` 的 Secret（值为太空地图 API Key）。

本地手动生成快照：

```bash
npm ci --prefix aoe-sdk/typescript
npm run build --prefix aoe-sdk/typescript
AOE_TOKEN=你的Token node scripts/daily-snapshot.mjs   # 输出到 snapshots/（已加入 .gitignore）
```

## 技术栈

- Vue 3 + TypeScript + Vite 6 + Vue Router（hash 路由）
- Three.js（地球着色器、卫星 InstancedMesh、GLTF/Draco 模型加载、OrbitControls）
- satellite.js（SGP4 轨道传播、ECI → ECEF 坐标转换）

## 快速开始（教学应用）

需要 Node.js 18+。

```bash
npm install
npm run dev        # 本地开发，http://127.0.0.1:1234/
npm run typecheck  # TypeScript 类型检查
npm run build      # 生产构建，输出到 dist/
npm run preview    # 预览生产构建
```

## 部署

`vite.config.ts` 使用 `base: './'` 与 hash 路由，`npm run build` 后的 `dist/` 可直接部署到任意静态托管（如 GitHub Pages、Vercel、Netlify）或子路径下，无需服务端配置。

当前线上地址：https://openspace-ea.com/aoe-beginner/

文档站 `aoe-docs/` 的 `base` 为 `/aoe-docs/`，`npm run docs:build` 后将 `aoe-docs/.vitepress/dist/` 的内容上传到服务器 `/var/www/aoe-docs/`，并由 nginx 将 `/aoe-docs/` 指向该目录即可；当前线上地址：https://openspace-ea.com/aoe-docs/

## 说明

- 内置示例快照来自太空地图 AOE 接口的历史导出，仅用于学习与演示，不用于专业分析或实时跟踪。
- 请求直接从浏览器发往 `https://spacemapper.cn`，不经过第三方服务器；接口默认使用 `channel=KY`。
- Token 与学习进度仅保存在页面内存中，刷新即重置；请勿在公共设备上保存或分享你的 API Key。
