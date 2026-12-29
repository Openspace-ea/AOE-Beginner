import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { CatalogItem, CatalogType } from '@/data/catalog'

/** 场景单位：1 = 地球半径（6371 km） */
const EARTH_RADIUS_M = 6371000
/** 模型归一化最大边（场景单位） */
const MODEL_MAX_DIM = 0.011
/** 空间站模型单独放大倍率 */
const MODEL_STATION_SCALE = 3
/** 碎片 / 箭体额外缩小 */
const MODEL_TINY_SCALE = 1 / 3
/** 未知目标十二面体标识缩小 */
const MODEL_DODECA_SCALE = 0.2

const MODEL_COARSE: Record<string, CatalogType> = {
  osp_flat: 'payload', osp_boxwing: 'payload', osp_tri: 'payload', osp_tri2: 'payload',
  osp_comm_a: 'payload', osp_comm_b: 'payload', osp_cube_d: 'payload', osp_lem_a: 'payload',
  osp_lem_b: 'payload', osp_pico: 'payload', osp_opt_a: 'payload', osp_opt_b: 'payload',
  osp_sat: 'payload', osp_css: 'payload', osp_iss: 'payload',
  osp_fy: 'payload', osp_kp: 'payload', osp_met: 'payload', osp_qf: 'payload',
  osp_yg: 'payload', osp_gw: 'payload', osp_is: 'payload', osp_glo: 'payload',
  osp_gs: 'payload', osp_gps: 'payload', osp_bds: 'payload', osp_jl: 'payload',
  osp_debris: 'debris', osp_debris_b: 'debris', osp_debris_c: 'debris', osp_debris_d: 'debris',
  osp_rbody: 'rocketBody',
  osp_dodeca: 'payload'
}

/** 固定单文件模型（不走 LOD 分档） */
const MODEL_FILE_OVERRIDE: Record<string, string> = {
  osp_flat: 'starlink-flat-wing.glb',
  osp_css: 'tiangong.glb',
  osp_iss: 'iss-detailed.glb'
}

/** 无固定机头（自带翻滚），不做头尾翻转 */
const MODEL_NO_FLIP_Y = new Set(['osp_debris', 'osp_debris_b', 'osp_debris_c', 'osp_debris_d', 'osp_rbody', 'osp_dodeca'])
/** 碎片变体池：按目标名散列挑选 */
const DEBRIS_MODELS = ['osp_debris', 'osp_debris_b', 'osp_debris_c', 'osp_debris_d']

/** 类型配色 */
const TYPE_COLOR: Record<CatalogType, number> = {
  payload: 0x4caf50,
  debris: 0xff4d4f,
  rocketBody: 0xff9800
}

const HIGHLIGHT_COLOR = 0xfff0a8
/** 选中目标：亮蓝色实体模型 */
const SELECTION_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x9bd4ff })
/** 选中目标：加色混合的轨道线 */
const ORBIT_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x81d4fa,
  transparent: true,
  opacity: 0.92,
  blending: THREE.AdditiveBlending,
  depthWrite: false
})

function assetUrl(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href
}

const MODEL_BASE = assetUrl('assets/models/')
const DRACO_BASE = assetUrl('assets/draco/')

function modelUrlOf(model: string): string {
  return `${MODEL_BASE}${MODEL_FILE_OVERRIDE[model] ?? `${model}_low.gltf`}`
}

function hash01(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

function debrisVariantOf(name: string): string {
  let h = 2166136261
  for (let i = 0; i < name.length; i += 1) {
    h ^= name.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return DEBRIS_MODELS[(h >>> 0) % DEBRIS_MODELS.length]
}

function iridiumGen(name: string): string {
  const match = /IRIDIUM[ -]?(\d+)/.exec(name)
  return match && Number(match[1]) >= 100 ? 'osp_tri2' : 'osp_tri'
}

function orbcommGen(name: string): string {
  if (name.includes('OG2')) return 'osp_comm_b'
  const match = /ORBCOMM[ -]*(?:FM[ -]*)?(\d+)/.exec(name)
  return match && Number(match[1]) >= 100 ? 'osp_comm_b' : 'osp_comm_a'
}

/** 目标 → 型号键（按名称、编号与类型挑选合适的卫星低模） */
export function modelKeyOf(item: CatalogItem): string {
  const name = item.name.toUpperCase()
  if (item.norad === 25544 || name.includes('ISS (ZARYA)')) return 'osp_iss'
  if (item.norad === 48274 || name.includes('TIANHE')) return 'osp_css'
  if (item.type === 'debris') return debrisVariantOf(item.name)
  if (item.type === 'rocketBody') return 'osp_rbody'
  if (name.includes('STARLINK')) return 'osp_flat'
  if (name.includes('ONEWEB') || name.includes('ONE WEB')) return 'osp_boxwing'
  if (name.includes('IRIDIUM')) return iridiumGen(name)
  if (name.includes('ORBCOMM')) return orbcommGen(name)
  if (name.includes('FLOCK')) return 'osp_cube_d'
  if (name.includes('SPACEBEE') || name.includes('SPACE BEE')) return 'osp_pico'
  if (name.includes('WORLDVIEW')) return /WORLDVIEW[ -]?[23]/.test(name) ? 'osp_opt_b' : 'osp_opt_a'
  if (name.includes('LEMUR')) return /LEMUR[ -]?2/.test(name) ? 'osp_lem_b' : 'osp_lem_a'
  if (name.includes('FENGYUN') || /^FY[ -]?\d/.test(name)) return 'osp_fy'
  if (name.includes('KUIPER')) return 'osp_kp'
  if (name.includes('METEOR')) return 'osp_met'
  if (name.includes('QIANFAN')) return 'osp_qf'
  if (name.includes('YAOGAN')) return 'osp_yg'
  if (name.includes('GUOWANG')) return 'osp_gw'
  if (name.includes('INTELSAT')) return 'osp_is'
  if (name.includes('GLONASS')) return 'osp_glo'
  if (name.includes('GLOBALSTAR')) return 'osp_gs'
  if (name.includes('NAVSTAR')) return 'osp_gps'
  if (name.includes('BEIDOU') || name.includes('COMPASS')) return 'osp_bds'
  if (name.includes('GEESAT')) return 'osp_jl'
  return 'osp_sat'
}

/* ---------------- 模型几何缓存 ---------------- */

interface GeomMat {
  geom: THREE.BufferGeometry
  mat: THREE.Material
}

const geomCache = new Map<string, GeomMat>()
let dracoLoader: DRACOLoader | null = null

function getDracoLoader(): DRACOLoader {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader()
    dracoLoader.setDecoderPath(DRACO_BASE)
    dracoLoader.preload()
  }
  return dracoLoader
}

async function loadModelGeom(model: string): Promise<GeomMat | null> {
  const url = modelUrlOf(model)
  const hit = geomCache.get(url)
  if (hit) return hit
  try {
    const loader = new GLTFLoader()
    loader.setDRACOLoader(getDracoLoader())
    const gltf = await loader.loadAsync(url)
    const root = gltf.scene || gltf.scenes[0]
    const geoms: THREE.BufferGeometry[] = []
    root.updateWorldMatrix(true, true)
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      geoms.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld))
    })
    if (!geoms.length) return null
    if (geoms.length > 1) {
      let common = Object.keys(geoms[0].attributes)
      for (const geom of geoms) common = common.filter((key) => geom.attributes && key in geom.attributes)
      for (const geom of geoms) {
        for (const key of Object.keys(geom.attributes)) {
          if (!common.includes(key)) geom.deleteAttribute(key)
        }
      }
    }
    let geom: THREE.BufferGeometry | null = null
    try {
      geom = mergeGeometries(geoms, false)
    } catch {
      geom = null
    }
    if (!geom) geom = geoms[0]
    if (geom.attributes.color) geom.deleteAttribute('color')
    const vertexCount = geom.attributes.position ? geom.attributes.position.count : 0
    if (vertexCount) {
      geom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertexCount * 3).fill(1), 3))
    }
    if (!geom.attributes.normal) geom.computeVertexNormals()
    if (!MODEL_NO_FLIP_Y.has(model)) geom.rotateY(Math.PI)
    if (model === 'osp_flat' || model === 'osp_css' || model === 'osp_iss') geom.rotateX(Math.PI / 2)
    if (model === 'osp_css') geom.rotateZ(Math.PI / 2)
    geom.computeBoundingBox()
    const size = new THREE.Vector3()
    geom.boundingBox!.getSize(size)
    const maxDim = Math.max(size.x, size.y, size.z)
    let scale = maxDim > 0 ? MODEL_MAX_DIM / maxDim : 1
    if (model === 'osp_css' || model === 'osp_iss') scale *= MODEL_STATION_SCALE
    const coarse = MODEL_COARSE[model]
    if (coarse === 'debris' || coarse === 'rocketBody') scale *= MODEL_TINY_SCALE
    if (model === 'osp_dodeca') scale *= MODEL_DODECA_SCALE
    geom.scale(scale, scale, scale)
    geom.computeBoundingBox()
    const center = geom.boundingBox!.getCenter(new THREE.Vector3())
    geom.translate(-center.x, -center.y, -center.z)

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.45,
      roughness: 0.32,
      emissive: 0xffffff,
      emissiveIntensity: 0.7
    })
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 totalEmissiveRadiance = emissive;',
        'vec3 totalEmissiveRadiance = emissive * vColor.rgb;'
      )
    }
    const result = { geom, mat }
    geomCache.set(url, result)
    return result
  } catch (cause) {
    console.warn('[aoe] model load failed', url, cause)
    return null
  }
}

/* ---------------- 姿态与实例批次 ---------------- */

/** 目标在场景中的位置（1 单位 = 地球半径）与速度方向（km/s，场景轴系） */
export interface TargetState {
  position: { x: number; y: number; z: number }
  velocity: { x: number; y: number; z: number }
}

interface Bucket {
  mesh: THREE.InstancedMesh
  ids: string[]
  types: CatalogType[]
  spins: Float32Array | null
  modelDim: number
  anchorPos: Float32Array
  anchorVel: Float32Array
  anchorRot: Float32Array
  anchorTime: number
}

let haloMap: THREE.Texture | null = null

/** 呼吸光圈贴图：中心透明、外圈发光的环形光晕 */
function haloTexture(): THREE.Texture {
  if (haloMap) return haloMap
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 18, 64, 64, 62)
    gradient.addColorStop(0, 'rgba(120,190,255,0)')
    gradient.addColorStop(0.52, 'rgba(120,190,255,0.04)')
    gradient.addColorStop(0.74, 'rgba(150,210,255,0.9)')
    gradient.addColorStop(0.86, 'rgba(99,179,255,0.35)')
    gradient.addColorStop(1, 'rgba(99,179,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 128, 128)
  }
  haloMap = new THREE.CanvasTexture(canvas)
  return haloMap
}

/** 纯 Three.js 卫星图层：全量编目目标的实例化 3D 模型、选中高亮、轨道、光圈与标签 */
export class ThreeSatelliteLayer {
  private readonly group = new THREE.Group()
  private readonly buckets: Bucket[] = []
  private readonly visibleTypes: Record<CatalogType, boolean> = {
    payload: true,
    debris: true,
    rocketBody: true
  }
  private readonly highlighted = new Set<string>()
  private selectedId?: string
  private selectedBucket?: Bucket
  private selectedLocal = -1
  private readonly halo: THREE.Sprite
  private readonly label: HTMLDivElement
  private selectionMesh?: THREE.Mesh
  private selectionOrbit?: THREE.Line
  private orbitVisible = true
  private ready = false
  private disposed = false
  private tumbleClock = 0
  private lastFrameWall = 0

  private readonly _pos = new THREE.Vector3()
  private readonly _vel = new THREE.Vector3()
  private readonly _up = new THREE.Vector3()
  private readonly _originDir = new THREE.Vector3()
  private readonly _matrix = new THREE.Matrix4()
  private readonly _basis = new THREE.Matrix4()
  private readonly _quat = new THREE.Quaternion()
  private readonly _tumble = new THREE.Quaternion()
  private readonly _euler = new THREE.Euler()
  private readonly _one = new THREE.Vector3(1, 1, 1)
  private readonly _projected = new THREE.Vector3()
  private readonly _color = new THREE.Color()

  constructor(
    private readonly host: HTMLElement,
    private readonly items: CatalogItem[],
    private readonly getState: (id: string) => TargetState | undefined,
    private readonly getSimTime: () => number
  ) {
    this.group.name = 'aoeSatelliteLayer'
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTexture(),
      color: 0xeaf4ff,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending
    }))
    halo.visible = false
    halo.renderOrder = 6
    this.halo = halo
    this.group.add(halo)

    const label = document.createElement('div')
    label.style.cssText =
      'position:absolute;z-index:4;display:none;pointer-events:none;' +
      'color:#f2f7ff;font-size:13px;font-weight:600;letter-spacing:.5px;' +
      'text-shadow:0 0 6px rgba(10,20,35,.95),0 0 2px rgba(10,20,35,.9);white-space:nowrap'
    this.host.appendChild(label)
    this.label = label
  }

  get object3d(): THREE.Group {
    return this.group
  }

  /** 并行加载全部型号低模并建立实例批次 */
  async build(onProgress?: (done: number, total: number) => void): Promise<boolean> {
    if (this.disposed) return false
    const grouped = new Map<string, CatalogItem[]>()
    for (const item of this.items) {
      const key = modelKeyOf(item)
      const list = grouped.get(key)
      if (list) list.push(item)
      else grouped.set(key, [item])
    }
    const keys = [...grouped.keys()]
    const loaded = new Map<string, GeomMat | null>()
    let done = 0
    await Promise.all(keys.map(async (key) => {
      loaded.set(key, await loadModelGeom(key))
      done += 1
      onProgress?.(done, keys.length)
    }))
    if (this.disposed) return false
    const fallback = loaded.get('osp_sat') ?? await loadModelGeom('osp_sat')
    if (this.disposed) return false

    let built = 0
    for (const key of keys) {
      const list = grouped.get(key)
      if (!list?.length) continue
      const geomMat = loaded.get(key) ?? fallback
      if (!geomMat) continue
      const mesh = new THREE.InstancedMesh(geomMat.geom, geomMat.mat, list.length)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.name = `ospTarget_${key}`
      this.group.add(mesh)
      const type = MODEL_COARSE[key] ?? 'payload'
      const box = geomMat.geom.boundingBox
      const size = new THREE.Vector3()
      if (box) box.getSize(size)
      const count = list.length
      this.buckets.push({
        mesh,
        ids: list.map((item) => item.id),
        types: list.map((item) => item.type ?? type),
        spins: null,
        modelDim: Math.max(size.x, size.y, size.z) || MODEL_MAX_DIM,
        anchorPos: new Float32Array(count * 3),
        anchorVel: new Float32Array(count * 3),
        anchorRot: new Float32Array(count * 9),
        anchorTime: 0
      })
      built += 1
    }
    if (!built) return false

    for (const bucket of this.buckets) {
      bucket.spins = this.needsTumble(bucket) ? this.makeTumble(bucket) : null
      this.paintBucket(bucket)
    }
    this.ready = true
    this.sync()
    return true
  }

  /** 以最新 SGP4 结果为锚点，记录位置 / 速度 / 姿态，供逐帧线性推算 */
  sync(): void {
    if (!this.ready || this.disposed) return
    const simNow = this.getSimTime()
    for (const bucket of this.buckets) {
      bucket.anchorTime = simNow
      for (let local = 0; local < bucket.ids.length; local += 1) {
        this.writeAnchor(bucket, local)
      }
      bucket.mesh.instanceMatrix.needsUpdate = true
    }
    this.lastFrameWall = 0
  }

  /** 每帧调用：按锚点速度线性推算所有卫星位置，并刷新选中光圈与标签 */
  updateFrame(camera: THREE.PerspectiveCamera): void {
    if (!this.ready || this.disposed) return
    const nowWall = performance.now()
    if (this.lastFrameWall) this.tumbleClock += (nowWall - this.lastFrameWall) / 1000
    this.lastFrameWall = nowWall
    const simNow = this.getSimTime()
    for (const bucket of this.buckets) {
      const dt = simNow - bucket.anchorTime
      for (let local = 0; local < bucket.ids.length; local += 1) {
        if (!this.visibleTypes[bucket.types[local]] || bucket.ids[local] === this.selectedId) {
          this.zeroInstance(bucket, local)
          continue
        }
        const pi = local * 3
        this.writeMatrix(
          bucket,
          local,
          bucket.anchorPos[pi] + bucket.anchorVel[pi] * dt,
          bucket.anchorPos[pi + 1] + bucket.anchorVel[pi + 1] * dt,
          bucket.anchorPos[pi + 2] + bucket.anchorVel[pi + 2] * dt
        )
      }
      bucket.mesh.instanceMatrix.needsUpdate = true
    }
    this.updateSelectionVisual(camera)
  }

  /** 目标当前推算位置（场景坐标），供相机跟随、标签与拾取使用 */
  currentPosition(id: string): THREE.Vector3 | undefined {
    if (!this.ready) return undefined
    const located = this.locate(id)
    if (!located) return undefined
    const dt = this.getSimTime() - located.bucket.anchorTime
    const pi = located.local * 3
    return new THREE.Vector3(
      located.bucket.anchorPos[pi] + located.bucket.anchorVel[pi] * dt,
      located.bucket.anchorPos[pi + 1] + located.bucket.anchorVel[pi + 1] * dt,
      located.bucket.anchorPos[pi + 2] + located.bucket.anchorVel[pi + 2] * dt
    )
  }

  setTypeVisible(type: CatalogType, visible: boolean): void {
    this.visibleTypes[type] = visible
    this.sync()
  }

  /** 选中目标：显示高亮模型、轨道、呼吸光圈与文字标签 */
  setSelection(
    id?: string,
    name = '',
    orbit?: Array<{ x: number; y: number; z: number }>
  ): void {
    this.clearSelectionVisuals()
    this.selectedId = id
    this.label.textContent = name
    if (!id) {
      this.label.style.display = 'none'
      this.halo.visible = false
      this.sync()
      return
    }
    const located = this.locate(id)
    if (located) {
      const mesh = new THREE.Mesh(located.bucket.mesh.geometry, SELECTION_MATERIAL)
      mesh.frustumCulled = false
      mesh.renderOrder = 5
      this.group.add(mesh)
      this.selectionMesh = mesh
      this.selectedBucket = located.bucket
      this.selectedLocal = located.local
    }
    if (orbit && orbit.length > 1) {
      const positions = new Float32Array(orbit.length * 3)
      for (let index = 0; index < orbit.length; index += 1) {
        positions[index * 3] = orbit[index].x
        positions[index * 3 + 1] = orbit[index].y
        positions[index * 3 + 2] = orbit[index].z
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      // LineLoop 自动把最后一个点连回第一个点，保证轨道闭环
      const line = new THREE.LineLoop(geometry, ORBIT_MATERIAL)
      line.frustumCulled = false
      line.visible = this.orbitVisible
      this.group.add(line)
      this.selectionOrbit = line
    }
    this.sync()
  }

  setOrbitVisible(visible: boolean): void {
    this.orbitVisible = visible
    if (this.selectionOrbit) this.selectionOrbit.visible = visible
  }

  /** 选中轨道采样在惯性系下计算，按格林尼治恒星时整体旋转到地固系（平滑无抖动） */
  setOrbitRotationY(rad: number): void {
    if (this.selectionOrbit) this.selectionOrbit.rotation.y = rad
  }

  highlight(ids: string[]): void {
    this.highlighted.clear()
    for (const id of ids) this.highlighted.add(id)
    for (const bucket of this.buckets) this.paintBucket(bucket)
  }

  /**
   * 屏幕点击拾取：在所有可见目标中找投影最靠近点击位置的一个。
   * 阈值 0.05 NDC（约 40px），屏幕距离接近时优先取离相机更近的目标。
   */
  pick(clientX: number, clientY: number, camera: THREE.PerspectiveCamera, rect: DOMRect): string | undefined {
    if (!this.ready || this.disposed || !rect.width || !rect.height) return undefined
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1
    const threshold = 0.05
    let bestId: string | undefined
    let bestDist = threshold * threshold
    let bestDepth = Infinity
    const camPos = camera.position
    const simNow = this.getSimTime()
    for (const bucket of this.buckets) {
      const dt = simNow - bucket.anchorTime
      for (let local = 0; local < bucket.ids.length; local += 1) {
        const id = bucket.ids[local]
        if (!this.visibleTypes[bucket.types[local]]) continue
        const pi = local * 3
        const px = bucket.anchorPos[pi] + bucket.anchorVel[pi] * dt
        const py = bucket.anchorPos[pi + 1] + bucket.anchorVel[pi + 1] * dt
        const pz = bucket.anchorPos[pi + 2] + bucket.anchorVel[pi + 2] * dt
        if (!px && !py && !pz) continue
        this._pos.set(px, py, pz)
        this._projected.copy(this._pos).project(camera)
        if (this._projected.z < -1 || this._projected.z > 1) continue
        const dx = this._projected.x - nx
        const dy = this._projected.y - ny
        const dist = dx * dx + dy * dy
        if (dist > bestDist) continue
        if (this.isOccluded(camPos, this._pos)) continue
        const depth = this._pos.distanceToSquared(camPos)
        const closer = dist < bestDist - 1e-6
        if (!closer && depth >= bestDepth) continue
        bestDist = dist
        bestDepth = depth
        bestId = id
      }
    }
    return bestId
  }

  dispose(): void {
    this.disposed = true
    for (const bucket of this.buckets) {
      this.group.remove(bucket.mesh)
      bucket.mesh.dispose()
    }
    this.buckets.length = 0
    this.clearSelectionVisuals()
    this.group.remove(this.halo)
    this.halo.material.dispose()
    this.label.parentElement?.removeChild(this.label)
    this.ready = false
  }

  /* ---------------- 内部 ---------------- */

  private locate(id: string): { bucket: Bucket; local: number } | undefined {
    for (const bucket of this.buckets) {
      const local = bucket.ids.indexOf(id)
      if (local >= 0) return { bucket, local }
    }
    return undefined
  }

  private clearSelectionVisuals(): void {
    if (this.selectionMesh) {
      this.group.remove(this.selectionMesh)
      this.selectionMesh = undefined
    }
    if (this.selectionOrbit) {
      this.group.remove(this.selectionOrbit)
      this.selectionOrbit.geometry.dispose()
      this.selectionOrbit = undefined
    }
    this.selectedBucket = undefined
    this.selectedLocal = -1
  }

  /** 呼吸光圈、高亮模型与文字标签：跟随相机投影，背面目标自动隐藏 */
  private updateSelectionVisual(camera: THREE.PerspectiveCamera): void {
    const id = this.selectedId
    const current = id ? this.currentPosition(id) : undefined
    if (!id || !current) {
      this.halo.visible = false
      this.label.style.display = 'none'
      if (this.selectionMesh) this.selectionMesh.visible = false
      return
    }
    this._pos.copy(current)
    const seconds = performance.now() / 1000
    const pulse = 0.5 + 0.5 * Math.sin(seconds * 1.2)
    const modelDim = this.selectedBucket?.modelDim ?? MODEL_MAX_DIM
    const modelWorld = modelDim * 1.5
    const haloSize = modelWorld * 1.75
    const occluded = this.isOccluded(camera.position, this._pos)
    this.halo.position.copy(this._pos)
    this.halo.scale.set(haloSize, haloSize, 1)
    this.halo.material.opacity = 0.35 + 0.5 * pulse
    this.halo.visible = !occluded

    if (this.selectionMesh && this.selectedBucket) {
      const bucket = this.selectedBucket
      const ri = this.selectedLocal * 9
      this._basis.set(
        bucket.anchorRot[ri], bucket.anchorRot[ri + 3], bucket.anchorRot[ri + 6], 0,
        bucket.anchorRot[ri + 1], bucket.anchorRot[ri + 4], bucket.anchorRot[ri + 7], 0,
        bucket.anchorRot[ri + 2], bucket.anchorRot[ri + 5], bucket.anchorRot[ri + 8], 0,
        0, 0, 0, 1
      )
      this._quat.setFromRotationMatrix(this._basis)
      this.selectionMesh.position.copy(this._pos)
      this.selectionMesh.quaternion.copy(this._quat)
      this.selectionMesh.scale.setScalar(modelWorld / modelDim)
      this.selectionMesh.visible = !occluded
    }

    this._projected.copy(this._pos).project(camera)
    const behind = this._projected.z < -1 || this._projected.z > 1
    if (behind || occluded) {
      this.label.style.display = 'none'
      return
    }
    const x = (this._projected.x * 0.5 + 0.5) * this.host.clientWidth
    const y = (-this._projected.y * 0.5 + 0.5) * this.host.clientHeight
    this.label.style.display = 'block'
    this.label.style.left = `${x + 36}px`
    this.label.style.top = `${y - 30}px`
  }

  private needsTumble(bucket: Bucket): boolean {
    return bucket.types.some((type) => type === 'debris' || type === 'rocketBody')
  }

  private makeTumble(bucket: Bucket): Float32Array {
    const out = new Float32Array(bucket.ids.length * 6)
    for (let i = 0; i < bucket.ids.length; i += 1) {
      const seed = i + bucket.ids.length
      for (let axis = 0; axis < 3; axis += 1) {
        out[i * 6 + axis] = 0.25 + (0.85 - 0.25) * hash01(seed + axis * 13)
        out[i * 6 + 3 + axis] = hash01(seed + 71 + axis * 29) * Math.PI * 2
      }
    }
    return out
  }

  private writeAnchor(bucket: Bucket, local: number): void {
    const state = this.getState(bucket.ids[local])
    const pi = local * 3
    const ri = local * 9
    if (!state || (!state.position.x && !state.position.y && !state.position.z)) {
      bucket.anchorPos.fill(0, pi, pi + 3)
      bucket.anchorVel.fill(0, pi, pi + 3)
      this.zeroInstance(bucket, local)
      return
    }
    const px = state.position.x
    const py = state.position.y
    const pz = state.position.z
    bucket.anchorPos[pi] = px
    bucket.anchorPos[pi + 1] = py
    bucket.anchorPos[pi + 2] = pz
    // 速度：km/s → 场景单位/毫秒（1 场景单位 = 6371 km）
    const velScale = 1 / EARTH_RADIUS_M
    bucket.anchorVel[pi] = state.velocity.x * velScale
    bucket.anchorVel[pi + 1] = state.velocity.y * velScale
    bucket.anchorVel[pi + 2] = state.velocity.z * velScale

    this._pos.set(px, py, pz)
    this._up.copy(this._pos)
    if (this._up.lengthSq() > 1e-12) this._up.normalize()
    else this._up.set(0, 1, 0)
    this._vel.set(state.velocity.x, state.velocity.y, state.velocity.z)
    if (this._vel.lengthSq() < 1e-12) this._vel.set(0, 1, 0)
    this._vel.normalize()
    this._originDir.crossVectors(this._vel, this._up)
    if (this._originDir.lengthSq() < 1e-12) {
      this._vel.set(0, 1, 0)
      if (Math.abs(this._up.y) > 0.9) this._vel.set(1, 0, 0)
      this._originDir.crossVectors(this._vel, this._up)
    }
    this._originDir.normalize()
    this._vel.crossVectors(this._up, this._originDir)
    bucket.anchorRot[ri] = this._originDir.x
    bucket.anchorRot[ri + 1] = this._originDir.y
    bucket.anchorRot[ri + 2] = this._originDir.z
    bucket.anchorRot[ri + 3] = this._vel.x
    bucket.anchorRot[ri + 4] = this._vel.y
    bucket.anchorRot[ri + 5] = this._vel.z
    bucket.anchorRot[ri + 6] = this._up.x
    bucket.anchorRot[ri + 7] = this._up.y
    bucket.anchorRot[ri + 8] = this._up.z

    if (!this.visibleTypes[bucket.types[local]] || bucket.ids[local] === this.selectedId) {
      this.zeroInstance(bucket, local)
      return
    }
    this.writeMatrix(bucket, local, px, py, pz)
  }

  private zeroInstance(bucket: Bucket, local: number): void {
    const arr = bucket.mesh.instanceMatrix.array as Float32Array
    const offset = local * 16
    for (let index = 0; index < 16; index += 1) arr[offset + index] = 0
  }

  private writeMatrix(bucket: Bucket, local: number, x: number, y: number, z: number): void {
    const arr = bucket.mesh.instanceMatrix.array as Float32Array
    const offset = local * 16
    const ri = local * 9
    if (bucket.spins) {
      this._pos.set(x, y, z)
      this._basis.set(
        bucket.anchorRot[ri], bucket.anchorRot[ri + 3], bucket.anchorRot[ri + 6], 0,
        bucket.anchorRot[ri + 1], bucket.anchorRot[ri + 4], bucket.anchorRot[ri + 7], 0,
        bucket.anchorRot[ri + 2], bucket.anchorRot[ri + 5], bucket.anchorRot[ri + 8], 0,
        0, 0, 0, 1
      )
      this._quat.setFromRotationMatrix(this._basis)
      const spin = bucket.spins
      const spinOffset = local * 6
      this._euler.set(
        this.tumbleClock * spin[spinOffset] + spin[spinOffset + 3],
        this.tumbleClock * spin[spinOffset + 1] + spin[spinOffset + 4],
        this.tumbleClock * spin[spinOffset + 2] + spin[spinOffset + 5]
      )
      this._quat.multiply(this._tumble.setFromEuler(this._euler))
      this._matrix.compose(this._pos, this._quat, this._one)
      arr.set(this._matrix.elements, offset)
      return
    }
    arr[offset] = bucket.anchorRot[ri]
    arr[offset + 1] = bucket.anchorRot[ri + 1]
    arr[offset + 2] = bucket.anchorRot[ri + 2]
    arr[offset + 3] = 0
    arr[offset + 4] = bucket.anchorRot[ri + 3]
    arr[offset + 5] = bucket.anchorRot[ri + 4]
    arr[offset + 6] = bucket.anchorRot[ri + 5]
    arr[offset + 7] = 0
    arr[offset + 8] = bucket.anchorRot[ri + 6]
    arr[offset + 9] = bucket.anchorRot[ri + 7]
    arr[offset + 10] = bucket.anchorRot[ri + 8]
    arr[offset + 11] = 0
    arr[offset + 12] = x
    arr[offset + 13] = y
    arr[offset + 14] = z
    arr[offset + 15] = 1
  }

  private paintBucket(bucket: Bucket): void {
    for (let local = 0; local < bucket.ids.length; local += 1) {
      const id = bucket.ids[local]
      if (this.highlighted.has(id)) this._color.setHex(HIGHLIGHT_COLOR)
      else this._color.setHex(TYPE_COLOR[bucket.types[local]] ?? TYPE_COLOR.payload)
      bucket.mesh.setColorAt(local, this._color)
    }
    if (bucket.mesh.instanceColor) bucket.mesh.instanceColor.needsUpdate = true
  }

  /** 目标是否被地球遮挡（相机到目标连线是否穿过单位球） */
  private isOccluded(camPos: THREE.Vector3, point: THREE.Vector3): boolean {
    const dx = point.x - camPos.x
    const dy = point.y - camPos.y
    const dz = point.z - camPos.z
    const lengthSq = dx * dx + dy * dy + dz * dz
    if (lengthSq < 1e-12) return false
    const t = -(camPos.x * dx + camPos.y * dy + camPos.z * dz) / lengthSq
    if (t <= 0 || t >= 1) return false
    const cx = camPos.x + dx * t
    const cy = camPos.y + dy * t
    const cz = camPos.z + dz * t
    return cx * cx + cy * cy + cz * cz < 0.998 * 0.998
  }
}
