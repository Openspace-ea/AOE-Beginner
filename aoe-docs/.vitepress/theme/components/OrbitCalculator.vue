<script setup lang="ts">
import { computed, ref } from 'vue'

const EARTH_RADIUS_KM = 6371
const EARTH_MU = 398600.4418

const meanMotion = ref(15.499657)
const eccentricity = ref(0.0006736)

const presets = [
  { label: 'ISS 国际空间站', meanMotion: 15.499657, eccentricity: 0.0006736 },
  { label: '约 550 km 低轨', meanMotion: 15.06, eccentricity: 0.0001 },
  { label: '地球静止轨道', meanMotion: 1.0027, eccentricity: 0.0002 },
  { label: '大椭圆轨道', meanMotion: 2.006, eccentricity: 0.74 }
]

function applyPreset(p: (typeof presets)[number]) {
  meanMotion.value = p.meanMotion
  eccentricity.value = p.eccentricity
}

const result = computed(() => {
  const n = Number(meanMotion.value)
  const eRaw = Number(eccentricity.value)
  const e = Number.isFinite(eRaw) ? Math.min(Math.max(eRaw, 0), 0.999) : 0
  if (!Number.isFinite(n) || n <= 0) return null
  const period = 1440 / n
  const nRad = (n * Math.PI * 2) / 86400
  const a = Math.cbrt(EARTH_MU / (nRad * nRad))
  const altitude = a - EARTH_RADIUS_KM
  const perigee = a * (1 - e) - EARTH_RADIUS_KM
  const apogee = a * (1 + e) - EARTH_RADIUS_KM
  let regime = '—'
  if (altitude < 2000) regime = 'LEO 低地球轨道'
  else if (altitude < 35000) regime = 'MEO 中地球轨道'
  else if (altitude < 37000) regime = 'GEO 地球静止轨道附近'
  else regime = '高轨 / 大椭圆'
  return { period, a, altitude, perigee, apogee, regime, e }
})

function fmt(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '—'
  return value.toFixed(digits)
}
</script>

<template>
  <section class="oc">
    <div class="oc-head">
      <p class="oc-eyebrow">Orbit Calculator</p>
      <h3>轨道参数快算器</h3>
      <p>
        输入平运动与偏心率，按 SDK 相同的开普勒公式即时换算周期、半长轴与近远地点高度。
        κ 常量：地球半径 6371 km，地球引力常数 μ = 398600.4418 km³/s²。
      </p>
    </div>

    <div class="oc-presets">
      <button v-for="p in presets" :key="p.label" type="button" class="oc-preset" @click="applyPreset(p)">
        {{ p.label }}
      </button>
    </div>

    <div class="oc-inputs">
      <label class="oc-field">
        <span>平运动 meanMotion（圈/天）</span>
        <input v-model.number="meanMotion" type="number" step="0.000001" min="0.01" max="20" />
      </label>
      <label class="oc-field">
        <span>偏心率 eccentricity（0 ~ 1）</span>
        <input v-model.number="eccentricity" type="number" step="0.000001" min="0" max="0.999" />
      </label>
    </div>

    <div v-if="result" class="oc-results">
      <div class="oc-result">
        <span>轨道周期</span>
        <strong>{{ fmt(result.period, 1) }} <em>分钟</em></strong>
      </div>
      <div class="oc-result">
        <span>半长轴 a</span>
        <strong>{{ fmt(result.a) }} <em>km</em></strong>
      </div>
      <div class="oc-result">
        <span>平均轨道高度</span>
        <strong>{{ fmt(result.altitude) }} <em>km</em></strong>
      </div>
      <div class="oc-result">
        <span>近地点高度</span>
        <strong>{{ fmt(result.perigee) }} <em>km</em></strong>
      </div>
      <div class="oc-result">
        <span>远地点高度</span>
        <strong>{{ fmt(result.apogee) }} <em>km</em></strong>
      </div>
      <div class="oc-result">
        <span>轨道类型速判</span>
        <strong class="oc-regime">{{ result.regime }}</strong>
      </div>
    </div>
    <p v-else class="oc-invalid">请输入大于 0 的平运动数值。</p>

    <p v-if="result && result.perigee < 200" class="oc-warn">
      近地点低于约 200 km：大气阻力明显，目标可能很快再入大气层。
    </p>
    <p v-if="result && Number(eccentricity) > 1" class="oc-warn">
      偏心率超过 1 不再是绕地闭合轨道，计算已按上限 0.999 截断。
    </p>
  </section>
</template>

<style scoped>
.oc {
  margin: 22px 0;
  padding: 20px 20px 18px;
  border: 1px solid var(--aoe-border);
  border-radius: 14px;
  background: linear-gradient(180deg, #0c1424, #090f1b);
  font-size: 13.5px;
}

.oc-eyebrow {
  margin: 0 0 4px;
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.oc-head h3 {
  margin: 0;
  font-size: 17px;
  color: var(--vp-c-text-1);
}

.oc-head p {
  margin: 6px 0 0;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
  line-height: 1.75;
}

.oc-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 14px;
}

.oc-preset {
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid var(--aoe-border);
  background: var(--aoe-panel);
  color: var(--vp-c-text-2);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.oc-preset:hover {
  border-color: rgba(77, 163, 255, 0.55);
  color: #d9ecff;
}

.oc-inputs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}

@media (max-width: 640px) {
  .oc-inputs {
    grid-template-columns: 1fr;
  }
}

.oc-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--vp-c-text-2);
  font-size: 12px;
}

.oc-field input {
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid var(--aoe-border);
  background: #080e19;
  color: var(--vp-c-text-1);
  font-family: var(--aoe-mono);
  font-size: 13px;
  outline: none;
}

.oc-field input:focus {
  border-color: rgba(77, 163, 255, 0.65);
}

.oc-results {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 16px;
}

@media (max-width: 720px) {
  .oc-results {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.oc-result {
  padding: 12px 14px;
  border-radius: 11px;
  border: 1px solid var(--aoe-border);
  background: #080e19;
}

.oc-result span {
  display: block;
  color: var(--vp-c-text-3);
  font-size: 11.5px;
}

.oc-result strong {
  display: block;
  margin-top: 4px;
  color: #d9ecff;
  font-family: var(--aoe-mono);
  font-size: 17px;
  font-weight: 600;
}

.oc-result strong em {
  font-style: normal;
  font-size: 11px;
  color: var(--vp-c-text-3);
  font-weight: 400;
  margin-left: 3px;
}

.oc-result .oc-regime {
  font-family: inherit;
  font-size: 14px;
  color: #7fe0b1;
}

.oc-invalid,
.oc-warn {
  margin: 12px 0 0;
  font-size: 12.5px;
  line-height: 1.7;
}

.oc-invalid {
  color: var(--aoe-danger);
}

.oc-warn {
  padding: 8px 12px;
  border-radius: 9px;
  border: 1px solid rgba(255, 180, 84, 0.28);
  background: rgba(255, 180, 84, 0.07);
  color: #ffd9a8;
}
</style>
