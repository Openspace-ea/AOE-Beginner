<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { HeroModelScene } from '@/engine/HeroModelScene'
import { aoeState } from '@/stores/aoeStore'

const router = useRouter()

const hasToken = computed(() => Boolean(aoeState.config.token))

/* ---- 首页 Hero 区的 Jason-2 卫星 3D 展示 ---- */
const heroHost = ref<HTMLElement | null>(null)
const heroError = ref('')
let heroScene: HeroModelScene | undefined

onMounted(() => {
  if (!heroHost.value) return
  try {
    heroScene = new HeroModelScene(heroHost.value, {
      onError: (message) => {
        heroError.value = message
      }
    })
  } catch (cause) {
    console.error('[aoe] hero model init failed', cause)
    heroError.value = cause instanceof Error ? cause.message : String(cause)
  }
})

onBeforeUnmount(() => {
  heroScene?.dispose()
  heroScene = undefined
})

const steps = computed(() => [
  {
    index: '01',
    title: '申请账号，拿到 API Key',
    desc: '跟着清单完成太空地图账号注册、提交 Token 申请，并区分容易混淆的「API Token」与「API 密钥」。',
    action: '去申请 →',
    to: '/apply',
    done: aoeState.progress.account
  },
  {
    index: '02',
    title: '配置 API Key，拉取 AOE 数据',
    desc: '粘贴 Token，一键拉取 AOE 轨道列表。没有 Token 也可以先用内置示例快照体验后面的步骤。',
    action: '去配置 →',
    to: '/connect',
    done: aoeState.progress.token || aoeState.progress.fetched
  },
  {
    index: '03',
    title: '用表格读懂每个字段',
    desc: '分页浏览上万条轨道记录，点击任意字段查看中文解释、单位、原始字段名和读懂它的要点。',
    action: '看表格 →',
    to: '/table',
    done: aoeState.progress.table
  },
  {
    index: '04',
    title: '在 3D 地球上把卫星画出来',
    desc: '先用 Three.js 一步步渲染地球（星空、地表、昼夜云层大气），再选择 AOE 数据，把卫星放到地球外并点选查看。',
    action: '打开 3D 地球 →',
    to: '/earth',
    done: aoeState.progress.earth
  }
])
</script>

<template>
  <div class="page home">
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">AOE Beginner · 卫星轨道数据入门</p>
        <h1>从拿到 AOE 卫星轨道数据开始</h1>
        <p class="lead">
          这是一份写给「从未接触过卫星数据」的人的动手教程：先申请账号和 API Key，
          再把 AOE 数据拉下来用表格看懂每个字段，最后用 3D 地球把卫星渲染在太空里。
        </p>
        <div class="hero-actions">
          <button class="btn btn-primary" type="button" @click="router.push('/apply')">从第一步开始</button>
          <button class="btn" type="button" @click="router.push('/table')">先用示例数据看看</button>
        </div>
        <div class="hero-status">
          <span class="badge" :class="hasToken ? 'badge-success' : ''">
            {{ hasToken ? '已保存 API Key' : '尚未配置 API Key' }}
          </span>
          <span class="badge" :class="aoeState.dataset ? 'badge-success' : ''">
            {{ aoeState.dataset ? `已加载 ${aoeState.dataset.summary.total.toLocaleString()} 条数据` : '尚未加载数据' }}
          </span>
        </div>
      </div>

      <div class="hero-orbit" aria-hidden="true">
        <div ref="heroHost" class="hero-model" aria-label="Jason-2 卫星 3D 模型" />
        <p v-if="heroError" class="hero-model-error">3D 模型加载失败</p>
      </div>
    </section>

    <section class="steps-grid">
      <article v-for="step in steps" :key="step.index" class="step-card" :class="{ done: step.done }">
        <div class="step-top">
          <span class="step-index">{{ step.index }}</span>
          <span v-if="step.done" class="badge badge-success">已完成</span>
        </div>
        <h3>{{ step.title }}</h3>
        <p>{{ step.desc }}</p>
        <button class="step-link" type="button" @click="router.push(step.to)">{{ step.action }}</button>
      </article>
    </section>

    <section class="card explain">
      <h2 class="card-title">先弄明白：AOE 数据到底是什么？</h2>
      <p>
        <strong>AOE（ADS Orbital Elements）</strong>是太空地图（spacemapper.cn）发布的太空目标轨道元素集。
        你可以把它理解为一张「太空物体登记表」：<strong>每一个空间目标占一行</strong>，
        记录它的编号、名称、类型，以及描述轨道的一组数字——历元、倾角、偏心率、平运动、升交点赤经等。
      </p>
      <p>
        这些数字叫<strong>轨道根数</strong>。把它们交给轨道传播算法（本应用使用 SGP4），
        就能算出卫星在任意时刻的位置和速度——3D 地球上的卫星就是这样「算出来再画出来」的。
      </p>
      <ul class="explain-points">
        <li><strong>数据从哪来：</strong>太空地图 AOE 接口 <code class="inline-code">GET /cgi/orbital/aoe/list</code>，用 API Token 鉴权。</li>
        <li><strong>数据长什么样：</strong>一次拉取通常有上万条记录，每条对应一颗卫星、一块碎片或一枚火箭残骸。</li>
        <li><strong>需要什么基础：</strong>不需要懂轨道力学，本教程会在表格页逐个解释字段含义。</li>
      </ul>
      <p class="explain-links">
        官方参考：
        <a href="https://spacemapper.cn" target="_blank" rel="noopener">太空地图官网</a>
        ·
        <a href="https://spacemapper.cn/help/helpinfo/1633/" target="_blank" rel="noopener">AOE 数据规范</a>
        ·
        <a href="https://spacemapper.cn/help/home/" target="_blank" rel="noopener">帮助中心</a>
      </p>
    </section>
  </div>
</template>

<style scoped>
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 32px;
  align-items: center;
  padding: 14px 0 30px;
}

.hero-copy h1 {
  margin: 0 0 12px;
  font-size: 34px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.01em;
}

.hero-copy .lead {
  max-width: 620px;
  color: var(--text-dim);
  font-size: 15px;
  line-height: 1.8;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}

.hero-status {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}

.hero-orbit {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 280px;
}

.hero-model {
  width: 100%;
  height: 300px;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.hero-model:active {
  cursor: grabbing;
}

.hero-model-error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 12.5px;
}

.steps-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.step-card {
  display: flex;
  flex-direction: column;
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-panel);
}

.step-card.done {
  border-color: rgba(95, 211, 154, 0.4);
}

.step-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.step-index {
  color: var(--accent);
  font-family: "Cascadia Code", Consolas, monospace;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.step-card h3 {
  margin-bottom: 8px;
  font-size: 17px;
  font-weight: 600;
}

.step-card p {
  flex: 1;
  color: var(--text-dim);
  font-size: 13.5px;
  line-height: 1.75;
}

.step-link {
  align-self: flex-start;
  margin-top: 14px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font-size: 13.5px;
  font-weight: 600;
}

.step-link:hover {
  text-decoration: underline;
}

.explain {
  margin-top: 16px;
}

.explain p {
  color: var(--text-dim);
  font-size: 14px;
  line-height: 1.85;
}

.explain p + p {
  margin-top: 10px;
}

.explain strong {
  color: var(--text);
}

.explain-points {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 14px 0 0;
  padding-left: 18px;
  color: var(--text-dim);
  font-size: 13.5px;
  line-height: 1.75;
}

.explain-links {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  font-size: 13px;
}

@media (max-width: 900px) {
  .hero {
    grid-template-columns: 1fr;
    gap: 10px;
    padding-top: 4px;
  }

  .hero-copy h1 {
    font-size: 26px;
  }

  .hero-orbit {
    display: none;
  }

  .steps-grid {
    grid-template-columns: 1fr;
  }
}
</style>
