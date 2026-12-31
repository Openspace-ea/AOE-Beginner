---
layout: home
hero:
  name: AOE 字段与格式文档
  text: 读懂卫星轨道数据，从字段到坐标系
  tagline: 面向中文社区的 AOE（ADS Orbital Elements）参考手册：19 个字段的含义与单位、JSON / TLE / OMM 字段映射、ECI / ECEF 转换速查，以及可直接导入的 OpenAPI 规范、Postman 集合与 curl 示例。
  image:
    src: /hero-orbit.svg
    alt: AOE 轨道数据示意
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/
    - theme: alt
      text: 字段词典
      link: /fields/
    - theme: alt
      text: OpenAPI 规范
      link: /api/openapi
features:
  - icon: '19'
    title: 19 个字段词典
    details: 标识信息、轨道根数、派生量逐一说明，含单位、接口原始字段名、示例值与「怎么看」要点。
  - icon: '{}'
    title: JSON / TLE / OMM 映射
    details: 对照 AOE 归一化记录、TLE 两行根数位次与 OMM 字段，明确每个值从哪里来、怎么用。
  - icon: 'ECI'
    title: 坐标系转换速查
    details: SGP4 传播、ECI → ECEF → 经纬度、Three.js 场景映射，以及周期、半长轴与近远地点公式。
  - icon: 'API'
    title: OpenAPI 3.1 与 Postman
    details: 一份可下载的 OpenAPI 规范、可导入的 Postman 集合与环境变量，以及 curl / SDK 示例。
  - icon: 'SDK'
    title: TypeScript 与 Python SDK
    details: 零运行时依赖、字段归一化、类型推断、轨道换算与 OMM 输出，文档与 SDK 字段定义同源。
  - icon: 'GZ'
    title: 每日快照与示例数据
    details: 每日自动归档的 gzip JSON 快照、内置示例快照与加载方式，离线也能练习字段解析。
---

<div class="aoe-section">
  <div class="aoe-section-head">
    <p class="aoe-eyebrow">Quick Start</p>
    <h2>30 秒拿到第一条 AOE 记录</h2>
    <p>接口固定使用 <code>channel=KY</code>、<code>format=json</code>，在请求头中携带 <code>Authorization: Bearer &lt;Token&gt;</code>。还没有 API Key？先跟着 <a href="https://openspace-ea.com/aoe-beginner/">AOE Beginner 教学站</a> 完成申请。</p>
  </div>

::: code-group

```bash [curl]
# 查询国际空间站（NORAD 25544）
curl -sS \
  -H "Authorization: Bearer $AOE_TOKEN" \
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544"
```

```ts [TypeScript SDK]
import { AoeClient, orbitalPeriodMinutes } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({ token: process.env.AOE_TOKEN! })
const iss = await client.getByNorad(25544)

console.log(iss?.name, iss?.inclination, orbitalPeriodMinutes(iss!) / 60)
```

```python [Python SDK]
import os
from aoe_sdk import AoeClient, orbital_period_minutes

client = AoeClient(token=os.environ["AOE_TOKEN"])
iss = client.get_by_norad(25544)

print(iss.name, iss.inclination, orbital_period_minutes(iss))
```

:::

  <div class="aoe-note">
    <strong>安全提示：</strong>API Key 只应保存在环境变量或本地临时输入中，不要写进公开仓库、截图或 Issue。文档站中的所有示例都使用 <code>AOE_TOKEN</code> 占位。
  </div>
</div>

<div class="aoe-section">
  <div class="aoe-section-head">
    <p class="aoe-eyebrow">Resource Chain</p>
    <h2>入口 → 文档 → SDK / 快照</h2>
    <p>这份文档是 AOE 社区资源链路的中枢：从社区入口发现资源，在文档里查清字段与格式，再用 SDK 或快照直接动手。</p>
  </div>

  <div class="aoe-chain">
    <a class="aoe-chain-node" href="https://github.com/Openspace-ea/awesome-aoe" target="_blank" rel="noreferrer">
      <span class="idx">01 · ENTRY</span>
      <strong>Awesome AOE</strong>
      <span>社区资源入口：官方文档、教程、数据镜像、SDK 与可视化工具。</span>
    </a>
    <span class="aoe-chain-arrow">→</span>
    <a class="aoe-chain-node" href="/aoe-docs/guide/">
      <span class="idx">02 · DOCS</span>
      <strong>AOE 文档站</strong>
      <span>你正在阅读的字段与格式参考：字段、TLE / OMM、坐标系与 API。</span>
    </a>
    <span class="aoe-chain-arrow">→</span>
    <a class="aoe-chain-node" href="https://github.com/Openspace-ea/AOE-Beginner/tree/main/aoe-sdk" target="_blank" rel="noreferrer">
      <span class="idx">03 · SDK</span>
      <strong>AOE SDK</strong>
      <span>TypeScript 与 Python 双实现，拉取、归一化、轨道换算一步到位。</span>
    </a>
    <span class="aoe-chain-arrow">→</span>
    <a class="aoe-chain-node" href="/aoe-docs/guide/snapshots">
      <span class="idx">04 · DATA</span>
      <strong>每日快照</strong>
      <span>GitHub Releases 上的 gzip JSON 快照，适合离线分析与复现。</span>
    </a>
  </div>
</div>

<div class="aoe-section">
  <div class="aoe-section-head">
    <p class="aoe-eyebrow">Reading Paths</p>
    <h2>按你的目标开始</h2>
  </div>

  <div class="aoe-grid">
    <a class="aoe-card" href="/aoe-docs/guide/">
      <span class="aoe-card-tag">我是初学者</span>
      <h3>从零认识 AOE</h3>
      <p>先读文档导览，了解 AOE 数据形态与学习路径，再配合教学站完成申请、拉取和 3D 渲染。</p>
    </a>
    <a class="aoe-card" href="/aoe-docs/fields/">
      <span class="aoe-card-tag aoe-card-tag--green">我要读字段</span>
      <h3>查字段词典</h3>
      <p>19 个字段的单位、原始字段名、含义与解读要点，支持按分组筛选与关键词搜索。</p>
    </a>
    <a class="aoe-card" href="/aoe-docs/formats/">
      <span class="aoe-card-tag aoe-card-tag--green">我要做转换</span>
      <h3>格式与坐标系速查</h3>
      <p>JSON / TLE / OMM 字段对照，ECI → ECEF → 经纬度 → Three.js 场景的换算公式与示例。</p>
    </a>
    <a class="aoe-card" href="/aoe-docs/api/">
      <span class="aoe-card-tag aoe-card-tag--amber">我要调接口</span>
      <h3>API 参考与调试工具</h3>
      <p>端点、参数、鉴权与错误处理；下载 OpenAPI 3.1 规范与 Postman 集合，复制 curl 示例。</p>
    </a>
    <a class="aoe-card" href="/aoe-docs/guide/snapshots">
      <span class="aoe-card-tag aoe-card-tag--amber">我要现成数据</span>
      <h3>快照与离线数据</h3>
      <p>了解每日快照的命名、结构、下载方式，以及如何在 Node.js 与 Python 中加载。</p>
    </a>
    <a class="aoe-card" href="/aoe-docs/resources">
      <span class="aoe-card-tag">我在找生态</span>
      <h3>社区与生态入口</h3>
      <p>教学站、SDK 源码、字段词典源文件、每日快照、Awesome AOE 与问题反馈入口。</p>
    </a>
  </div>
</div>
