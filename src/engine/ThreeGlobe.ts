import * as THREE from 'three'
import dayMapUrl from '@/assets/earth/earth-day-8k.webp'
import nightMapUrl from '@/assets/earth/earth-night-4k.webp'
import cloudsMapUrl from '@/assets/earth/earth-clouds-4k.webp'
import normalMapUrl from '@/assets/earth/earth-normal-4k.webp'
import specularMapUrl from '@/assets/earth/earth-specular-2k.webp'

/** 地球着色器（复用旧项目 spacexMoments/globe.ts）：日面 / 夜面灯光 / 云层 / 法线 / 海面高光 / 大气边缘 */
const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vPosW = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D cloudsMap;
  uniform sampler2D normalMap;
  uniform sampler2D specularMap;
  uniform vec3 sunDir;
  uniform float time;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 S = normalize(sunDir);
    vec3 V = normalize(cameraPosition - vPosW);
    float nds = dot(N, S);
    float dayFactor = smoothstep(-0.2, 0.3, nds);
    float lit = clamp(nds, 0.0, 1.0);

    vec2 cloudUv = vec2(fract(vUv.x + time * 0.0011), vUv.y);
    vec3 day = texture2D(dayMap, vUv).rgb;
    vec3 night = texture2D(nightMap, vUv).rgb;
    float cloud = texture2D(cloudsMap, cloudUv).r;
    float ocean = texture2D(specularMap, vUv).r;
    vec3 nm = texture2D(normalMap, vUv).rgb * 2.0 - 1.0;
    float relief = 1.0 + nm.x * 0.22 + nm.y * 0.12;

    vec3 dayCol = day * (0.3 + 0.95 * lit) * mix(1.0, relief, 0.55);
    vec3 nightCol = night * vec3(1.3, 1.14, 0.84) * (1.3 - 0.8 * dayFactor);
    vec3 col = mix(nightCol, dayCol, dayFactor);

    vec3 cloudCol = vec3(1.0, 0.99, 0.97) * (0.1 + 0.95 * lit);
    col = mix(col, cloudCol, clamp(cloud * 0.88, 0.0, 1.0));

    vec3 H = normalize(S + V);
    float spec = pow(max(dot(N, H), 0.0), 72.0) * ocean * (1.0 - cloud * 0.85) * 1.15 * dayFactor;
    col += vec3(0.72, 0.86, 1.0) * spec;

    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col += vec3(0.18, 0.44, 1.0) * rim * (0.28 + 0.72 * clamp(nds + 0.28, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`

const HALO_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vPosW = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 glowColor;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float rim = pow(1.0 - abs(dot(N, V)), 2.6);
    gl_FragColor = vec4(glowColor, rim * 0.62);
  }
`

export interface ThreeGlobe {
  /** 地球整体分组：包含基础地球、进阶地球与大气光晕 */
  group: THREE.Group
  /** 教学第 2 步：球体 + 日面贴图（MeshBasicMaterial） */
  basicEarth: THREE.Mesh
  /** 教学第 3 步：昼夜 / 云层 / 法线 / 海面高光（自定义着色器） */
  advancedEarth: THREE.Mesh
  /** 大气辉光（背面加色球体） */
  halo: THREE.Mesh
  material: THREE.ShaderMaterial
  /** 全部贴图加载完成（失败也 resolve，避免阻塞页面） */
  ready: Promise<void>
  /** 每帧推进云层时间 */
  update(dt: number): void
  setSunDirection(dir: THREE.Vector3): void
  dispose(): void
}

function shaderTexture(): THREE.Texture {
  const texture = new THREE.Texture()
  // 着色器直接在 sRGB 空间混合，避免二次解码偏暗（与旧项目一致）
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.anisotropy = 8
  return texture
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
}

/** 创建 Three.js 地球：基础球体 + 着色器地球 + 大气辉光，全部放在同一个分组里 */
export function createThreeGlobe(radius = 1): ThreeGlobe {
  const group = new THREE.Group()

  const daySlot = shaderTexture()
  const nightSlot = shaderTexture()
  const cloudsSlot = shaderTexture()
  const normalSlot = shaderTexture()
  const specularSlot = shaderTexture()

  // 基础地球单独用 sRGB 贴图，保证 MeshBasicMaterial 颜色正确
  const basicMap = new THREE.Texture()
  basicMap.colorSpace = THREE.SRGBColorSpace
  basicMap.anisotropy = 8
  basicMap.wrapS = THREE.RepeatWrapping

  const material = new THREE.ShaderMaterial({
    uniforms: {
      dayMap: { value: daySlot },
      nightMap: { value: nightSlot },
      cloudsMap: { value: cloudsSlot },
      normalMap: { value: normalSlot },
      specularMap: { value: specularSlot },
      sunDir: { value: new THREE.Vector3(5, 3, 5).normalize() },
      time: { value: 0 }
    },
    vertexShader: EARTH_VERTEX,
    fragmentShader: EARTH_FRAGMENT
  })

  const geometry = new THREE.SphereGeometry(radius, 96, 64)
  const advancedEarth = new THREE.Mesh(geometry, material)
  advancedEarth.name = 'earthAdvanced'
  advancedEarth.visible = false
  group.add(advancedEarth)

  const basicEarth = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 48),
    new THREE.MeshBasicMaterial({ map: basicMap })
  )
  basicEarth.name = 'earthBasic'
  basicEarth.visible = false
  group.add(basicEarth)

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.045, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color(0.24, 0.56, 1.0) } },
      vertexShader: HALO_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false
    })
  )
  halo.name = 'earthHalo'
  halo.visible = false
  group.add(halo)

  const ready = (async () => {
    const slots: Array<[THREE.Texture, string]> = [
      [daySlot, dayMapUrl],
      [nightSlot, nightMapUrl],
      [cloudsSlot, cloudsMapUrl],
      [normalSlot, normalMapUrl],
      [specularSlot, specularMapUrl]
    ]
    // 日面贴图优先加载，其余并行
    const dayImage = await loadImage(dayMapUrl)
    if (dayImage) {
      daySlot.image = dayImage
      daySlot.needsUpdate = true
      basicMap.image = dayImage
      basicMap.needsUpdate = true
    }
    await Promise.all(
      slots.slice(1).map(async ([slot, url]) => {
        const image = await loadImage(url)
        if (image) {
          slot.image = image
          slot.needsUpdate = true
        }
      })
    )
  })()

  return {
    group,
    basicEarth,
    advancedEarth,
    halo,
    material,
    ready,
    update(dt: number) {
      material.uniforms.time.value += dt
    },
    setSunDirection(dir: THREE.Vector3) {
      material.uniforms.sunDir.value.copy(dir)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      basicEarth.geometry.dispose()
      ;(basicEarth.material as THREE.MeshBasicMaterial).dispose()
      halo.geometry.dispose()
      ;(halo.material as THREE.ShaderMaterial).dispose()
      daySlot.dispose()
      nightSlot.dispose()
      cloudsSlot.dispose()
      normalSlot.dispose()
      specularSlot.dispose()
      basicMap.dispose()
    }
  }
}
