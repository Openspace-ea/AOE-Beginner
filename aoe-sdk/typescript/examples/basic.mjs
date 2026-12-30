// 运行前先 npm run build，并设置环境变量 AOE_TOKEN
// 示例：node examples/basic.mjs
import { AoeClient, approximateAltitudeKm, orbitalPeriodMinutes, TYPE_LABEL } from '../dist/index.js'

const token = process.env.AOE_TOKEN
if (!token) {
  console.error('请先设置环境变量 AOE_TOKEN')
  process.exit(1)
}

const client = new AoeClient({ token })

const test = await client.testConnection()
console.log('连接测试:', test.message)
if (!test.ok) process.exit(1)

const result = await client.list(undefined, {
  onProgress: (progress) => {
    if (progress.detail) console.log(`[${progress.stage}] ${progress.label} - ${progress.detail}`)
  }
})

console.log(`\n共 ${result.meta.count} 个目标，跳过 ${result.meta.skipped} 条`)
for (const item of result.items.slice(0, 10)) {
  const altitude = approximateAltitudeKm(item)
  const period = orbitalPeriodMinutes(item)
  console.log(
    `${String(item.norad).padEnd(6)} ${TYPE_LABEL[item.type].padEnd(5)} ${item.name.slice(0, 24).padEnd(26)} ` +
      `高度 ${altitude.toFixed(0).padStart(6)} km  周期 ${period.toFixed(1)} min`
  )
}
