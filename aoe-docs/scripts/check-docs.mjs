#!/usr/bin/env node
/**
 * 文档站内容自检：字段数据、OpenAPI 规范、Postman 集合与必需页面。
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const errors = []

function check(condition, message) {
  if (!condition) errors.push(message)
}

const fieldsPath = resolve(root, '.vitepress/data/fields.json')
check(existsSync(fieldsPath), '缺少 .vitepress/data/fields.json，请先运行 npm run sync')
if (existsSync(fieldsPath)) {
  const data = JSON.parse(readFileSync(fieldsPath, 'utf8'))
  check(Array.isArray(data.fields) && data.fields.length === 19, `字段数量应为 19，实际为 ${data.fields?.length}`)
  for (const field of data.fields ?? []) {
    check(Boolean(field.key && field.label && field.summary && field.sample), `字段 ${field.key ?? '?'} 信息不完整`)
    check(Array.isArray(field.rawKeys) && field.rawKeys.length > 0, `字段 ${field.key} 缺少 rawKeys`)
  }
}

const specPath = resolve(root, 'public/openapi/aoe-openapi.yaml')
check(existsSync(specPath), '缺少 public/openapi/aoe-openapi.yaml')
if (existsSync(specPath)) {
  try {
    const spec = yaml.load(readFileSync(specPath, 'utf8'))
    check(String(spec?.openapi ?? '').startsWith('3.1.'), 'OpenAPI 版本应为 3.1.x')
    check(Boolean(spec?.paths?.['/cgi/orbital/aoe/list']?.get), 'OpenAPI 缺少 GET /cgi/orbital/aoe/list')
    check(Boolean(spec?.components?.securitySchemes?.bearerAuth), 'OpenAPI 缺少 bearerAuth 安全方案')
    for (const name of ['AoeRawRecord', 'AoeListEnvelope', 'AoeErrorResponse', 'CatalogItem']) {
      check(Boolean(spec?.components?.schemas?.[name]), `OpenAPI 缺少数据模型 ${name}`)
    }
  } catch (error) {
    errors.push(`OpenAPI YAML 解析失败：${error instanceof Error ? error.message : error}`)
  }
}

const collectionPath = resolve(root, 'public/postman/aoe.postman_collection.json')
const envPath = resolve(root, 'public/postman/aoe.postman_environment.json')
check(existsSync(collectionPath), '缺少 Postman 集合')
check(existsSync(envPath), '缺少 Postman 环境变量')
if (existsSync(collectionPath)) {
  const collection = JSON.parse(readFileSync(collectionPath, 'utf8'))
  check(collection?.info?.schema?.includes('v2.1.0'), 'Postman 集合 schema 应为 v2.1.0')
  check(Array.isArray(collection?.item) && collection.item.length === 3, 'Postman 集合应包含 3 个请求')
  check(collection?.auth?.type === 'bearer', 'Postman 集合应使用 Bearer 鉴权')
  check(collection?.variable?.some((v) => v.key === 'token' && v.value === ''), 'Postman 集合的 token 变量默认值应为空')
}
if (existsSync(envPath)) {
  const env = JSON.parse(readFileSync(envPath, 'utf8'))
  const token = env?.values?.find((v) => v.key === 'token')
  check(Boolean(token), 'Postman 环境缺少 token 变量')
  check(token?.value === '' && token?.type === 'secret', 'Postman 环境的 token 应为空且类型为 secret')
}

const requiredPages = [
  'index.md',
  'guide/index.md',
  'guide/snapshots.md',
  'fields/index.md',
  'formats/index.md',
  'formats/coordinates.md',
  'api/index.md',
  'api/openapi.md',
  'api/postman.md',
  'api/sdk.md',
  'resources.md'
]
for (const page of requiredPages) {
  check(existsSync(resolve(root, page)), `缺少页面 ${page}`)
}

if (errors.length) {
  console.error('文档站自检失败：')
  for (const error of errors) console.error(`- ${error}`)
  process.exit(1)
}

console.log('文档站自检通过：19 个字段、OpenAPI 3.1 规范、3 个 Postman 请求与全部页面均已就绪')
