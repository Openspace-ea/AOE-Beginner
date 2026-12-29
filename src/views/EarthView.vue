<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { gstime, json2satrec, propagate } from 'satellite.js'
import LoadingPanel from '@/components/LoadingPanel.vue'
import { formatUtc } from '@/data/aoe'
import type { CatalogItem } from '@/data/catalog'
import { TYPE_LABEL, approximateAltitudeKm, orbitalPeriodMinutes, toOmm } from '@/data/catalog'
import { ThreeEarthScene, type SatelliteRenderProgress } from '@/engine/ThreeEarthScene'
import type { PullProgress } from '@/services/aoeApi'
import {
  aoeState,
  importDatasetFile,
  loadDemoDataset,
  setActiveDataset,
  setStep,
  type Dataset
} from '@/stores/aoeStore'

const route = useRoute()
const router = useRouter()

interface LoadingStep {
  label: string
  detail?: string
  status: 'pending' | 'active' | 'done' | 'error'
}

interface StageDef {
  stage: string
  label: string
}

/* ---------------- 教学步骤 ---------------- */

interface LessonStep {
  id: string
  title: string
  effect: string
  desc: string
  code: string
}

const lessonSteps: LessonStep[] = [
  {
    id: 'scene',
    title: '搭建场景、相机与渲染器',
    effect: '画面出现深空背景与星空',
    desc: '场景是舞台，所有物体都放进去；相机是眼睛，决定从哪里看；渲染器负责把画面画到 canvas 上，并每帧调用一次 render。约定 1 个场景单位 = 1 个地球半径（6371 km）。',
    code: `import * as THREE from 'three'

const scene = new THREE.Scene()                       // 舞台：所有物体都放进来
const camera = new THREE.PerspectiveCamera(42, w / h, 0.01, 2000)
camera.position.set(0, 1.35, 3.5)                     // 1 单位 = 1 个地球半径（6371 km）

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(w, h)
container.appendChild(renderer.domElement)

renderer.setAnimationLoop(() => renderer.render(scene, camera))`
  },
  {
    id: 'sphere',
    title: '放一个球体，贴上地表贴图',
    effect: '画面出现地球球体与地表',
    desc: '地球就是半径为 1 的球体几何体，再贴上一张等距圆柱投影的全球地表图。Three.js 球体默认的经纬方向刚好和地固坐标系对齐：本初子午线在 +X，北极在 +Y。',
    code: `const geometry = new THREE.SphereGeometry(1, 96, 64)  // 半径 1 = 地球半径
const material = new THREE.MeshBasicMaterial({
  map: new THREE.TextureLoader().load(earthDayMapUrl) // 全球地表贴图
})
const earth = new THREE.Mesh(geometry, material)
scene.add(earth)`
  },
  {
    id: 'shader',
    title: '叠加昼夜、云层与大气辉光',
    effect: '画面出现昼夜灯光、云层与蓝色大气边缘',
    desc: '把材质换成自定义着色器：日面贴图给白天，夜面贴图给城市灯光，云层贴图单独混合并缓慢移动，法线贴图让山脉有起伏，最后用背面加色球体模拟大气辉光。太阳方向按当前 UTC 时间计算，昼夜分界线会随时间变化。',
    code: `const material = new THREE.ShaderMaterial({
  uniforms: { dayMap, nightMap, cloudsMap, normalMap, specularMap, sunDir, time },
  vertexShader: EARTH_VERTEX,
  fragmentShader: EARTH_FRAGMENT   // 白天 / 夜晚灯光 / 云层 / 海面高光 / 大气边缘
})
earth.material = material

const halo = new THREE.Mesh(
  new THREE.SphereGeometry(1.045, 64, 48),
  new THREE.ShaderMaterial({ side: THREE.BackSide, blending: THREE.AdditiveBlending })
)
scene.add(halo)`
  }
]

const pipelineCode = `// AOE 字段 → SGP4 记录（用每条目标自己的历元、倾角、偏心率、平运动等）
const satrec = satellite.json2satrec(toOmm(item))

// 传播到当前时刻，得到 ECI 位置（km）与速度
const { position, velocity } = satellite.propagate(satrec, date)

// ECI → 地固系 ECEF：按格林尼治恒星时旋转
const gmst = satellite.gstime(date)
const x = position.x * Math.cos(gmst) + position.y * Math.sin(gmst)
const y = -position.x * Math.sin(gmst) + position.y * Math.cos(gmst)
const z = position.z

// 地固系 → Three 场景（Y 轴朝上，1 单位 = 6371 km）
satelliteMesh.position.set(x / 6371, z / 6371, -y / 6371)

// 闭合轨道：用此刻的 ECI 位置/速度反推六根数，采样 0..2π（首尾同一点）
const { a, e, i, raan, argPerigee } = stateToKepler(rEci, vEci)
const orbitPoints = sampleEllipse(a, e, i, raan, argPerigee, 128) // 闭环
orbitGroup.rotation.y = -satellite.gstime(date) // 每帧按恒星时整体旋转，不重采样、不抖动`

/* ---------------- 状态 ---------------- */

const container = ref<HTMLElement | null>(null)
const stage = ref<1 | 2 | 3>(1)
const substepsDone = ref(0)
const sceneReady = ref(false)
const sceneError = ref('')
const viewportCaption = ref('')

let scene: ThreeEarthScene | undefined
let dataTimer: number | undefined
let renderTimer: number | undefined
let clockTimer: number | undefined

/* ---- 第二步：选择 AOE 数据 ---- */

const DATA_STAGES: StageDef[] = [
  { stage: 'request', label: '请求内置示例快照' },
  { stage: 'download', label: '读取快照文件' },
  { stage: 'parse', label: '解析 JSON' },
  { stage: 'normalize', label: '校验并整理轨道数据' },
  { stage: 'done', label: '完成' }
]

function emptySteps(stages: StageDef[]): LoadingStep[] {
  return stages.map((item) => ({ label: item.label, status: 'pending' }))
}

function markFirstUnfinishedError(steps: LoadingStep[]): LoadingStep[] {
  let marked = false
  return steps.map((step) => {
    if (!marked && (step.status === 'active' || step.status === 'pending')) {
      marked = true
      return { ...step, status: 'error' as const }
    }
    return step
  })
}

const dataset = computed(() => aoeState.dataset)
const savedDataset = ref<Dataset | null>(
  aoeState.dataset && aoeState.dataset.source !== 'demo' ? aoeState.dataset : null
)

const dataLoading = ref(false)
const dataSteps = ref<LoadingStep[]>(emptySteps(DATA_STAGES))
const dataElapsed = ref(0)
const dataError = ref('')

const focusQuery = ref('')
const focusItem = ref<CatalogItem | null>(null)

const focusResults = computed(() => {
  const keyword = focusQuery.value.trim().toLowerCase()
  if (!keyword) return []
  return (dataset.value?.items ?? [])
    .filter((item) => `${item.name} ${item.norad} ${item.objectId ?? ''}`.toLowerCase().includes(keyword))
    .slice(0, 8)
})

/** 默认抽样数量：数据量很大时只取一小批代表性目标，保证画面清晰、轨道可读 */
const DEFAULT_RENDER_LIMIT = 20

/** 从候选列表里均匀抽样；默认样本优先放入 ISS 与中国空间站，第一眼就能认出熟悉的目标 */
function pickForRender(list: CatalogItem[], count: number): CatalogItem[] {
  if (list.length <= count) return list
  if (count <= 0) return []
  const picked: CatalogItem[] = []
  const seen = new Set<string>()
  for (const special of [25544, 48274]) {
    const item = list.find((entry) => entry.norad === special)
    if (item && picked.length < count) {
      picked.push(item)
      seen.add(item.id)
    }
  }
  const remaining = count - picked.length
  const step = list.length / remaining
  for (let i = 0; i < remaining; i += 1) {
    const item = list[Math.min(list.length - 1, Math.floor((i + 0.5) * step))]
    if (!seen.has(item.id)) {
      seen.add(item.id)
      picked.push(item)
    }
  }
  return picked
}

const selectedItems = computed<CatalogItem[]>(() => {
  const current = dataset.value
  if (!current) return []
  if (focusItem.value) return [focusItem.value]
  return pickForRender(current.items, DEFAULT_RENDER_LIMIT)
})

const selectedCount = computed(() => selectedItems.value.length)
/** 换算示例优先展示指定的卫星，其次国际空间站（方便对照熟悉的目标），否则取第一条 */
const exampleItem = computed(() => {
  if (focusItem.value) return focusItem.value
  const list = dataset.value?.items ?? []
  return list.find((item) => item.norad === 25544) ?? list[0]
})

/** 演示用：把一条 AOE 记录按当前时刻传播成地固坐标（km） */
function ecefNow(item: CatalogItem): { x: number; y: number; z: number } | null {
  try {
    const satrec = json2satrec(toOmm(item))
    const date = new Date()
    const result = propagate(satrec, date)
    const p = result?.position
    if (!p || !Number.isFinite(p.x)) return null
    const gmst = gstime(date)
    const cos = Math.cos(gmst)
    const sin = Math.sin(gmst)
    return {
      x: p.x * cos + p.y * sin,
      y: -p.x * sin + p.y * cos,
      z: p.z
    }
  } catch {
    return null
  }
}

const examplePosition = computed(() => (exampleItem.value ? ecefNow(exampleItem.value) : null))

/* ---- 第三步：渲染卫星 ---- */

const RENDER_STAGES: StageDef[] = [
  { stage: 'propagate', label: '解析轨道根数（SGP4）' },
  { stage: 'models', label: '加载卫星 3D 模型' },
  { stage: 'place', label: '放置到地球外' },
  { stage: 'orbits', label: '绘制卫星闭合轨道' },
  { stage: 'done', label: '完成' }
]

const rendering = ref(false)
const renderSteps = ref<LoadingStep[]>(emptySteps(RENDER_STAGES))
const renderElapsed = ref(0)
const renderError = ref('')
const renderedItems = ref<CatalogItem[]>([])

const selectedId = ref<string | null>(null)
const orbitVisible = ref(true)
const searchQuery = ref('')
const paused = ref(false)
const speed = ref(1)
const simTime = ref('')

const renderedSelected = computed<CatalogItem | undefined>(() =>
  selectedId.value ? renderedItems.value.find((item) => item.id === selectedId.value) : undefined
)

const searchResults = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return []
  return renderedItems.value
    .filter((item) => `${item.name} ${item.norad} ${item.objectId ?? ''}`.toLowerCase().includes(keyword))
    .slice(0, 8)
})

const stageItems = computed(() => [
  { n: 1, title: '渲染地球（Three）', done: substepsDone.value >= lessonSteps.length || stage.value > 1 },
  { n: 2, title: '选择 AOE 数据', done: stage.value === 3 },
  {
    n: 3,
    title: '渲染卫星',
    done: stage.value === 3 && renderedItems.value.length > 0 && !rendering.value && !renderError.value
  }
])

/* ---------------- 计时器 ---------------- */

function startTimer(target: typeof dataElapsed, assign: (timer: number) => void): void {
  target.value = 0
  const startedAt = performance.now()
  const timer = window.setInterval(() => {
    target.value = performance.now() - startedAt
  }, 100)
  assign(timer)
}

function stopDataTimer(): void {
  if (dataTimer) {
    window.clearInterval(dataTimer)
    dataTimer = undefined
  }
}

function stopRenderTimer(): void {
  if (renderTimer) {
    window.clearInterval(renderTimer)
    renderTimer = undefined
  }
}

/* ---------------- 场景 ---------------- */

function updateCaption(): void {
  if (stage.value === 1) {
    if (substepsDone.value <= 0) viewportCaption.value = '当前画面：空场景（等待运行第 1 步）'
    else if (substepsDone.value === 1) viewportCaption.value = '当前画面：深空背景 + 星空'
    else if (substepsDone.value === 2) viewportCaption.value = '当前画面：地球球体 + 地表贴图'
    else viewportCaption.value = '当前画面：地球（昼夜 + 云层 + 大气辉光）'
    return
  }
  if (stage.value === 2) {
    viewportCaption.value = '当前画面：Three.js 地球已就绪，等待选择 AOE 数据'
    return
  }
  if (rendering.value) viewportCaption.value = '当前画面：正在解析轨道、加载卫星模型并绘制轨道…'
  else if (renderError.value) viewportCaption.value = '当前画面：卫星渲染失败'
  else viewportCaption.value = `当前画面：地球 + ${renderedItems.value.length.toLocaleString()} 颗卫星 + 闭合轨道`
}

watch([stage, substepsDone, rendering, renderError, renderedItems], updateCaption, { deep: true })

function scrollPageTop(): void {
  const scroller = document.querySelector('.app-main')
  if (scroller) scroller.scrollTo({ top: 0 })
}

function runSubstep(): void {
  if (!scene || substepsDone.value >= lessonSteps.length) return
  substepsDone.value += 1
  scene.setLessonStage(substepsDone.value)
}

function goStage2(): void {
  stage.value = 2
  scrollPageTop()
}

/* ---------------- 数据选择 ---------------- */

function applyDataProgress(progress: PullProgress): LoadingStep[] {
  const currentIndex = DATA_STAGES.findIndex((item) => item.stage === progress.stage)
  return DATA_STAGES.map((item, index) => {
    if (index < currentIndex) return { label: item.label, status: 'done' as const }
    if (index === currentIndex) {
      return {
        label: item.label,
        detail: progress.detail ?? progress.label,
        status: progress.stage === 'done' ? ('done' as const) : ('active' as const)
      }
    }
    return { label: item.label, status: 'pending' as const }
  })
}

async function chooseSource(source: 'demo' | 'existing'): Promise<void> {
  if (dataLoading.value) return
  dataError.value = ''
  if (source === 'existing') {
    if (savedDataset.value) {
      setActiveDataset(savedDataset.value)
      focusItem.value = null
    }
    return
  }
  if (aoeState.dataset?.source === 'demo') return
  dataLoading.value = true
  dataSteps.value = emptySteps(DATA_STAGES)
  startTimer(dataElapsed, (timer) => {
    dataTimer = timer
  })
  try {
    await loadDemoDataset((progress) => {
      dataSteps.value = applyDataProgress(progress)
    })
    focusItem.value = null
  } catch (cause) {
    dataSteps.value = markFirstUnfinishedError(dataSteps.value)
    dataError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    stopDataTimer()
    dataLoading.value = false
  }
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || dataLoading.value) return
  dataError.value = ''
  dataLoading.value = true
  dataSteps.value = DATA_STAGES.map((item, index) => ({
    label: item.label,
    detail: index === 0 ? `读取 ${file.name}` : undefined,
    status: index === 0 ? ('active' as const) : ('pending' as const)
  }))
  startTimer(dataElapsed, (timer) => {
    dataTimer = timer
  })
  try {
    await importDatasetFile(file)
    dataSteps.value = DATA_STAGES.map((item) => ({ label: item.label, status: 'done' as const }))
    focusItem.value = null
  } catch (cause) {
    dataSteps.value = markFirstUnfinishedError(dataSteps.value)
    dataError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    stopDataTimer()
    dataLoading.value = false
  }
}

function selectFocus(item: CatalogItem): void {
  focusItem.value = item
  focusQuery.value = ''
}

function clearFocus(): void {
  focusItem.value = null
}

/* ---------------- 渲染卫星 ---------------- */

function applyRenderProgress(progress: SatelliteRenderProgress): LoadingStep[] {
  const currentIndex = RENDER_STAGES.findIndex((item) => item.stage === progress.stage)
  return RENDER_STAGES.map((item, index) => {
    if (index < currentIndex) return { label: item.label, status: 'done' as const }
    if (index === currentIndex) {
      return {
        label: item.label,
        detail: progress.detail,
        status: progress.stage === 'done' ? ('done' as const) : ('active' as const)
      }
    }
    return { label: item.label, status: 'pending' as const }
  })
}

async function startRender(): Promise<void> {
  if (rendering.value) return
  if (!scene) {
    renderError.value = '3D 场景尚未就绪，请稍后重试。'
    return
  }
  const items = selectedItems.value
  if (!items.length) {
    renderError.value = '当前没有可渲染的卫星数据，请先加载 AOE 数据。'
    return
  }
  stage.value = 3
  scrollPageTop()
  rendering.value = true
  renderError.value = ''
  renderSteps.value = emptySteps(RENDER_STAGES)
  startTimer(renderElapsed, (timer) => {
    renderTimer = timer
  })
  try {
    const valid = await scene.showSatellites(items, (progress) => {
      renderSteps.value = applyRenderProgress(progress)
    })
    renderedItems.value = valid
    selectedId.value = null
    orbitVisible.value = true
    paused.value = false
    speed.value = 1
    scene.setOrbitVisible(true)
    scene.setPaused(false)
    scene.setSpeed(1)
    scene.resetView()
    setStep('earth', true)
  } catch (cause) {
    renderSteps.value = markFirstUnfinishedError(renderSteps.value)
    renderError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    stopRenderTimer()
    rendering.value = false
  }
}

function backToStage2(): void {
  scene?.clearSatellites()
  renderedItems.value = []
  selectedId.value = null
  renderError.value = ''
  rendering.value = false
  stage.value = 2
  scrollPageTop()
}

function restartLesson(): void {
  scene?.clearSatellites()
  renderedItems.value = []
  selectedId.value = null
  renderError.value = ''
  rendering.value = false
  focusItem.value = null
  substepsDone.value = 0
  scene?.setLessonStage(0)
  scene?.resetView()
  stage.value = 1
  scrollPageTop()
}

async function bypassWithFocus(focusId: string): Promise<void> {
  try {
    let current = aoeState.dataset
    if (!current) {
      dataLoading.value = true
      dataError.value = ''
      dataSteps.value = emptySteps(DATA_STAGES)
      startTimer(dataElapsed, (timer) => {
        dataTimer = timer
      })
      try {
        current = await loadDemoDataset((progress) => {
          dataSteps.value = applyDataProgress(progress)
        })
      } finally {
        stopDataTimer()
        dataLoading.value = false
      }
    }
    const item = current.items.find((entry) => entry.id === focusId)
    if (!item) {
      stage.value = 2
      return
    }
    substepsDone.value = lessonSteps.length
    scene?.setLessonStage(3)
    focusItem.value = item
    await startRender()
    if (renderedItems.value.some((entry) => entry.id === focusId)) selectRendered(focusId)
  } catch (cause) {
    dataLoading.value = false
    dataError.value = cause instanceof Error ? cause.message : String(cause)
    stage.value = 2
  }
}

/* ---------------- 交互 ---------------- */

function selectRendered(id: string): void {
  searchQuery.value = ''
  orbitVisible.value = true
  scene?.setOrbitVisible(true)
  scene?.selectObject(id)
}

function closeCard(): void {
  selectedId.value = null
  scene?.clearSelection()
}

function toggleOrbit(): void {
  if (!selectedId.value) return
  orbitVisible.value = !orbitVisible.value
  scene?.setOrbitVisible(orbitVisible.value)
}

function resetView(): void {
  scene?.resetView()
}

function togglePause(): void {
  paused.value = !paused.value
  scene?.setPaused(paused.value)
}

function setSpeed(multiplier: number): void {
  speed.value = multiplier
  scene?.setSpeed(multiplier)
}

function viewInTable(item: CatalogItem): void {
  router.push({ path: '/table', query: { id: item.id } })
}

function formatSimTime(ms: number): string {
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(
    date.getUTCHours()
  )}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
}

watch(
  () => aoeState.dataset,
  (current) => {
    if (!current) {
      focusItem.value = null
      return
    }
    if (current.source !== 'demo') savedDataset.value = current
    if (focusItem.value && !current.items.some((item) => item.id === focusItem.value?.id)) {
      focusItem.value = null
    }
  }
)

onMounted(async () => {
  updateCaption()
  await nextTick()
  if (container.value) {
    try {
      const instance = new ThreeEarthScene(container.value, {
        onSelect: (id) => {
          selectedId.value = id ?? null
        },
        onReady: () => {
          sceneReady.value = true
        }
      })
      scene = instance
      instance.ready.then(() => {
        if (scene === instance) sceneReady.value = true
      })
    } catch (cause) {
      console.error('[aoe] three scene init failed', cause)
      sceneError.value = cause instanceof Error ? cause.message : String(cause)
    }
  }
  clockTimer = window.setInterval(() => {
    if (scene && stage.value === 3 && renderedItems.value.length) {
      simTime.value = formatSimTime(scene.getSimTime())
    }
  }, 250)

  // 从表格页「在 3D 地球中查看」跳转过来：直接渲染这一颗卫星
  const focusId = typeof route.query.focus === 'string' ? route.query.focus : null
  if (focusId && scene) await bypassWithFocus(focusId)
})

onBeforeUnmount(() => {
  if (clockTimer) window.clearInterval(clockTimer)
  stopDataTimer()
  stopRenderTimer()
  scene?.dispose()
  scene = undefined
})
</script>

<template>
  <div class="page page--wide earth-page">
    <header class="page-head">
      <p class="eyebrow">第四步 · 3D 可视化</p>
      <h1>用 Three.js 亲手把地球和卫星渲染出来</h1>
      <p class="lead">
        这里不直接给你一个成品 3D 场景。先跟着教学用 Three.js 一步步渲染地球，再选择 AOE 数据，
        最后把卫星放到地球外——每一步都能在右侧画面里立刻看到效果。
      </p>
    </header>

    <ol class="stage-bar" aria-label="教学阶段">
      <li v-for="item in stageItems" :key="item.n" :class="{ active: stage === item.n, done: item.done }">
        <span class="stage-no">{{ item.done ? '✓' : item.n }}</span>
        <span class="stage-name">{{ item.title }}</span>
      </li>
    </ol>

    <div class="workspace">
      <section class="lesson-panel">
        <!-- 第一步：用 Three 渲染地球 -->
        <div v-if="stage === 1" class="card">
          <h2 class="card-title">
            第一步：用 Three.js 渲染地球
            <span class="card-sub">跟着运行 {{ lessonSteps.length }} 个小步骤</span>
          </h2>
          <p class="dim intro">
            Three.js 渲染任何东西都离不开三样：场景（Scene）、相机（Camera）、渲染器（Renderer）。
            下面每一步只加一点点代码，右侧画面会同步变化。
          </p>

          <article
            v-for="(step, index) in lessonSteps"
            :key="step.id"
            class="lesson-step"
            :class="{ active: index === substepsDone, done: index < substepsDone, pending: index > substepsDone }"
          >
            <header class="lesson-step-head">
              <span class="lesson-no">{{ index < substepsDone ? '✓' : index + 1 }}</span>
              <h3>{{ step.title }}</h3>
              <span v-if="index < substepsDone" class="lesson-effect">{{ step.effect }}</span>
            </header>
            <div v-if="index === substepsDone" class="lesson-step-body">
              <p>{{ step.desc }}</p>
              <pre class="code-block">{{ step.code }}</pre>
              <button class="btn btn-primary" type="button" :disabled="!sceneReady || Boolean(sceneError)" @click="runSubstep">
                {{ sceneReady ? '运行这一步' : '正在加载地球贴图…' }}
              </button>
            </div>
          </article>

          <div v-if="substepsDone >= lessonSteps.length" class="stage-next">
            <div class="notice notice-success">
              地球已经用 Three.js 渲染出来了：星空、地表、昼夜灯光、云层和大气辉光。接下来把卫星放上去。
            </div>
            <button class="btn btn-primary" type="button" @click="goStage2">地球渲染完成，去选择 AOE 数据 →</button>
          </div>
        </div>

        <!-- 第二步：选择 AOE 数据 -->
        <div v-else-if="stage === 2" class="card">
          <h2 class="card-title">
            第二步：选择 AOE 数据
            <span class="card-sub">决定把哪些目标放到地球外</span>
          </h2>
          <p class="dim intro">
            地球已经就绪，但外面还是空的。卫星的位置藏在 AOE 数据的轨道根数里：
            每条记录的历元、倾角、偏心率、平运动、升交点赤经、近地点幅角、平近点角，
            经 SGP4 传播后变成地固坐标（km），再除以 6371 就是 Three 场景里的位置（1 单位 = 1 个地球半径）。
          </p>

          <div class="sub-block">
            <h3 class="sub-title">① 选择数据来源</h3>
            <div class="source-grid">
              <button
                class="source-card"
                :class="{ active: dataset?.source === 'demo' }"
                type="button"
                :disabled="dataLoading"
                @click="chooseSource('demo')"
              >
                <strong>内置示例快照</strong>
                <span>太空地图 AOE 历史导出，约 2.5 万条，离线可用。</span>
                <small>{{ dataset?.source === 'demo' ? '已加载 ✓' : '点击加载' }}</small>
              </button>
              <button
                class="source-card"
                :class="{ active: Boolean(dataset && dataset.source !== 'demo') }"
                type="button"
                :disabled="dataLoading || !savedDataset"
                @click="chooseSource('existing')"
              >
                <strong>使用已拉取 / 导入的数据</strong>
                <span v-if="savedDataset">{{ savedDataset.label }} · {{ savedDataset.summary.total.toLocaleString() }} 条</span>
                <span v-else>还没有实时数据，可先去「配置并拉取」页拉取。</span>
                <small>{{ savedDataset ? '使用这份数据' : '暂不可用' }}</small>
              </button>
              <label class="source-card file-source" :class="{ disabled: dataLoading }">
                <strong>导入本地 JSON 文件</strong>
                <span>选择之前保存的 AOE 接口响应或快照文件。</span>
                <small>选择文件</small>
                <input type="file" accept=".json,application/json" :disabled="dataLoading" @change="onFileChange">
              </label>
            </div>

            <LoadingPanel
              v-if="dataLoading || dataError"
              class="data-progress"
              :title="dataLoading ? '正在准备 AOE 数据' : '数据加载失败'"
              :steps="dataSteps"
              :elapsed-ms="dataLoading ? dataElapsed : undefined"
            />
            <p v-if="dataError" class="notice notice-danger data-error">{{ dataError }}</p>
          </div>

          <template v-if="dataset">
            <div class="dataset-summary">
              <span class="badge badge-accent">{{ dataset.label }}</span>
              <span class="badge">共 {{ dataset.summary.total.toLocaleString() }} 条</span>
              <span class="badge">
                卫星载荷 {{ dataset.summary.counts.payload.toLocaleString() }} · 碎片
                {{ dataset.summary.counts.debris.toLocaleString() }} · 火箭残骸
                {{ dataset.summary.counts.rocketBody.toLocaleString() }}
              </span>
              <span class="badge">
                {{ dataset.source === 'api' ? '拉取' : '快照导出' }}
                {{ formatUtc(dataset.source === 'api' ? dataset.fetchedAt : dataset.exportedAt || dataset.fetchedAt) }}
              </span>
            </div>

            <div class="sub-block">
              <h3 class="sub-title">② 选择要渲染的目标</h3>

              <div class="focus-picker">
                <label class="field-label" for="focus-search">先只渲染一颗卫星（推荐先看一颗，可选）</label>
                <div v-if="focusItem" class="focus-chip">
                  <span class="focus-chip-name">{{ focusItem.name }}</span>
                  <span class="dim">{{ TYPE_LABEL[focusItem.type] }} · {{ focusItem.norad }}</span>
                  <button type="button" class="focus-remove" aria-label="取消指定卫星" @click="clearFocus">×</button>
                </div>
                <template v-else>
                  <input
                    id="focus-search"
                    v-model="focusQuery"
                    class="input"
                    type="search"
                    placeholder="搜索名称或 NORAD 编号，例如 25544 / ISS / TIANGONG"
                    autocomplete="off"
                  >
                  <div v-if="focusQuery && focusResults.length" class="focus-results">
                    <button v-for="item in focusResults" :key="item.id" type="button" @click="selectFocus(item)">
                      <span>{{ item.name }}</span>
                      <small>{{ TYPE_LABEL[item.type] }} · {{ item.norad }}</small>
                    </button>
                  </div>
                  <p v-else-if="focusQuery" class="dim focus-empty">没有找到匹配的目标，试试直接输入 NORAD 编号。</p>
                </template>
                <p v-if="!focusItem" class="dim focus-note">
                  不指定的话，会从这份数据（{{ (dataset?.summary.total ?? 0).toLocaleString() }} 条）里均匀抽取
                  {{ selectedCount }} 颗代表性目标（优先包含国际空间站）来渲染，并为每颗画出闭合轨道。
                </p>
              </div>
            </div>

            <div v-if="exampleItem" class="example-card">
              <h3 class="sub-title">③ 看一眼：一条 AOE 记录如何变成 3D 位置</h3>
              <p class="example-name">
                <strong>{{ exampleItem.name }}</strong>
                <span class="dim">NORAD {{ exampleItem.norad }}</span>
              </p>
              <div class="example-fields">
                <span><em>历元</em>{{ formatUtc(exampleItem.epoch) }}</span>
                <span><em>平运动</em>{{ exampleItem.meanMotion.toFixed(4) }} 圈/天</span>
                <span><em>倾角</em>{{ exampleItem.inclination.toFixed(2) }}°</span>
                <span><em>偏心率</em>{{ exampleItem.eccentricity.toFixed(5) }}</span>
                <span><em>升交点赤经</em>{{ exampleItem.raan.toFixed(2) }}°</span>
                <span><em>近地点幅角</em>{{ exampleItem.argPerigee.toFixed(2) }}°</span>
                <span><em>平近点角</em>{{ exampleItem.meanAnomaly.toFixed(2) }}°</span>
              </div>
              <div v-if="examplePosition" class="example-arrow">
                <div class="example-arrow-label">↓ SGP4 传播到此刻（{{ formatUtc(new Date().toISOString()) }}）</div>
                <div class="example-pos mono">
                  <div>
                    <em>地固坐标 ECEF</em>
                    ({{ examplePosition.x.toFixed(1) }}, {{ examplePosition.y.toFixed(1) }}, {{ examplePosition.z.toFixed(1) }}) km
                  </div>
                  <div>
                    <em>Three 场景坐标</em>
                    ({{ (examplePosition.x / 6371).toFixed(4) }}, {{ (examplePosition.z / 6371).toFixed(4) }},
                    {{ (-examplePosition.y / 6371).toFixed(4) }})
                  </div>
                </div>
                <p class="dim example-note">
                  场景坐标 = 地固坐标 ÷ 6371，并把地固系的 Z 轴（北极方向）换成 Three 的 Y 轴：
                  <code class="inline-code">(x, z, -y) / 6371</code>。
                </p>
              </div>
            </div>

            <div class="stage-next">
              <button
                class="btn btn-primary"
                type="button"
                :disabled="!selectedCount || !sceneReady || Boolean(sceneError)"
                @click="startRender"
              >
                用这 {{ selectedCount.toLocaleString() }} 颗卫星渲染 →
              </button>
              <button class="btn btn-ghost" type="button" @click="restartLesson">重看地球渲染教学</button>
            </div>
            <p v-if="!sceneReady && !sceneError" class="dim stage-hint">正在等待 Three.js 地球贴图加载完成…</p>
            <p v-if="sceneError" class="notice notice-danger">{{ sceneError }}</p>
          </template>
        </div>

        <!-- 第三步：渲染卫星 -->
        <div v-else class="card">
          <h2 class="card-title">
            第三步：把卫星渲染出来
            <span class="card-sub">AOE 轨道根数 → 地球外的 3D 模型</span>
          </h2>

          <template v-if="rendering || renderError">
            <LoadingPanel
              :title="rendering ? '正在渲染卫星' : '卫星渲染失败'"
              :steps="renderSteps"
              :elapsed-ms="rendering ? renderElapsed : undefined"
            />
            <p v-if="renderError" class="notice notice-danger render-error">{{ renderError }}</p>
            <div class="stage-next">
              <button v-if="!rendering" class="btn" type="button" @click="backToStage2">返回选择数据</button>
              <button v-if="renderError && !rendering" class="btn btn-primary" type="button" @click="startRender">重试渲染</button>
            </div>
          </template>

          <template v-else>
            <div class="notice notice-success">
              已把 <strong>{{ renderedItems.length.toLocaleString() }}</strong> 颗卫星渲染在地球外（{{ dataset?.label }}），
              每颗卫星的闭合轨道也已一并画出。在右侧画面里拖拽旋转、滚轮缩放，点击任意卫星查看详情；选中后镜头会自动跟随。
            </div>
            <div class="render-meta">
              <span class="badge">渲染目标 {{ renderedItems.length.toLocaleString() }} 颗</span>
              <span class="badge">闭合轨道 {{ renderedItems.length.toLocaleString() }} 条</span>
              <span class="badge">场景比例 1 单位 = 6371 km</span>
              <span class="badge">位置来源 SGP4</span>
            </div>

            <div class="sub-block">
              <h3 class="sub-title">这一步做了什么</h3>
              <ol class="pipeline-list">
                <li>
                  <strong>解析轨道根数：</strong>把每条 AOE 记录的历元、倾角、偏心率、平运动等交给
                  <code class="inline-code">json2satrec</code>，生成 SGP4 轨道记录。
                </li>
                <li>
                  <strong>传播到当前时刻：</strong><code class="inline-code">propagate(satrec, date)</code>
                  算出 ECI 位置（km），再按格林尼治恒星时旋转到地固系 ECEF。
                </li>
                <li>
                  <strong>换算场景坐标：</strong>除以地球半径 6371，得到 Three 场景中的位置，把卫星模型放到地球外。
                </li>
                <li>
                  <strong>绘制闭合轨道：</strong>用此刻 ECI 位置和速度反推轨道六根数（半长轴、偏心率、倾角、升交点赤经、近地点幅角），
                  解析生成 0→2π 的完整椭圆；轨道在惯性系下形状固定，每帧按恒星时整体旋转，天然闭环、不抖动。
                </li>
              </ol>
              <pre class="code-block">{{ pipelineCode }}</pre>
            </div>

            <div class="stage-next">
              <button class="btn" type="button" @click="backToStage2">← 重新选择数据</button>
              <button class="btn btn-ghost" type="button" @click="restartLesson">重看地球渲染教学</button>
            </div>
          </template>
        </div>
      </section>

      <!-- 3D 视口 -->
      <section class="viewport-panel">
        <div class="viewport">
          <div ref="container" class="canvas-host" aria-label="Three.js 3D 场景" />

          <div v-if="!sceneReady && !sceneError" class="viewport-loading">
            <span class="spinner" />
            <span>正在加载 Three.js 场景与地球贴图…</span>
          </div>
          <div v-if="sceneError" class="viewport-loading viewport-error">{{ sceneError }}</div>
          <div v-if="sceneReady" class="viewport-caption">{{ viewportCaption }}</div>

          <template v-if="stage === 3 && !rendering && !renderError && renderedItems.length">
            <div class="vp-search">
              <input v-model="searchQuery" class="input" type="search" placeholder="在已渲染的卫星中搜索…" autocomplete="off">
              <div v-if="searchQuery" class="vp-results">
                <button v-for="item in searchResults" :key="item.id" type="button" @click="selectRendered(item.id)">
                  <span>{{ item.name }}</span>
                  <small>{{ TYPE_LABEL[item.type] }} · {{ item.norad }}</small>
                </button>
                <p v-if="!searchResults.length" class="dim vp-no-result">
                  没有找到匹配的目标，试试其他名称或 NORAD 编号。
                </p>
              </div>
            </div>

            <aside v-if="renderedSelected" class="object-card" aria-live="polite">
              <button class="card-close" type="button" aria-label="关闭" @click="closeCard">×</button>
              <p class="eyebrow">{{ TYPE_LABEL[renderedSelected.type] }}</p>
              <h2>{{ renderedSelected.name }}</h2>
              <p class="summary">
                {{ renderedSelected.objectId ? `国际编号 ${renderedSelected.objectId}` : '暂无国际编号' }}，
                由 AOE 轨道根数经 SGP4 实时计算位置。
              </p>
              <dl>
                <div>
                  <dt>平均高度</dt>
                  <dd>{{ Math.max(0, approximateAltitudeKm(renderedSelected)).toFixed(0) }} km</dd>
                </div>
                <div>
                  <dt>轨道周期</dt>
                  <dd>{{ orbitalPeriodMinutes(renderedSelected).toFixed(1) }} 分钟</dd>
                </div>
                <div>
                  <dt>轨道倾角</dt>
                  <dd>{{ renderedSelected.inclination.toFixed(2) }}°</dd>
                </div>
                <div>
                  <dt>NORAD</dt>
                  <dd>{{ renderedSelected.norad }}</dd>
                </div>
                <div class="span-2">
                  <dt>轨道历元（UTC）</dt>
                  <dd>{{ formatUtc(renderedSelected.epoch) }}</dd>
                </div>
              </dl>
              <div class="card-actions">
                <button class="btn btn-sm" :class="{ active: orbitVisible }" type="button" @click="toggleOrbit">
                  {{ orbitVisible ? '隐藏轨道' : '显示轨道' }}
                </button>
                <button class="btn btn-sm" type="button" @click="viewInTable(renderedSelected)">在表格中查看 →</button>
                <button class="btn btn-sm btn-ghost" type="button" @click="resetView">重置视角</button>
              </div>
              <p class="card-note dim">提示：在表格页点击任意字段的「?」可以读懂这条记录的每一个参数。</p>
            </aside>

            <section class="vp-time" aria-label="时间控制">
              <button class="btn btn-sm" type="button" @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
              <div class="speed-group" role="group" aria-label="时间倍速">
                <button
                  v-for="multiplier in [1, 10, 60]"
                  :key="multiplier"
                  type="button"
                  class="speed-btn"
                  :class="{ active: speed === multiplier }"
                  @click="setSpeed(multiplier)"
                >
                  {{ multiplier }}×
                </button>
              </div>
              <span class="sim-time mono">{{ simTime || '—' }}</span>
            </section>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.earth-page {
  padding-bottom: 40px;
}

/* ---------- 阶段条 ---------- */
.stage-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 16px;
  padding: 0;
  list-style: none;
}

.stage-bar li {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-panel);
  color: var(--text-muted);
  font-size: 13px;
}

.stage-bar li.active {
  border-color: rgba(77, 163, 255, 0.55);
  background: var(--accent-soft);
  color: var(--accent);
}

.stage-bar li.done {
  border-color: rgba(95, 211, 154, 0.45);
  color: var(--success);
}

.stage-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--bg-panel-2);
  font-size: 11px;
  font-weight: 700;
}

.stage-bar li.active .stage-no {
  background: rgba(77, 163, 255, 0.22);
}

.stage-bar li.done .stage-no {
  background: rgba(95, 211, 154, 0.18);
}

/* ---------- 工作区布局 ---------- */
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 500px) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.lesson-panel {
  min-width: 0;
}

.viewport-panel {
  position: sticky;
  top: 14px;
  min-width: 0;
}

.viewport {
  position: relative;
  height: calc(100vh - var(--header-h) - 40px);
  min-height: 520px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: #05070d;
}

.canvas-host {
  position: absolute;
  inset: 0;
}

.viewport-loading {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  background: #05070d;
  color: var(--text-dim);
  font-size: 13px;
  text-align: center;
}

.viewport-error {
  color: var(--danger);
}

.viewport-caption {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 12;
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-panel);
  color: var(--text-dim);
  font-size: 12px;
  pointer-events: none;
}

/* ---------- 教学步骤 ---------- */
.intro {
  font-size: 13.5px;
  line-height: 1.8;
}

.lesson-step {
  margin-top: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-elev);
}

.lesson-step.active {
  border-color: rgba(77, 163, 255, 0.55);
}

.lesson-step.done {
  border-color: rgba(95, 211, 154, 0.35);
}

.lesson-step-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
}

.lesson-no {
  display: inline-flex;
  flex: 0 0 24px;
  align-items: center;
  justify-content: center;
  height: 24px;
  border: 1px solid var(--border-strong);
  border-radius: 7px;
  color: var(--text-dim);
  font-size: 12px;
  font-weight: 700;
}

.lesson-step.active .lesson-no {
  border-color: rgba(77, 163, 255, 0.6);
  background: var(--accent-soft);
  color: var(--accent);
}

.lesson-step.done .lesson-no {
  border-color: rgba(95, 211, 154, 0.5);
  background: rgba(95, 211, 154, 0.14);
  color: var(--success);
}

.lesson-step-head h3 {
  font-size: 14px;
  font-weight: 600;
}

.lesson-step.pending .lesson-step-head h3 {
  color: var(--text-muted);
}

.lesson-effect {
  margin-left: auto;
  color: var(--success);
  font-size: 11.5px;
  text-align: right;
}

.lesson-step-body {
  padding: 0 14px 14px;
}

.lesson-step-body p {
  margin-bottom: 10px;
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.75;
}

.lesson-step-body .code-block {
  margin-bottom: 12px;
  font-size: 11.5px;
}

.stage-next {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
}

.stage-next .notice {
  flex: 1 1 100%;
}

.stage-hint {
  margin-top: 8px;
  font-size: 12px;
}

/* ---------- 第二步：数据选择 ---------- */
.sub-block {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.sub-title {
  margin-bottom: 10px;
  font-size: 13.5px;
  font-weight: 600;
}

.source-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.source-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 11px 14px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-elev);
  color: var(--text);
  text-align: left;
}

.source-card strong {
  font-size: 13.5px;
}

.source-card span {
  color: var(--text-dim);
  font-size: 12.5px;
  line-height: 1.6;
}

.source-card small {
  color: var(--accent);
  font-size: 12px;
}

.source-card:hover:not(:disabled):not(.disabled) {
  border-color: var(--border-strong);
}

.source-card.active {
  border-color: rgba(77, 163, 255, 0.55);
  background: rgba(77, 163, 255, 0.08);
}

.source-card:disabled,
.source-card.disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.file-source input {
  position: absolute;
  inset: 0;
  cursor: pointer;
  opacity: 0;
}

.data-progress {
  margin-top: 12px;
}

.data-error,
.render-error {
  margin-top: 12px;
}

.dataset-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}

.focus-picker {
  margin-bottom: 14px;
}

.focus-results {
  margin-top: 6px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg-input);
}

.focus-results button {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 8px 11px;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: none;
  color: var(--text);
  font-size: 12.5px;
  text-align: left;
}

.focus-results button:last-child {
  border-bottom: 0;
}

.focus-results button:hover {
  background: var(--accent-soft);
  color: var(--accent);
}

.focus-results small {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-size: 11px;
}

.focus-empty {
  margin-top: 6px;
  font-size: 12px;
}

.focus-note {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.7;
}

.focus-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border: 1px solid rgba(77, 163, 255, 0.55);
  border-radius: 9px;
  background: var(--accent-soft);
}

.focus-chip-name {
  font-size: 13px;
  font-weight: 600;
}

.focus-chip .dim {
  font-size: 12px;
}

.focus-remove {
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: var(--bg-panel);
  color: var(--text-dim);
  font-size: 15px;
  line-height: 1;
}

.focus-remove:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.example-card {
  margin-top: 18px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-elev);
}

.example-name {
  margin-bottom: 8px;
  font-size: 13.5px;
}

.example-name .dim {
  margin-left: 8px;
  font-size: 12px;
}

.example-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.example-fields span {
  padding: 4px 9px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--bg-panel);
  color: var(--text-dim);
  font-size: 12px;
}

.example-fields em,
.example-pos em {
  margin-right: 6px;
  color: var(--text-muted);
  font-style: normal;
  font-size: 11px;
}

.example-arrow {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}

.example-arrow-label {
  margin-bottom: 8px;
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
}

.example-pos {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-input);
  color: #cfe0f5;
  font-size: 12px;
  line-height: 1.7;
  word-break: break-all;
}

.example-note {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.7;
}

.render-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.pipeline-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0 0 12px;
  padding-left: 18px;
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.75;
}

.pipeline-list strong {
  color: var(--text);
}

/* ---------- 视口叠加层（第三步） ---------- */
.vp-search {
  position: absolute;
  top: 54px;
  left: 14px;
  z-index: 14;
  width: 270px;
}

.vp-search .input {
  background: var(--bg-panel);
}

.vp-results {
  margin-top: 6px;
  max-height: 240px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg-panel);
}

.vp-results button {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: none;
  color: var(--text);
  font-size: 12.5px;
  text-align: left;
}

.vp-results button:hover {
  color: var(--accent);
}

.vp-results small {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-size: 11px;
}

.vp-no-result {
  padding: 8px 10px;
  font-size: 12px;
}

.object-card {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 14;
  width: 310px;
  max-height: calc(100% - 130px);
  overflow-y: auto;
  padding: 18px 20px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: var(--bg-panel);
}

.card-close {
  position: absolute;
  top: 10px;
  right: 12px;
  width: 28px;
  height: 28px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-elev);
  color: var(--text-dim);
  font-size: 18px;
  line-height: 1;
}

.card-close:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.object-card h2 {
  margin: 2px 0 8px;
  font-size: 21px;
  font-weight: 600;
  line-height: 1.3;
  word-break: break-word;
}

.summary {
  color: var(--text-dim);
  font-size: 12.5px;
  line-height: 1.7;
}

.object-card dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 14px 0 12px;
}

.object-card dl > div {
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-elev);
}

.object-card dl > div.span-2 {
  grid-column: span 2;
}

.object-card dt {
  color: var(--text-muted);
  font-size: 11px;
}

.object-card dd {
  margin: 3px 0 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.card-actions .btn.active {
  border-color: rgba(77, 163, 255, 0.55);
  color: var(--accent);
}

.card-note {
  margin-top: 10px;
  font-size: 11.5px;
  line-height: 1.6;
}

.vp-time {
  position: absolute;
  right: 14px;
  bottom: 14px;
  z-index: 14;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg-panel);
}

.speed-group {
  display: inline-flex;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 8px;
}

.speed-btn {
  padding: 4px 9px;
  border: 0;
  border-right: 1px solid var(--border);
  background: var(--bg-elev);
  color: var(--text-dim);
  font-size: 12px;
}

.speed-btn:last-child {
  border-right: 0;
}

.speed-btn.active {
  background: var(--accent-soft);
  color: var(--accent);
}

.sim-time {
  color: var(--text-dim);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ---------- 响应式 ---------- */
@media (max-width: 1080px) {
  .workspace {
    grid-template-columns: 1fr;
  }

  .viewport-panel {
    position: static;
    order: -1;
  }

  .viewport {
    height: 58vh;
    min-height: 360px;
  }
}

@media (max-width: 640px) {
  .object-card {
    top: auto;
    right: 10px;
    bottom: 118px;
    left: 10px;
    width: auto;
    max-height: 40vh;
  }

  .vp-time {
    right: 10px;
    bottom: 10px;
    left: 10px;
    justify-content: space-between;
  }
}
</style>
