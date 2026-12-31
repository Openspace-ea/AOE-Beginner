#!/usr/bin/env node
/**
 * 从 AOE SDK 的字段词典与内置示例快照生成文档站使用的数据文件。
 * 运行前需要先构建 SDK：npm run build --prefix aoe-sdk/typescript
 *
 * 输出：aoe-docs/.vitepress/data/fields.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const sdkEntry = resolve(root, 'aoe-sdk/typescript/dist/index.js')
const snapshotPath = resolve(root, 'public/data/aoeSnapshot.json')
const outPath = resolve(here, '../.vitepress/data/fields.json')

let sdk
try {
  sdk = await import(new URL(`file://${sdkEntry.replace(/\\/g, '/')}`).href)
} catch (error) {
  console.error('无法加载 AOE SDK 构建产物，请先运行：npm run build --prefix aoe-sdk/typescript')
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'))
const iss = snapshot.items.find((item) => item.norad === 25544) ?? snapshot.items[0]

const fields = sdk.FIELD_DOCS.map((doc) => ({
  ...doc,
  sample: sdk.formatFieldValue(iss, doc.key)
}))

const output = {
  generatedAt: new Date().toISOString(),
  source: 'aoe-sdk/typescript FIELD_DOCS',
  example: {
    name: iss.name,
    norad: iss.norad,
    epoch: iss.epoch
  },
  fields
}

mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')

console.log(`字段数据已同步：${fields.length} 个字段，示例目标 ${iss.name}（${iss.norad}）`)
console.log(`输出文件：${outPath}`)
