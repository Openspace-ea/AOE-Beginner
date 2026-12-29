import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { gstime, json2satrec, propagate, type SatRec } from 'satellite.js'
import { createThreeGlobe, type ThreeGlobe } from './ThreeGlobe'
import { ThreeSatelliteLayer, type TargetState } from './ThreeSatelliteLayer'
import { toOmm, type CatalogItem, type CatalogType } from '@/data/catalog'

/** 1 场景单位 = 地球半径（km） */
const EARTH_RADIUS_KM = 6371
const DEFAULT_CAMERA = new THREE.Vector3(0, 1.35, 3.5)
const ORBIT_COLORS: Record<CatalogType, number> = {
  payload: 0x4caf50,
  debris: 0xff4d4f,
  rocketBody: 0xff9800
}

export interface SatelliteRenderProgress {
  stage: 'propagate' | 'models' | 'place' | 'orbits' | 'done'
  label: string
  detail?: string
}

export interface ThreeEarthSceneOptions {
  onSelect?: (id: string | undefined) => void
  onReady?: () => void
}

interface CatalogNode extends TargetState {
  satrec: SatRec
}

interface FocusTween {
  id: string
  start: number
  duration: number
  fromCam: THREE.Vector3
  fromTarget: THREE.Vector3
  offset: THREE.Vector3
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

/** 低精度太阳方向：先算 ECI 赤经赤纬，再用格林尼治恒星时转到地固系，最后换到 Three 场景轴系 */
function sunDirection(date: Date): THREE.Vector3 {
  const jd = date.getTime() / 86400000 + 2440587.5
  const d = jd - 2451545.0
  const g = THREE.MathUtils.degToRad(357.529 + 0.98560028 * d)
  const q = THREE.MathUtils.degToRad(280.459 + 0.98564736 * d)
  const L = q + THREE.MathUtils.degToRad(1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g))
  const e = THREE.MathUtils.degToRad(23.439 - 0.00000036 * d)
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const gmst = gstime(date)
  const lon = ra - gmst
  const x = Math.cos(dec) * Math.cos(lon)
  const y = Math.cos(dec) * Math.sin(lon)
  const z = Math.sin(dec)
  return new THREE.Vector3(x, z, -y).normalize()
}

/**
 * 纯 Three.js 地球场景：
 * - 星空、基础地球（贴图）、进阶地球（昼夜/云层/大气）、太阳方向光照
 * - 卫星图层（实例化模型、SGP4 传播、选中/轨道/跟随/拾取）
 * - 内置教学阶段切换：0 空场景 → 1 星空 → 2 基础地球 → 3 进阶地球
 */
export class ThreeEarthScene {
  readonly ready: Promise<void>
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly globe: ThreeGlobe
  private readonly stars: THREE.Points
  private readonly sunLight: THREE.DirectionalLight
  private readonly resizeObserver: ResizeObserver

  private layer?: ThreeSatelliteLayer
  private orbitGroup?: THREE.Group
  private orbitLines?: THREE.LineSegments
  private orbitMaterial?: THREE.LineBasicMaterial
  private items: CatalogItem[] = []
  private itemMap = new Map<string, CatalogItem>()
  private nodes = new Map<string, CatalogNode>()

  private lessonLevel = 0
  private disposed = false
  private lastTick = 0
  private lastSunUpdate = 0
  private lastPropagationWall = 0
  private lastPropagationSim = -1

  // 模拟时钟：不依赖页面其他时钟，暂停/倍速都从这里换算
  private baseSimMs = Date.now()
  private baseWallMs = performance.now()
  private speed = 1
  private paused = false

  private selectedId?: string
  private orbitVisible = true
  private followId?: string
  private followPrevPos?: THREE.Vector3
  private focusTween?: FocusTween
  private pointerDown = { x: 0, y: 0, time: 0 }
  private selectCallback?: (id: string | undefined) => void

  constructor(
    private readonly container: HTMLElement,
    options: ThreeEarthSceneOptions = {}
  ) {
    this.selectCallback = options.onSelect

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x05070d, 1)
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%'
    container.appendChild(this.renderer.domElement)

    const width = Math.max(container.clientWidth, 1)
    const height = Math.max(container.clientHeight, 1)
    this.renderer.setSize(width, height, false)

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 2000)
    this.camera.position.copy(DEFAULT_CAMERA)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.minDistance = 1.22
    this.controls.maxDistance = 40
    this.controls.rotateSpeed = 0.65
    this.controls.zoomSpeed = 0.8
    this.controls.target.set(0, 0, 0)
    this.controls.update()

    this.scene.background = new THREE.Color(0x05070d)

    // 星空：随机分布在球壳上的点
    this.stars = this.createStars()
    this.stars.visible = false
    this.scene.add(this.stars)

    // 地球（基础版 + 进阶版 + 大气辉光），默认全部隐藏，由教学步骤逐步显示
    this.globe = createThreeGlobe(1)
    this.scene.add(this.globe.group)

    // 卫星光照：环境光 + 与太阳同向的平行光
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.9))
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.5)
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    this.ready = this.globe.ready.then(() => {
      if (!this.disposed) options.onReady?.()
    })

    this.updateSun(true)

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown)
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp)

    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(container)

    this.renderer.setAnimationLoop(this.tick)
  }

  /* ---------------- 教学阶段 ---------------- */

  /** 0 空场景 / 1 星空 / 2 基础地球（贴图） / 3 进阶地球（昼夜云层大气） */
  setLessonStage(level: number): void {
    this.lessonLevel = level
    this.stars.visible = level >= 1
    this.globe.basicEarth.visible = level === 2
    this.globe.advancedEarth.visible = level >= 3
    this.globe.halo.visible = level >= 3
  }

  /* ---------------- 卫星渲染 ---------------- */

  /** 用给定 AOE 数据渲染卫星，返回真正成功渲染的目标列表 */
  async showSatellites(
    items: CatalogItem[],
    onProgress?: (progress: SatelliteRenderProgress) => void
  ): Promise<CatalogItem[]> {
    this.clearSatellites()
    this.setLessonStage(3)
    onProgress?.({ stage: 'propagate', label: '解析轨道根数（SGP4）', detail: `共 ${items.length} 条` })
    await yieldFrame()
    if (this.disposed) return []

    const now = new Date(this.simTimeMs())
    const valid: CatalogItem[] = []
    let parsed = 0
    let lastReport = performance.now()
    for (const item of items) {
      try {
        const satrec = json2satrec(toOmm(item))
        const state = this.propagateState(satrec, now)
        if (state) {
          this.nodes.set(item.id, { satrec, ...state })
          valid.push(item)
        }
      } catch {
        // 单条无效轨道跳过
      }
      parsed += 1
      if (items.length > 2000 && performance.now() - lastReport > 60) {
        lastReport = performance.now()
        onProgress?.({ stage: 'propagate', label: '解析轨道根数（SGP4）', detail: `${parsed} / ${items.length}` })
        await yieldFrame()
        if (this.disposed) return []
      }
    }
    if (!valid.length) throw new Error('选中的记录没有可用的轨道根数，无法用 SGP4 计算位置。')

    this.items = valid
    this.itemMap = new Map(valid.map((item) => [item.id, item]))

    onProgress?.({ stage: 'models', label: '加载卫星 3D 模型', detail: '准备加载模型…' })
    await yieldFrame()
    const layer = new ThreeSatelliteLayer(
      this.container,
      valid,
      (id) => this.nodes.get(id),
      () => this.simTimeMs()
    )
    const built = await layer.build((done, total) => {
      onProgress?.({ stage: 'models', label: '加载卫星 3D 模型', detail: `${done}/${total} 种型号` })
    })
    if (this.disposed) {
      layer.dispose()
      return []
    }
    if (!built) throw new Error('卫星模型加载失败，请检查 assets/models 静态资源是否存在。')
    this.layer = layer
    this.scene.add(layer.object3d)

    onProgress?.({ stage: 'place', label: '放置到地球外', detail: '把地固坐标换算到 Three 场景坐标' })
    await yieldFrame()
    layer.setTypeVisible('payload', true)
    layer.setTypeVisible('debris', true)
    layer.setTypeVisible('rocketBody', true)
    layer.sync()
    this.lastPropagationWall = performance.now()
    this.lastPropagationSim = this.simTimeMs()

    await this.buildOrbits(valid, now, onProgress)
    if (this.disposed) return []

    onProgress?.({ stage: 'done', label: '完成', detail: `${valid.length} 颗卫星已就位` })
    return valid
  }

  /** 清除卫星图层，回到只有地球的状态 */
  clearSatellites(): void {
    this.clearOrbitVisuals()
    if (this.layer) {
      this.scene.remove(this.layer.object3d)
      this.layer.dispose()
      this.layer = undefined
    }
    this.nodes.clear()
    this.itemMap.clear()
    this.items = []
    this.selectedId = undefined
    this.followId = undefined
    this.followPrevPos = undefined
    this.focusTween = undefined
    this.selectCallback?.(undefined)
  }

  /* ---------------- 选中与相机 ---------------- */

  selectObject(id: string): void {
    if (!this.layer || !this.nodes.has(id)) return
    this.selectedId = id
    const item = this.itemMap.get(id)
    // 选中轨道与全量轨道共用同一套闭环椭圆（惯性系采样），随地球自转同步旋转
    this.layer.setSelection(id, item?.name, this.orbitEciPoints(id))
    this.layer.setOrbitVisible(this.orbitVisible)
    this.layer.setOrbitRotationY(-gstime(new Date(this.simTimeMs())))
    this.selectCallback?.(id)

    // 镜头飞近目标：沿径向抬高，并沿当前视角方向留一点切向偏移，形成 3/4 视角
    const pos = this.layer.currentPosition(id)
    if (!pos) return
    const radial = pos.clone().normalize()
    const camDir = this.camera.position.clone().sub(this.controls.target).normalize()
    const tangent = camDir.clone().sub(radial.clone().multiplyScalar(camDir.dot(radial)))
    if (tangent.lengthSq() < 0.01) tangent.set(0, 1, 0)
    tangent.normalize()
    const offset = radial
      .clone()
      .multiplyScalar(0.55)
      .add(tangent.multiplyScalar(0.32))
      .add(new THREE.Vector3(0, 0.1, 0))
    this.focusTween = {
      id,
      start: performance.now(),
      duration: 800,
      fromCam: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      offset
    }
    this.followId = undefined
    this.followPrevPos = undefined
  }

  clearSelection(): void {
    this.layer?.setSelection(undefined)
    this.selectedId = undefined
    this.followId = undefined
    this.followPrevPos = undefined
    this.focusTween = undefined
    this.selectCallback?.(undefined)
  }

  setOrbitVisible(visible: boolean): void {
    this.orbitVisible = visible
    this.layer?.setOrbitVisible(visible)
    if (this.orbitGroup) this.orbitGroup.visible = visible
  }

  setLayerVisible(type: CatalogType, visible: boolean): void {
    this.layer?.setTypeVisible(type, visible)
  }

  resetView(): void {
    this.focusTween = undefined
    this.followId = undefined
    this.followPrevPos = undefined
    this.controls.target.set(0, 0, 0)
    this.camera.position.copy(DEFAULT_CAMERA)
    this.controls.update()
  }

  /* ---------------- 时间控制 ---------------- */

  getSimTime(): number {
    return this.simTimeMs()
  }

  setSpeed(multiplier: number): void {
    this.rebaseClock()
    this.speed = Math.max(0.1, multiplier)
  }

  setPaused(paused: boolean): void {
    this.rebaseClock()
    this.paused = paused
  }

  /* ---------------- 释放 ---------------- */

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown)
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp)
    this.clearOrbitVisuals()
    if (this.layer) {
      this.scene.remove(this.layer.object3d)
      this.layer.dispose()
      this.layer = undefined
    }
    this.controls.dispose()
    this.globe.dispose()
    this.stars.geometry.dispose()
    ;(this.stars.material as THREE.Material).dispose()
    this.renderer.dispose()
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement)
  }

  /* ---------------- 内部 ---------------- */

  private createStars(): THREE.Points {
    const count = 1800
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const color = new THREE.Color()
    for (let i = 0; i < count; i += 1) {
      const u = Math.random() * 2 - 1
      const theta = Math.random() * Math.PI * 2
      const radius = 70 + Math.random() * 90
      const s = Math.sqrt(Math.max(0, 1 - u * u))
      positions[i * 3] = Math.cos(theta) * s * radius
      positions[i * 3 + 1] = u * radius
      positions[i * 3 + 2] = Math.sin(theta) * s * radius
      const warm = Math.random()
      color.setRGB(0.72 + warm * 0.28, 0.78 + warm * 0.18, 0.9 + (1 - warm) * 0.1)
      colors[i * 3] = color.r
      colors[i * 3 + 1] = color.g
      colors[i * 3 + 2] = color.b
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const material = new THREE.PointsMaterial({
      size: 0.34,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    })
    const points = new THREE.Points(geometry, material)
    points.name = 'starfield'
    points.frustumCulled = false
    return points
  }

  private simTimeMs(): number {
    return this.baseSimMs + (this.paused ? 0 : (performance.now() - this.baseWallMs) * this.speed)
  }

  private rebaseClock(): void {
    const current = this.simTimeMs()
    this.baseSimMs = current
    this.baseWallMs = performance.now()
  }

  private handleResize(): void {
    if (this.disposed) return
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private readonly tick = (): void => {
    if (this.disposed) return
    const now = performance.now()
    const dt = this.lastTick ? Math.min(0.05, (now - this.lastTick) / 1000) : 0
    this.lastTick = now
    this.updateSun(false)
    this.globe.update(dt)
    this.updatePropagation()
    this.layer?.updateFrame(this.camera)
    // 轨道在惯性系下固定形状，按当前恒星时整体旋转到地固系：闭环且平滑无抖动
    if (this.orbitGroup || this.selectedId) {
      const rotationY = -gstime(new Date(this.simTimeMs()))
      if (this.orbitGroup) this.orbitGroup.rotation.y = rotationY
      this.layer?.setOrbitRotationY(rotationY)
    }
    this.updateFocus(now)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  private updateSun(force: boolean): void {
    const now = performance.now()
    if (!force && now - this.lastSunUpdate < 500) return
    this.lastSunUpdate = now
    const dir = sunDirection(new Date(this.simTimeMs()))
    this.globe.setSunDirection(dir)
    this.sunLight.position.copy(dir).multiplyScalar(10)
  }

  /** 按倍速自适应间隔，用 SGP4 重新计算全部目标的锚点位置 */
  private updatePropagation(): void {
    if (!this.layer || !this.nodes.size) return
    const simNow = this.simTimeMs()
    if (this.paused && simNow === this.lastPropagationSim) return
    const wallNow = performance.now()
    const interval = Math.min(4000, Math.max(300, 4000 / Math.max(1, this.speed)))
    if (wallNow - this.lastPropagationWall < interval) return
    this.lastPropagationWall = wallNow
    this.lastPropagationSim = simNow
    const date = new Date(simNow)
    for (const node of this.nodes.values()) {
      const state = this.propagateState(node.satrec, date)
      if (!state) continue
      node.position = state.position
      node.velocity = state.velocity
    }
    this.layer.sync()
  }

  /** ECI（km）→ 地固 ECEF（km）→ Three 场景（Y 轴朝上，1 单位 = 6371 km） */
  private propagateState(satrec: SatRec, date: Date): TargetState | undefined {
    const result = propagate(satrec, date)
    const p = result?.position
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return undefined
    const gmst = gstime(date)
    const cos = Math.cos(gmst)
    const sin = Math.sin(gmst)
    const ex = p.x * cos + p.y * sin
    const ey = -p.x * sin + p.y * cos
    const ez = p.z
    const v = result?.velocity
    let vx = 0
    let vy = 0
    let vz = 0
    if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
      const vex = v.x * cos + v.y * sin
      const vey = -v.x * sin + v.y * cos
      const vez = v.z
      vx = vex
      vy = vez
      vz = -vey
    }
    return {
      position: { x: ex / EARTH_RADIUS_KM, y: ez / EARTH_RADIUS_KM, z: -ey / EARTH_RADIUS_KM },
      velocity: { x: vx, y: vy, z: vz }
    }
  }

  /** 清除全部轨道线并释放显存 */
  private clearOrbitVisuals(): void {
    if (this.orbitGroup) {
      this.scene.remove(this.orbitGroup)
      this.orbitGroup = undefined
    }
    if (this.orbitLines) {
      this.orbitLines.geometry.dispose()
      this.orbitLines = undefined
    }
    if (this.orbitMaterial) {
      this.orbitMaterial.dispose()
      this.orbitMaterial = undefined
    }
  }

  /**
   * 由 SGP4 此刻的 ECI 位置/速度反推轨道六根数，解析生成一条完整闭合椭圆。
   * 采样区间是一个整周期 0..2π（首尾同一点），再按格林尼治恒星时整体旋转到地固系，
   * 因此轨道始终闭环、不会出现首尾缺口或逐帧重采样造成的抖动。
   */
  private keplerOrbitPoints(satrec: SatRec, date: Date, samples: number): Float32Array | null {
    const result = propagate(satrec, date)
    const r = result?.position
    const v = result?.velocity
    if (
      !r ||
      !v ||
      !Number.isFinite(r.x) ||
      !Number.isFinite(r.y) ||
      !Number.isFinite(r.z) ||
      !Number.isFinite(v.x) ||
      !Number.isFinite(v.y) ||
      !Number.isFinite(v.z)
    ) {
      return null
    }
    const MU = 398600.4418
    const rMag = Math.hypot(r.x, r.y, r.z)
    if (!Number.isFinite(rMag) || rMag <= 0) return null
    const v2 = v.x * v.x + v.y * v.y + v.z * v.z
    const invA = 2 / rMag - v2 / MU
    if (!Number.isFinite(invA) || invA <= 0) return null
    const a = 1 / invA

    // 角动量 h = r × v，偏心率矢量 e = ((v² - μ/r) r - (r·v) v) / μ
    const hx = r.y * v.z - r.z * v.y
    const hy = r.z * v.x - r.x * v.z
    const hz = r.x * v.y - r.y * v.x
    const hMag = Math.hypot(hx, hy, hz)
    if (!Number.isFinite(hMag) || hMag < 1e-9) return null
    const rv = r.x * v.x + r.y * v.y + r.z * v.z
    const k = v2 - MU / rMag
    const ex = (k * r.x - rv * v.x) / MU
    const ey = (k * r.y - rv * v.y) / MU
    const ez = (k * r.z - rv * v.z) / MU
    const e = Math.hypot(ex, ey, ez)
    if (!Number.isFinite(e) || e >= 0.98) return null

    // 轨道倾角 i、升交点赤经 Ω、近地点幅角 ω
    const inc = Math.acos(Math.min(1, Math.max(-1, hz / hMag)))
    const nx = -hy
    const ny = hx
    const nMag = Math.hypot(nx, ny)
    const raan = nMag > 1e-9 ? Math.atan2(ny, nx) : 0
    let argPerigee = 0
    if (nMag > 1e-9 && e > 1e-7) {
      const cosW = Math.min(1, Math.max(-1, (nx * ex + ny * ey) / (nMag * e)))
      argPerigee = Math.acos(cosW)
      if (ez < 0) argPerigee = Math.PI * 2 - argPerigee
    }

    const cosO = Math.cos(raan)
    const sinO = Math.sin(raan)
    const cosI = Math.cos(inc)
    const sinI = Math.sin(inc)
    const cosW = Math.cos(argPerigee)
    const sinW = Math.sin(argPerigee)
    // 近焦点坐标系基向量 P、Q 在 ECI 下的分量
    const Px = cosO * cosW - sinO * sinW * cosI
    const Py = sinO * cosW + cosO * sinW * cosI
    const Pz = sinW * sinI
    const Qx = -cosO * sinW - sinO * cosW * cosI
    const Qy = -sinO * sinW + cosO * cosW * cosI
    const Qz = cosW * sinI
    const b = a * Math.sqrt(1 - e * e)

    const out = new Float32Array(samples * 3)
    for (let index = 0; index < samples; index += 1) {
      const E = (index / samples) * Math.PI * 2
      const xp = a * (Math.cos(E) - e)
      const yp = b * Math.sin(E)
      const ix = xp * Px + yp * Qx
      const iy = xp * Py + yp * Qy
      const iz = xp * Pz + yp * Qz
      // ECI（km）→ 惯性系场景坐标：x, z, -y；每帧按 -gmst 旋转到地固系
      out[index * 3] = ix / EARTH_RADIUS_KM
      out[index * 3 + 1] = iz / EARTH_RADIUS_KM
      out[index * 3 + 2] = -iy / EARTH_RADIUS_KM
    }
    return out
  }

  /** 单颗卫星的闭环轨道采样（惯性系场景坐标，供选中高亮使用） */
  private orbitEciPoints(id: string): Array<{ x: number; y: number; z: number }> {
    const node = this.nodes.get(id)
    if (!node) return []
    const points = this.keplerOrbitPoints(node.satrec, new Date(this.simTimeMs()), 128)
    if (!points) return []
    const out: Array<{ x: number; y: number; z: number }> = []
    for (let index = 0; index < points.length; index += 3) {
      out.push({ x: points[index], y: points[index + 1], z: points[index + 2] })
    }
    return out
  }

  /** 为全部已渲染卫星批量生成闭环轨道，合并进一个 LineSegments（按类型着色） */
  private async buildOrbits(
    items: CatalogItem[],
    date: Date,
    onProgress?: (progress: SatelliteRenderProgress) => void
  ): Promise<void> {
    this.clearOrbitVisuals()
    const count = items.length
    if (!count) return
    // 目标越多每条轨道采样越少，控制显存与顶点数
    const samples = count > 2000 ? 24 : count > 300 ? 64 : 96
    const dense = count > 2000
    const positions = new Float32Array(count * samples * 2 * 3)
    const colors = new Float32Array(count * samples * 2 * 3)
    const color = new THREE.Color()
    let offset = 0
    let done = 0
    let lastReport = performance.now()
    onProgress?.({ stage: 'orbits', label: '绘制卫星闭合轨道', detail: `0 / ${count}` })

    for (const item of items) {
      const node = this.nodes.get(item.id)
      if (node) {
        const pts = this.keplerOrbitPoints(node.satrec, date, samples)
        if (pts) {
          color.setHex(ORBIT_COLORS[item.type])
          for (let k = 0; k < samples; k += 1) {
            const a = k * 3
            const b = ((k + 1) % samples) * 3 // 最后一段连回第 0 点，闭环
            positions[offset] = pts[a]
            positions[offset + 1] = pts[a + 1]
            positions[offset + 2] = pts[a + 2]
            positions[offset + 3] = pts[b]
            positions[offset + 4] = pts[b + 1]
            positions[offset + 5] = pts[b + 2]
            colors[offset] = color.r
            colors[offset + 1] = color.g
            colors[offset + 2] = color.b
            colors[offset + 3] = color.r
            colors[offset + 4] = color.g
            colors[offset + 5] = color.b
            offset += 6
          }
        }
      }
      done += 1
      if (performance.now() - lastReport > 70) {
        lastReport = performance.now()
        onProgress?.({ stage: 'orbits', label: '绘制卫星闭合轨道', detail: `${done} / ${count}` })
        await yieldFrame()
        if (this.disposed) return
      }
    }
    if (offset === 0) return

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, offset), 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors.subarray(0, offset), 3))
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      // 目标极多时改用普通混合并降低不透明度，避免叠加发光过曝
      opacity: dense ? 0.1 : 0.36,
      blending: dense ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false
    })
    const lines = new THREE.LineSegments(geometry, material)
    lines.name = 'satelliteOrbits'
    lines.frustumCulled = false
    const group = new THREE.Group()
    group.name = 'satelliteOrbitGroup'
    group.add(lines)
    group.rotation.y = -gstime(date)
    group.visible = this.orbitVisible
    this.scene.add(group)
    this.orbitGroup = group
    this.orbitLines = lines
    this.orbitMaterial = material
  }

  /** 镜头飞近选中目标，随后持续跟随（用户仍可拖拽环绕、滚轮缩放） */
  private updateFocus(now: number): void {
    if (!this.layer || !this.selectedId) return
    const pos = this.layer.currentPosition(this.selectedId)
    if (!pos) return
    if (this.focusTween) {
      const tween = this.focusTween
      const t = Math.min(1, (now - tween.start) / tween.duration)
      const eased = t * t * (3 - 2 * t)
      const desiredCam = pos.clone().add(tween.offset)
      this.camera.position.lerpVectors(tween.fromCam, desiredCam, eased)
      this.controls.target.lerpVectors(tween.fromTarget, pos, eased)
      if (t >= 1) {
        this.focusTween = undefined
        this.followId = tween.id
        this.followPrevPos = pos.clone()
      }
      return
    }
    if (this.followId) {
      const prev = this.followPrevPos ?? pos
      const delta = pos.clone().sub(prev)
      this.camera.position.add(delta)
      this.controls.target.add(delta)
      this.followPrevPos = pos.clone()
    }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    this.pointerDown = { x: event.clientX, y: event.clientY, time: performance.now() }
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.layer) return
    const down = this.pointerDown
    this.pointerDown = { x: 0, y: 0, time: 0 }
    if (!down.time || performance.now() - down.time > 600) return
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    const id = this.layer.pick(event.clientX, event.clientY, this.camera, rect)
    if (id) this.selectObject(id)
  }
}
