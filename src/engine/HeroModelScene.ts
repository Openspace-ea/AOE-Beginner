import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

function assetUrl(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href
}

/** 镜头自动环绕角速度（弧度/秒），转一圈约 90 秒；换算成 OrbitControls 的 autoRotateSpeed */
const ORBIT_SPEED = 0.07
const AUTO_ROTATE_SPEED = (ORBIT_SPEED * 60) / (Math.PI * 2)
/** 初始镜头方位角与俯仰角（弧度） */
const INITIAL_AZIMUTH = 0.6
const ELEVATION = 0.32
/** 模型归一化后的最大边长（场景单位） */
const MODEL_MAX_DIM = 3.12

export interface HeroModelSceneOptions {
  onError?: (message: string) => void
}

/**
 * 首页 Hero 区的 Jason-2 卫星 3D 展示：
 * 透明背景叠加在页面上，模型居中归一化，镜头缓慢自动环绕；
 * 支持鼠标拖拽旋转、滚轮缩放（OrbitControls）。
 */
export class HeroModelScene {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly resizeObserver: ResizeObserver
  private readonly dracoLoader: DRACOLoader

  private disposed = false
  private interacted = false
  private fitDist = 5
  private modelRadius = 1.3

  constructor(
    private readonly container: HTMLElement,
    options: HeroModelSceneOptions = {}
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%'
    container.appendChild(this.renderer.domElement)

    const width = Math.max(container.clientWidth, 1)
    const height = Math.max(container.clientHeight, 1)
    this.renderer.setSize(width, height, false)
    this.camera = new THREE.PerspectiveCamera(32, width / height, 0.01, 100)

    // 灯光：环境光打底，主光与冷色轮廓光勾出卫星金属细节
    this.scene.add(new THREE.AmbientLight(0xbfd4ff, 0.85))
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.8)
    keyLight.position.set(4, 5, 6)
    this.scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x6fb7ff, 2.4)
    rimLight.position.set(-5, -2, -4)
    this.scene.add(rimLight)
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.7)
    fillLight.position.set(-4, 3, 4)
    this.scene.add(fillLight)

    this.dracoLoader = new DRACOLoader()
    this.dracoLoader.setDecoderPath(assetUrl('assets/draco/'))

    // 轨道控制：拖拽旋转、滚轮缩放、镜头缓慢自动环绕
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 0, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.rotateSpeed = 0.85
    this.controls.zoomSpeed = 0.8
    this.controls.autoRotate = true
    this.controls.autoRotateSpeed = AUTO_ROTATE_SPEED
    this.controls.minPolarAngle = 0.15
    this.controls.maxPolarAngle = Math.PI - 0.15
    this.controls.addEventListener('start', () => {
      this.interacted = true
    })

    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(container)

    this.applyFitDistance()
    this.renderer.setAnimationLoop(this.tick)
    void this.loadModel(options)
  }

  private async loadModel(options: HeroModelSceneOptions): Promise<void> {
    try {
      const loader = new GLTFLoader()
      loader.setDRACOLoader(this.dracoLoader)
      const gltf = await loader.loadAsync(assetUrl('assets/models/jason2.glb'))
      if (this.disposed) {
        this.disposeObject(gltf.scene)
        return
      }
      const model = gltf.scene
      model.updateWorldMatrix(true, true)

      // 按包围盒居中并归一化尺寸，保证不同导出比例下都能完整入镜
      const box = new THREE.Box3().setFromObject(model)
      const size = box.getSize(new THREE.Vector3())
      const center = box.getCenter(new THREE.Vector3())
      const maxDim = Math.max(size.x, size.y, size.z) || 1
      model.position.sub(center)

      const holder = new THREE.Group()
      holder.add(model)
      holder.scale.setScalar(MODEL_MAX_DIM / maxDim)
      this.scene.add(holder)

      this.modelRadius = (MODEL_MAX_DIM / 2) * Math.SQRT2 * 0.82
      this.applyFitDistance()
    } catch (cause) {
      if (!this.disposed) {
        options.onError?.(cause instanceof Error ? cause.message : String(cause))
      }
    }
  }

  /** 根据画布宽高比计算合适的镜头距离与缩放范围；用户未手动操作前自动适配 */
  private applyFitDistance(): void {
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2)
    const tan = Math.tan(halfFov)
    const aspect = Math.min(1, this.camera.aspect)
    this.fitDist = Math.max(3.4, (this.modelRadius * 1.12) / (tan * aspect))
    this.controls.minDistance = this.modelRadius * 1.15
    this.controls.maxDistance = this.fitDist * 2.4
    if (!this.interacted) {
      const cosElevation = Math.cos(ELEVATION)
      this.camera.position.set(
        this.fitDist * cosElevation * Math.sin(INITIAL_AZIMUTH),
        this.fitDist * Math.sin(ELEVATION),
        this.fitDist * cosElevation * Math.cos(INITIAL_AZIMUTH)
      )
      this.controls.update()
    }
  }

  private handleResize(): void {
    if (this.disposed) return
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.applyFitDistance()
  }

  private readonly tick = (): void => {
    if (this.disposed) return
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  private disposeObject(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.geometry?.dispose()
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of materials) {
        if (!material) continue
        for (const value of Object.values(material)) {
          if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose()
        }
        material.dispose()
      }
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.resizeObserver.disconnect()
    this.controls.dispose()
    for (const child of this.scene.children) this.disposeObject(child)
    this.dracoLoader.dispose()
    this.renderer.dispose()
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement)
  }
}
