<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import yaml from 'js-yaml'
import yamlText from '../../../public/openapi/aoe-openapi.yaml?raw'

interface SchemaLike {
  type?: string
  $ref?: string
  description?: string
  example?: unknown
  enum?: unknown[]
  items?: SchemaLike
  properties?: Record<string, SchemaLike>
  required?: string[]
  oneOf?: SchemaLike[]
  anyOf?: SchemaLike[]
  additionalProperties?: boolean | SchemaLike
}

interface OperationLike {
  summary?: string
  description?: string
  tags?: string[]
  operationId?: string
  parameters?: Array<{
    name: string
    in: string
    required?: boolean
    description?: string
    schema?: SchemaLike
    example?: unknown
  }>
  responses?: Record<string, { description?: string; content?: Record<string, { schema?: SchemaLike; example?: unknown }> }>
  security?: Array<Record<string, string[]>>
}

interface SpecLike {
  openapi: string
  info: { title: string; version: string; summary?: string; description?: string }
  servers?: Array<{ url: string; description?: string }>
  tags?: Array<{ name: string; description?: string }>
  paths: Record<string, Record<string, OperationLike>>
  components?: {
    schemas?: Record<string, SchemaLike>
    securitySchemes?: Record<string, { type?: string; scheme?: string; bearerFormat?: string; description?: string }>
  }
}

const spec = yaml.load(yamlText as string) as SpecLike

const httpMethods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']

const operations = computed(() => {
  const list: Array<{ path: string; method: string; op: OperationLike }> = []
  for (const [path, methods] of Object.entries(spec.paths ?? {})) {
    for (const method of httpMethods) {
      const op = (methods as Record<string, OperationLike | undefined>)[method]
      if (op) list.push({ path, method: method.toUpperCase(), op })
    }
  }
  return list
})

const schemas = computed(() => Object.entries(spec.components?.schemas ?? {}))
const securitySchemes = computed(() => Object.entries(spec.components?.securitySchemes ?? {}))

function resolveSchema(schema?: SchemaLike): SchemaLike | undefined {
  if (!schema) return undefined
  if (schema.$ref) {
    const name = schema.$ref.split('/').pop()
    if (name && spec.components?.schemas?.[name]) return spec.components.schemas[name]
  }
  return schema
}

function schemaBrief(schema?: SchemaLike): string {
  if (!schema) return '—'
  if (schema.$ref) return schema.$ref.split('/').pop() ?? schema.$ref
  if (schema.type === 'array') return `array<${schemaBrief(schema.items)}>`
  if (schema.oneOf) return schema.oneOf.map((s) => schemaBrief(s)).join(' | ')
  if (schema.anyOf) return schema.anyOf.map((s) => schemaBrief(s)).join(' | ')
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(' | ')
  if (schema.type === 'object' && schema.additionalProperties) {
    return typeof schema.additionalProperties === 'object'
      ? `Record<string, ${schemaBrief(schema.additionalProperties)}>`
      : 'object'
  }
  return schema.type ?? 'object'
}

function schemaProps(schema?: SchemaLike): Array<{ name: string; schema: SchemaLike; required: boolean }> {
  const resolved = resolveSchema(schema)
  if (!resolved?.properties) return []
  const required = new Set(resolved.required ?? [])
  return Object.entries(resolved.properties).map(([name, prop]) => ({
    name,
    schema: prop,
    required: required.has(name)
  }))
}

function formatExample(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}
</script>

<template>
  <section class="oav">
    <div class="oav-top">
      <div>
        <p class="oav-eyebrow">OpenAPI {{ spec.openapi }}</p>
        <h2 class="oav-title">{{ spec.info.title }} <span>v{{ spec.info.version }}</span></h2>
        <p class="oav-desc">{{ spec.info.summary || spec.info.description }}</p>
      </div>
      <a class="oav-download" :href="withBase('/openapi/aoe-openapi.yaml')" download>下载 YAML 规范</a>
    </div>

    <div v-if="spec.servers?.length" class="oav-servers">
      <span>服务器</span>
      <code v-for="server in spec.servers" :key="server.url">{{ server.url }}</code>
    </div>

    <div v-if="securitySchemes.length" class="oav-servers">
      <span>鉴权</span>
      <code v-for="[name, scheme] in securitySchemes" :key="name">
        {{ name }} · {{ scheme.type }} / {{ scheme.scheme }}（{{ scheme.bearerFormat || 'Bearer' }}）
      </code>
    </div>

    <div v-for="item in operations" :key="item.method + item.path" class="oav-op">
      <div class="oav-op-head">
        <span class="oav-method" :class="'oav-method--' + item.method.toLowerCase()">{{ item.method }}</span>
        <code class="oav-path">{{ item.path }}</code>
        <span v-if="item.op.operationId" class="oav-opid">{{ item.op.operationId }}</span>
      </div>
      <p class="oav-summary">{{ item.op.summary }}</p>
      <p v-if="item.op.description" class="oav-opdesc">{{ item.op.description }}</p>

      <template v-if="item.op.parameters?.length">
        <h4>请求参数</h4>
        <div class="oav-table-wrap">
          <table class="oav-table">
            <thead>
              <tr>
                <th>参数</th>
                <th>位置</th>
                <th>必填</th>
                <th>类型</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="param in item.op.parameters" :key="param.in + param.name">
                <td><code>{{ param.name }}</code></td>
                <td>{{ param.in }}</td>
                <td>{{ param.required ? '是' : '否' }}</td>
                <td><code>{{ schemaBrief(param.schema) }}</code></td>
                <td>
                  {{ param.description }}
                  <template v-if="param.example !== undefined">
                    <br /><span class="oav-example">示例：<code>{{ param.example }}</code></span>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <template v-if="item.op.responses">
        <h4>响应</h4>
        <div v-for="(resp, status) in item.op.responses" :key="status" class="oav-resp">
          <div class="oav-resp-head">
            <code class="oav-status" :class="{ ok: String(status).startsWith('2') }">{{ status }}</code>
            <span>{{ resp.description }}</span>
          </div>
          <template v-for="(media, mediaType) in resp.content" :key="mediaType">
            <div v-if="media.schema" class="oav-resp-body">
              <div class="oav-resp-type">
                <span>{{ mediaType }}</span>
                <code>{{ schemaBrief(media.schema) }}</code>
              </div>
              <template v-if="schemaProps(media.schema).length">
                <table class="oav-table oav-table--nested">
                  <thead>
                    <tr>
                      <th>字段</th>
                      <th>类型</th>
                      <th>说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="prop in schemaProps(media.schema)" :key="prop.name">
                      <td>
                        <code>{{ prop.name }}</code>
                        <span v-if="prop.required" class="oav-req">必填</span>
                      </td>
                      <td><code>{{ schemaBrief(prop.schema) }}</code></td>
                      <td>{{ prop.schema.description || '—' }}</td>
                    </tr>
                  </tbody>
                </table>
              </template>
              <details v-if="media.example !== undefined" class="oav-example-box">
                <summary>查看示例响应</summary>
                <pre><code>{{ formatExample(media.example) }}</code></pre>
              </details>
            </div>
          </template>
        </div>
      </template>
    </div>

    <div v-if="schemas.length" class="oav-schemas">
      <h3>数据模型（components.schemas）</h3>
      <div v-for="[name, schema] in schemas" :key="name" class="oav-schema">
        <div class="oav-schema-head">
          <code>{{ name }}</code>
          <span>{{ schema.description }}</span>
        </div>
        <div v-if="schemaProps(schema).length" class="oav-table-wrap">
          <table class="oav-table oav-table--nested">
            <thead>
              <tr>
                <th>字段</th>
                <th>类型</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="prop in schemaProps(schema)" :key="prop.name">
                <td>
                  <code>{{ prop.name }}</code>
                  <span v-if="prop.required" class="oav-req">必填</span>
                </td>
                <td><code>{{ schemaBrief(prop.schema) }}</code></td>
                <td>
                  {{ prop.schema.description || '—' }}
                  <span v-if="prop.schema.example !== undefined" class="oav-example">
                    示例：<code>{{ prop.schema.example }}</code>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.oav {
  margin: 20px 0;
  font-size: 13.5px;
}

.oav-top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border: 1px solid var(--aoe-border);
  border-radius: 14px;
  background: linear-gradient(180deg, #0c1424, #090f1b);
}

.oav-eyebrow {
  margin: 0 0 4px;
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.oav-title {
  margin: 0;
  font-size: 20px;
  color: var(--vp-c-text-1);
}

.oav-title span {
  font-family: var(--aoe-mono);
  font-size: 12px;
  color: var(--vp-c-text-3);
  font-weight: 400;
  margin-left: 4px;
}

.oav-desc {
  margin: 6px 0 0;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.75;
}

.oav-download {
  display: inline-flex;
  align-items: center;
  padding: 8px 14px;
  border-radius: 9px;
  border: 1px solid rgba(77, 163, 255, 0.45);
  background: rgba(77, 163, 255, 0.1);
  color: #d9ecff !important;
  font-size: 12.5px;
  text-decoration: none !important;
  white-space: nowrap;
}

.oav-download:hover {
  border-color: rgba(77, 163, 255, 0.8);
  background: rgba(77, 163, 255, 0.18);
}

.oav-servers {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.oav-servers code {
  padding: 3px 8px;
  border-radius: 7px;
  border: 1px solid var(--aoe-border);
  background: #080e19;
  color: #b7c9e2;
  font-family: var(--aoe-mono);
}

.oav-op {
  margin-top: 16px;
  padding: 18px 20px;
  border: 1px solid var(--aoe-border);
  border-radius: 14px;
  background: var(--aoe-panel);
}

.oav-op-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
}

.oav-method {
  padding: 3px 9px;
  border-radius: 7px;
  font-family: var(--aoe-mono);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.oav-method--get {
  color: #7fe0b1;
  background: rgba(95, 211, 154, 0.14);
  border: 1px solid rgba(95, 211, 154, 0.35);
}

.oav-path {
  font-family: var(--aoe-mono);
  font-size: 13px;
  color: #d9ecff;
}

.oav-opid {
  margin-left: auto;
  font-family: var(--aoe-mono);
  font-size: 11.5px;
  color: var(--vp-c-text-3);
}

.oav-summary {
  margin: 10px 0 0;
  color: var(--vp-c-text-1);
  font-weight: 600;
  font-size: 14px;
}

.oav-opdesc {
  margin: 4px 0 0;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.75;
}

.oav h4 {
  margin: 18px 0 8px;
  color: #dce9fa;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.03em;
}

.oav-table-wrap {
  overflow-x: auto;
}

.oav-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  border: 1px solid var(--aoe-border);
  border-radius: 10px;
  overflow: hidden;
  font-size: 12.5px;
  display: table;
}

.oav-table th {
  background: #0d1526;
  color: #dce9fa;
  text-align: left;
  padding: 8px 11px;
  border-bottom: 1px solid var(--aoe-border);
  white-space: nowrap;
}

.oav-table td {
  padding: 8px 11px;
  border-bottom: 1px solid rgba(28, 43, 67, 0.65);
  background: #080e19;
  color: #c4d3e7;
  vertical-align: top;
  line-height: 1.7;
}

.oav-table tr:last-child td {
  border-bottom: 0;
}

.oav-table code {
  font-family: var(--aoe-mono);
  font-size: 11.5px;
  color: #8cc4ff;
  background: rgba(77, 163, 255, 0.09);
  padding: 1px 5px;
  border-radius: 5px;
}

.oav-req {
  display: inline-block;
  margin-left: 5px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  color: #ffc578;
  background: rgba(255, 180, 84, 0.12);
}

.oav-resp {
  border: 1px solid var(--aoe-border);
  border-radius: 10px;
  padding: 10px 12px;
  margin-top: 8px;
  background: #080e19;
}

.oav-resp-head {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
}

.oav-status {
  font-family: var(--aoe-mono);
  padding: 1px 7px;
  border-radius: 6px;
  background: rgba(255, 107, 107, 0.12);
  color: #ffb3b3;
  font-size: 11.5px;
}

.oav-status.ok {
  background: rgba(95, 211, 154, 0.12);
  color: #7fe0b1;
}

.oav-resp-type {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin: 10px 0 8px;
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.oav-resp-type code {
  font-family: var(--aoe-mono);
  color: #b7c9e2;
}

.oav-example-box {
  margin-top: 9px;
}

.oav-example-box summary {
  cursor: pointer;
  color: var(--vp-c-brand-1);
  font-size: 12.5px;
}

.oav-example-box pre {
  margin: 8px 0 0;
  padding: 12px;
  border-radius: 9px;
  border: 1px solid var(--aoe-border);
  background: #060a12;
  overflow-x: auto;
}

.oav-example-box pre code {
  font-family: var(--aoe-mono);
  font-size: 11.5px;
  line-height: 1.65;
  color: #c4d3e7;
  background: transparent;
  padding: 0;
}

.oav-example {
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.oav-schemas {
  margin-top: 26px;
}

.oav-schemas h3 {
  margin: 0 0 10px;
  font-size: 17px;
  color: var(--vp-c-text-1);
}

.oav-schema {
  margin-top: 10px;
  padding: 14px 16px;
  border: 1px solid var(--aoe-border);
  border-radius: 12px;
  background: var(--aoe-panel);
}

.oav-schema-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}

.oav-schema-head code {
  font-family: var(--aoe-mono);
  font-size: 13px;
  color: #d9ecff;
  font-weight: 600;
}

.oav-schema-head span {
  color: var(--vp-c-text-2);
  font-size: 12.5px;
}
</style>
