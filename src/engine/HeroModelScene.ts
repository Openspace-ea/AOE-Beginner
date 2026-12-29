import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

function assetUrl(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href
}

/** 镜头绕模型缓慢环绕的角速度（弧度/秒），转一圈约 90 秒 */
const ORBIT_SPEED = 0.07
/** 镜头俯仰角（弧度） */
const ELEVATION = 0.32
/** 模型归一化后的最大边长（场景单位） */
const MODEL_MAX_DIM = 3.12

export interface HeroModelSceneOptions {
  onError?: (message: string) => void
}

/**
 * 首页 Hero 区的 Jason-2 卫星 3D 展示：
 * 透明背景叠加在页面上，模型居中归一化，镜头缓慢环绕转动。
 */
export class HeroModelScene {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly resizeObserver: ResizeObserver
  private readonly dracoLoader: DRACOLoader

  private disposed = false
  private lastTick = 0
  private azimuth = 0.6
  private distance = 5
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

    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(container)

    this.updateCamera()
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
      this.fitDistance()
    } catch (cause) {
      if (!this.disposed) {
        options.onError?.(cause instanceof Error ? cause.message : String(cause))
      }
    }
  }

  /** 根据画布宽高比计算合适的镜头距离，保证模型完整可见 */
  private fitDistance(): void {
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2)
    const tan = Math.tan(halfFov)
    const aspect = Math.min(1, this.camera.aspect)
    this.distance = Math.max(3.4, (this.modelRadius * 1.12) / (tan * aspect))
    this.updateCamera()
  }

  private updateCamera(): void {
    const cosElevation = Math.cos(ELEVATION)
    this.camera.position.set(
      this.distance * cosElevation * Math.sin(this.azimuth),
      this.distance * Math.sin(ELEVATION),
      this.distance * cosElevation * Math.cos(this.azimuth)
    )
    this.camera.lookAt(0, 0, 0)
  }

  private handleResize(): void {
    if (this.disposed) return
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.fitDistance()
  }

  private readonly tick = (): void => {
    if (this.disposed) return
    const now = performance.now()
    const dt = this.lastTick ? Math.min(0.05, (now - this.lastTick) / 1000) : 0
    this.lastTick = now
    // 镜头绕模型匀速缓慢环绕
    this.azimuth += dt * ORBIT_SPEED
    this.updateCamera()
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
    for (const child of this.scene.children) this.disposeObject(child)
    this.dracoLoader.dispose()
    this.renderer.dispose()
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement)
  }
}
