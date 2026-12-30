# AOE Beginner · 卫星轨道数据入门

写给「从未接触过卫星数据」的人的动手教程站点：从申请太空地图（spacemapper.cn）账号和 API Key 开始，拉取 AOE（ADS Orbital Elements）轨道数据，用表格读懂每个字段，最后用 Three.js 把地球和卫星亲手渲染到 3D 场景里。

## 功能

- **概览**：学习路径、进度状态与 AOE 数据简介，右侧展示 Jason-2 卫星 3D 模型（镜头缓慢环绕，支持鼠标拖拽旋转与滚轮缩放）。
- **申请 API Key**：官方申请流程与逐项勾选清单，说明 API Token 与 API 密钥的区别，并给出最小 curl 示例。
- **配置并拉取**：填写 API Token 测试连接并流式拉取 AOE 数据；也支持加载内置示例快照（约 2.5 万条，离线可用）或导入本地 JSON 文件。Token 只保存在当前页面内存中，刷新页面即清除，不写入浏览器存储。
- **表格读字段**：分页浏览数据，点击任意字段查看中文解释、单位、原始字段名与读懂要点；可跳转到 3D 页查看指定卫星。
- **3D 看卫星**：引导式教学页面
  1. 用 Three.js 一步步渲染地球：场景与相机 → 球体贴图 → 昼夜、云层、大气辉光着色器；
  2. 选择 AOE 数据来源，可指定单颗卫星或默认抽样 20 颗代表性目标；
  3. 通过 SGP4 传播位置并渲染卫星模型，同时为每颗卫星绘制闭环轨道（解析椭圆 + 惯性系固定，按格林尼治恒星时整体旋转，无首尾缺口与抖动），支持点选、搜索、镜头跟随、时间暂停与倍速。

## 子项目：AOE SDK

仓库 `aoe-sdk/` 目录提供可独立使用的开源 SDK（TypeScript / JavaScript 与 Python 双实现），与教学应用共享同一套字段归一化、类型推断、轨道换算与中文词典逻辑：

- `aoe-sdk/typescript/`：npm 包 `@openspace-ea/aoe-sdk`，零运行时依赖，Node.js 18+
- `aoe-sdk/python/`：PyPI 包 `aoe-sdk`，仅依赖标准库，Python 3.9+
- 详情与使用示例见 [aoe-sdk/README.md](aoe-sdk/README.md)，字段词典见 [aoe-sdk/docs/FIELDS.md](aoe-sdk/docs/FIELDS.md)

## 技术栈

- Vue 3 + TypeScript + Vite 6 + Vue Router（hash 路由）
- Three.js（地球着色器、卫星 InstancedMesh、GLTF/Draco 模型加载）
- satellite.js（SGP4 轨道传播、ECI → ECEF 坐标转换）

## 快速开始

需要 Node.js 18+。

```bash
npm install
npm run dev        # 本地开发，http://127.0.0.1:1234/
npm run typecheck  # TypeScript 类型检查
npm run build      # 生产构建，输出到 dist/
npm run preview    # 预览生产构建
```

## 目录结构

```
aoe-sdk/                       AOE SDK 子项目（TypeScript / Python）
public/data/aoeSnapshot.json   内置示例快照
src/views/                     五个页面（概览 / 申请 / 配置拉取 / 表格 / 3D）
src/engine/ThreeGlobe.ts       Three.js 地球（昼夜、云层、大气辉光）
src/engine/ThreeSatelliteLayer.ts  卫星实例化图层、选中高亮、拾取
src/engine/ThreeEarthScene.ts  3D 场景、SGP4 传播、闭环轨道、相机跟随
src/engine/HeroModelScene.ts   首页 Jason-2 模型展示
src/services/aoeApi.ts         AOE 接口请求与流式拉取
src/stores/aoeStore.ts         配置、数据与学习进度状态
static/models, static/draco     卫星模型与 Draco 解码器（构建时复制到 assets/）
```

## 部署

`vite.config.ts` 使用 `base: './'` 与 hash 路由，`npm run build` 后的 `dist/` 可直接部署到任意静态托管（如 GitHub Pages、Vercel、Netlify），无需服务端配置。

## 说明

- 内置示例快照来自太空地图 AOE 接口的历史导出，仅用于学习与演示，不用于专业分析或实时跟踪。
- 请求直接从浏览器发往 `https://spacemapper.cn`，不经过第三方服务器；接口默认使用 `channel=KY`。
