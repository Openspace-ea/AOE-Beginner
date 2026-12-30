#!/usr/bin/env node
/**
 * 拉取当日 AOE 全量轨道数据，生成 gzip 压缩的每日快照。
 *
 * 环境变量：
 *   AOE_TOKEN     必填，太空地图 API Key
 *   AOE_BASE_URL  可选，默认 https://spacemapper.cn
 *   AOE_CHANNEL   可选，默认 KY
 *   AOE_OUT_DIR   可选，输出目录，默认 snapshots/
 *
 * 输出文件：<AOE_OUT_DIR>/aoe-snapshot-YYYY-MM-DD.json.gz
 * 解压后结构：{ source, exportedAt, sourceCount, count, items }
 */
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { AoeClient } from '../aoe-sdk/typescript/dist/index.js'

async function main() {
  const token = (process.env.AOE_TOKEN || '').trim()
  if (!token) {
    console.error('缺少环境变量 AOE_TOKEN，请在 GitHub 仓库 Secrets 或本地环境中配置 API Key。')
    process.exit(1)
  }

  const outDir = resolve(process.env.AOE_OUT_DIR || 'snapshots')
  const client = new AoeClient({
    token,
    baseUrl: process.env.AOE_BASE_URL || undefined,
    channel: process.env.AOE_CHANNEL || 'KY',
    timeoutMs: 180000
  })

  console.log('开始拉取 AOE 全量数据…')
  const result = await client.list(undefined, {
    onProgress: (progress) => {
      if (progress.stage === 'done' || progress.stage === 'download') {
        console.log(`[${progress.stage}] ${progress.label}${progress.detail ? ` - ${progress.detail}` : ''}`)
      }
    }
  })

  const exportedAt = result.meta.fetchedAt
  const date = exportedAt.slice(0, 10)
  // 快照不保留原始记录 raw，减小体积；结构与教学应用内置示例快照一致
  const snapshot = {
    source: result.meta.source,
    exportedAt,
    sourceCount: result.meta.sourceCount,
    count: result.meta.count,
    items: result.items.map(({ raw: _raw, ...item }) => item)
  }

  const json = JSON.stringify(snapshot)
  const gz = gzipSync(Buffer.from(json, 'utf8'), { level: 9 })
  const fileName = `aoe-snapshot-${date}.json.gz`
  mkdirSync(outDir, { recursive: true })
  const filePath = join(outDir, fileName)
  writeFileSync(filePath, gz)
  const sha256 = createHash('sha256').update(gz).digest('hex')

  console.log(`快照日期：${date}`)
  console.log(`有效目标：${snapshot.count}（原始记录 ${snapshot.sourceCount}）`)
  console.log(`输出文件：${filePath}`)
  console.log(`压缩后大小：${(gz.length / 1024 / 1024).toFixed(2)} MB`)
  console.log(`SHA-256：${sha256}`)

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `date=${date}`,
        `asset=${filePath}`,
        `file_name=${fileName}`,
        `count=${snapshot.count}`,
        `source_count=${snapshot.sourceCount}`,
        `sha256=${sha256}`,
        ''
      ].join('\n')
    )
  }
}

main().catch((error) => {
  console.error('生成每日快照失败：', error instanceof Error ? error.message : error)
  process.exit(1)
})
