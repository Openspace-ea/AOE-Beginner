# Postman 与 curl

本页提供三种快速调通接口的方式：导入 **Postman 集合**、复制 **curl** 命令，或直接用 **SDK** 拉取。开始前请先准备好太空地图 API Key（[申请流程](https://openspace-ea.com/aoe-beginner/)）。

## 下载调试文件

- [下载 Postman 集合（Collection v2.1）](/postman/aoe.postman_collection.json)
- [下载 Postman 环境变量（Environment）](/postman/aoe.postman_environment.json)

### 导入 Postman

1. 打开 Postman，点击 **Import**，选择上面两个 JSON 文件。
2. 在右上角环境选择器中选择 **AOE 文档站环境**。
3. 打开环境变量，把 `token` 的值改成你的 API Key。该变量类型为 `secret`，只保存在本地 Postman 中；**不要**导出包含真实 Token 的环境分享给别人。
4. 依次运行集合中的请求。

集合包含三个请求：

| 请求 | 地址 | 用途 |
| --- | --- | --- |
| 测试连接：查询国际空间站（25544） | `{{baseUrl}}/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544` | 用最小请求确认 Token 可用 |
| 拉取全量 AOE 列表 | `{{baseUrl}}/cgi/orbital/aoe/list?channel=KY&format=json` | 获取当前通道全量数据 |
| 按 NORAD 编号查询单个目标 | `{{baseUrl}}/cgi/orbital/aoe/list?channel=KY&format=json&catId={{norad}}` | 修改集合变量 `norad` 查询指定目标 |

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `baseUrl` | `https://spacemapper.cn` | 接口基础地址 |
| `channel` | `KY` | 数据通道 |
| `token` | 空 | 你的 API Key，建议设为 Secret |
| `norad` | `25544` | 查询单个目标时使用的 NORAD 编号 |

## curl 示例

::: code-group

```bash [bash / zsh]
# 1. 用环境变量保存 Token，避免写进命令历史
export AOE_TOKEN="你的太空地图 API Key"

# 2. 测试连接（国际空间站 25544）
curl -sS \
  -H "Authorization: Bearer $AOE_TOKEN" \
  -H "Accept: application/json" \
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544"

# 3. 拉取全量数据并保存到文件
curl -sS \
  -H "Authorization: Bearer $AOE_TOKEN" \
  -H "Accept: application/json" \
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json" \
  -o aoe-raw.json

# 4. 查看文件大小（全量响应体积较大）
ls -lh aoe-raw.json
```

```powershell [PowerShell]
# 用当前会话环境变量保存 Token（不要写进脚本文件）
$env:AOE_TOKEN = "你的太空地图 API Key"

# 测试连接（国际空间站 25544）
curl.exe -sS `
  -H "Authorization: Bearer $env:AOE_TOKEN" `
  -H "Accept: application/json" `
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544"

# 拉取全量数据并保存到文件
curl.exe -sS `
  -H "Authorization: Bearer $env:AOE_TOKEN" `
  -H "Accept: application/json" `
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json" `
  -o aoe-raw.json

Get-Item aoe-raw.json | Select-Object Name, Length
```

:::

::: warning 注意 PowerShell 的 curl
Windows PowerShell 5 中 `curl` 是 `Invoke-WebRequest` 的别名，不支持 `-H`、`-o` 等参数，请像上面一样写 `curl.exe`。
:::

## 用 SDK 拉取并保存

如果要把全量数据保存为归一化快照，用 SDK 比手工解析 JSON 更省事：

::: code-group

```ts [TypeScript / Node.js]
import { writeFileSync } from 'node:fs'
import { AoeClient } from '@openspace-ea/aoe-sdk'

const client = new AoeClient({ token: process.env.AOE_TOKEN! })

// 先探测 Token 是否可用
const test = await client.testConnection()
if (!test.ok) throw new Error(test.message)

const snapshot = await client.snapshot(undefined, {
  onProgress: (p) => console.log(`[${p.stage}] ${p.label}${p.detail ? ' - ' + p.detail : ''}`)
})

writeFileSync('aoe-snapshot.json', JSON.stringify(snapshot, null, 2))
console.log('目标数：', snapshot.summary.total, snapshot.summary.counts)
```

```python [Python]
import json
import os
from aoe_sdk import AoeClient

client = AoeClient(token=os.environ["AOE_TOKEN"])

test = client.test_connection()
if not test.ok:
    raise SystemExit(test.message)

result = client.list(
    on_progress=lambda p: print(f"[{p.stage}] {p.label} {p.detail or ''}")
)

with open("aoe-snapshot.json", "w", encoding="utf-8") as f:
    json.dump(
        {
            "count": result.meta.count,
            "sourceCount": result.meta.source_count,
            "items": [item.to_dict() for item in result.items],
        },
        f,
        ensure_ascii=False,
    )

print("目标数：", len(result.items))
```

:::

## 下载每日快照

不想请求接口时，可以直接下载每日归档的快照（gzip JSON），再解析其中已归一化的 `items`：

```bash
# 把日期替换为任意已发布的快照日期，例如 snapshot-2026-12-31
SNAPSHOT_DATE="2026-12-31"
curl -sSL -o "aoe-snapshot-${SNAPSHOT_DATE}.json.gz" \
  "https://github.com/Openspace-ea/AOE-Beginner/releases/download/snapshot-${SNAPSHOT_DATE}/aoe-snapshot-${SNAPSHOT_DATE}.json.gz"

# 解压（macOS / Linux 自带 gzip）
gzip -dk "aoe-snapshot-${SNAPSHOT_DATE}.json.gz"
```

可用日期与最新快照见 [Releases](https://github.com/Openspace-ea/AOE-Beginner/releases)；快照结构与加载方式见 [每日快照与示例数据](/guide/snapshots)。

## 常见报错排查

| 现象 | 可能原因 | 处理方式 |
| --- | --- | --- |
| HTTP 401 / 403 | Token 错误、过期、未开通 AOE 接口权限，或申请尚未通过审核 | 核对 Token 是否完整；确认账号已开通权限；先用 `catId=25544` 探测 |
| 返回 `{"code": 1, "msg": "…"}` 之类的业务提示 | Token 无效、未登录授权，或该通道暂无数据 | 根据 `msg` 检查鉴权与参数；SDK 会把 `msg` 写入错误信息 |
| 返回内容不是 JSON | 地址写错、网关拦截或权限不足 | 检查路径是否为 `/cgi/orbital/aoe/list`，并确认请求头带 `Authorization` |
| 返回空列表 | `catId` 对应的目标不存在，或参数有误 | 去掉 `catId` 拉全量后再本地筛选；确认 `channel=KY`、`format=json` |
| 请求超时 | 全量响应较大或网络不稳定 | 先用单个 `catId` 验证；SDK 可调大 `timeoutMs` / `timeout` 或重试 |
| PowerShell 报参数错误 | 使用了 `curl` 别名而非 `curl.exe` | 改用 `curl.exe` 或 `Invoke-RestMethod` |

## 安全提醒

- Postman 环境文件里的 `token` 默认是空的；填写后请勿导出或提交到 Git。
- curl 示例使用当前终端的环境变量，不要直接把 Token 粘贴进会进入 shell 历史或公开日志的命令行。
- 只能在自己的设备上保存 Token；如果在 Issue 或截图中意外泄露，请立即到太空地图个人中心重置。
