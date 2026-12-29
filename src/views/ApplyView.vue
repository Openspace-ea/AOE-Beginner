<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useRouter } from 'vue-router'
import { setStep } from '@/stores/aoeStore'

const router = useRouter()

const CHECKS_KEY = 'aoe-beginner-apply-checks'

interface ChecklistItem {
  id: string
  title: string
  desc: string
  tips?: string[]
  links?: { label: string; url: string }[]
}

const items: ChecklistItem[] = [
  {
    id: 'register',
    title: '注册太空地图账号',
    desc: '打开太空地图官网，点击右上角「登录/注册」创建账号。AOE 数据由太空地图（spacemapper.cn）提供，后面的 Token 申请、个人中心都在这个站点里完成。',
    tips: [
      '建议使用常用邮箱注册，审核结果和通知会发到邮箱。',
      '登录后可在个人中心查看「实名认证」入口；部分接口需要完成实名认证后才能申请 Token。'
    ],
    links: [{ label: '打开 spacemapper.cn', url: 'https://spacemapper.cn' }]
  },
  {
    id: 'entry',
    title: '找到「TOKEN 申请」入口',
    desc: '登录后打开「空间物体轨道数据库」页面，或任意一颗卫星的「轨道数据」详情页，页面请求示例旁有「API 文档」和「TOKEN申请」按钮；也可以从帮助中心进入 API 接口文档。',
    tips: [
      '入口位置可能随官网改版变化，找不到时优先看帮助中心 → API 接口文档。',
      '本教程使用的接口是：GET https://spacemapper.cn/cgi/orbital/aoe/list'
    ],
    links: [
      { label: '空间物体轨道数据库', url: 'https://spacemapper.cn/zh-cn/satellite/orbital/search' },
      { label: '帮助中心 / API 文档', url: 'https://spacemapper.cn/help/home/' }
    ]
  },
  {
    id: 'apply',
    title: '提交申请与使用需求',
    desc: '按页面提示填写申请信息：使用场景（个人学习、教学演示、科普项目等）、要调用的接口（AOE 轨道列表 /cgi/orbital/aoe/list）、预计调用频率。提交后等待平台审核。',
    tips: [
      '用途写得具体、真实一些（例如「用于学习卫星轨道数据，个人非商业用途」），更容易通过审核。',
      '官方服务流程：注册账号 → 提交需求 → 审核 → 获取 API 密钥 → 接入服务。'
    ]
  },
  {
    id: 'token',
    title: '复制 API Token（注意别和「API 密钥」混淆）',
    desc: '审核通过后，在个人中心 / 控制台找到你的 API Token 并复制。本教程的「配置并拉取」步骤需要填的就是这个 Token。',
    tips: [
      'API Token 用于接口鉴权（请求头 Authorization: Bearer <Token>），本教程只需要它。',
      '「API 密钥（Secret Key）」是数据订阅推送用于加解密的，和接口鉴权不是一回事，不要填错。',
      'Token 等同于密码：不要发到公开仓库、群聊或截图里。本应用只把它保存在你本机浏览器中。'
    ]
  },
  {
    id: 'verify',
    title: '了解接入方式（可选，提前看懂请求）',
    desc: 'AOE 接口用 GET 请求，把 Token 放在请求头里。下面是最小可用的 curl 示例，下一步在页面里配置后效果相同。',
    tips: [
      'channel=KY 表示 AOE 轨道数据库（本教程使用默认通道）。',
      'format=json 返回 JSON（本应用使用）；也可以传 TLE 获取两行根数格式。',
      '可选参数 catId 指定单个目标，例如 catId=25544 查询国际空间站。'
    ]
  }
]

const checks = reactive<Record<string, boolean>>({})

try {
  const saved = JSON.parse(localStorage.getItem(CHECKS_KEY) || '{}') as Record<string, boolean>
  for (const item of items) checks[item.id] = Boolean(saved[item.id])
} catch {
  // 忽略损坏的本地记录
}

const doneCount = computed(() => items.filter((item) => checks[item.id]).length)
const allDone = computed(() => doneCount.value === items.length)

watch(
  checks,
  () => {
    try {
      localStorage.setItem(CHECKS_KEY, JSON.stringify(checks))
    } catch {
      // 忽略隐私模式下存储不可用
    }
    setStep('account', allDone.value)
  },
  { deep: true }
)

// 初始化时同步一次进度（已全部勾选的情况）
setStep('account', allDone.value)

const curlExample = `curl -H "Authorization: Bearer YOUR_API_TOKEN" \\
  "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json"`

const faqs = [
  {
    q: '申请提交后要等多久？',
    a: '审核时间由太空地图平台决定，官方没有承诺固定时长。建议提交后留意注册邮箱与个人中心的通知；如果较长时间没有结果，可以通过官网提供的联系方式咨询。'
  },
  {
    q: '接口返回「请登录或使用请求码访问」怎么办？',
    a: '这个提示说明请求没有带上有效的鉴权信息。请检查：Token 是否完整复制（不要带多余空格）、请求头是否是 Authorization: Bearer <Token>、Token 是否已通过审核并开通了 AOE 接口权限。'
  },
  {
    q: '提示 401 / 403 怎么办？',
    a: '通常是 Token 无效、过期，或账号还没有对应接口权限。先回到个人中心重新复制 Token，再确认申请是否已通过审核。'
  },
  {
    q: '找不到 Token 申请入口？',
    a: '官网页面会更新改版，入口名称也可能调整。可以从帮助中心（API 接口文档 / FAQ）查找「TOKEN申请」相关说明；仍找不到时，可在官网页面联系平台客服。'
  },
  {
    q: '暂时不想申请，能直接体验后面的步骤吗？',
    a: '可以。项目内置了一份示例快照（约 2.5 万条记录），在「配置并拉取」页点击「加载内置示例快照」即可，表格和 3D 地球都能正常使用。'
  }
]
</script>

<template>
  <div class="page apply">
    <header class="page-head">
      <p class="eyebrow">第一步 · 申请账号与 API Key</p>
      <h1>拿到你的 AOE API Token</h1>
      <p class="lead">
        AOE 轨道数据由「太空地图 spacemapper.cn」提供。个人使用需要先注册账号、提交 Token 申请并通过审核。
        下面是官方流程与逐项操作清单，每完成一项就勾选一项，进度会保存在本机。
      </p>
    </header>

    <section class="flow card">
      <div class="flow-head">
        <h2 class="card-title">官方服务申请流程</h2>
        <span class="badge" :class="allDone ? 'badge-success' : 'badge-accent'">{{ doneCount }} / {{ items.length }} 已完成</span>
      </div>
      <ol class="flow-steps">
        <li :class="{ done: checks.register }">注册账号</li>
        <li :class="{ done: checks.apply }">提交需求</li>
        <li>审核</li>
        <li :class="{ done: checks.token }">获取 API 密钥</li>
        <li :class="{ done: checks.verify }">接入服务</li>
      </ol>
      <div class="flow-bar">
        <span :style="{ width: `${(doneCount / items.length) * 100}%` }" />
      </div>
    </section>

    <section class="checklist">
      <article v-for="(item, index) in items" :key="item.id" class="check-item card" :class="{ checked: checks[item.id] }">
        <label class="check-head">
          <input v-model="checks[item.id]" type="checkbox">
          <span class="check-box" aria-hidden="true">{{ checks[item.id] ? '✓' : index + 1 }}</span>
          <span class="check-title">{{ item.title }}</span>
        </label>
        <div class="check-body">
          <p>{{ item.desc }}</p>

          <div v-if="item.id === 'verify'" class="verify-example">
            <pre class="code-block">{{ curlExample }}</pre>
            <div class="params">
              <div class="param"><code class="inline-code">Authorization</code><span>请求头，格式 <code class="inline-code">Bearer YOUR_API_TOKEN</code></span></div>
              <div class="param"><code class="inline-code">channel</code><span>数据通道：<code class="inline-code">KY</code> = AOE 轨道数据库（默认）</span></div>
              <div class="param"><code class="inline-code">format</code><span>返回格式：<code class="inline-code">json</code>（本应用使用）或 <code class="inline-code">TLE</code></span></div>
              <div class="param"><code class="inline-code">catId</code><span>可选，只查询指定目标，例如 <code class="inline-code">25544</code>（国际空间站）</span></div>
            </div>
          </div>

          <ul v-if="item.tips?.length" class="tips">
            <li v-for="tip in item.tips" :key="tip">{{ tip }}</li>
          </ul>

          <div v-if="item.links?.length" class="links">
            <a v-for="link in item.links" :key="link.url" class="btn btn-sm" :href="link.url" target="_blank" rel="noopener">
              {{ link.label }} ↗
            </a>
          </div>
        </div>
      </article>
    </section>

    <section class="card faq">
      <h2 class="card-title">常见问题</h2>
      <details v-for="faq in faqs" :key="faq.q">
        <summary>{{ faq.q }}</summary>
        <p>{{ faq.a }}</p>
      </details>
      <p class="faq-note">
        官方参考：
        <a href="https://spacemapper.cn/help/faq/1703/" target="_blank" rel="noopener">服务申请流程说明</a>
        ·
        <a href="https://spacemapper.cn/help/helpinfo/1633/" target="_blank" rel="noopener">AOE 数据规范</a>
        ·
        <a href="https://spacemapper.cn/help/home/" target="_blank" rel="noopener">帮助中心</a>
      </p>
    </section>

    <footer class="cta">
      <div>
        <h3>拿到 API Token 了？</h3>
        <p class="dim">下一步把它填进页面，拉取属于你的第一份 AOE 数据。</p>
      </div>
      <div class="cta-actions">
        <button class="btn btn-ghost" type="button" @click="router.push('/table')">先用示例数据体验</button>
        <button class="btn btn-primary" type="button" @click="router.push('/connect')">我已拿到 Token，去配置 →</button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.flow-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.flow-head .card-title {
  margin-bottom: 0;
}

.flow-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 16px 0 12px;
  padding: 0;
  list-style: none;
  counter-reset: flow;
}

.flow-steps li {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 13px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-elev);
  color: var(--text-dim);
  font-size: 13px;
  counter-increment: flow;
}

.flow-steps li::before {
  content: counter(flow);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--bg-panel-2);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
}

.flow-steps li.done {
  border-color: rgba(95, 211, 154, 0.45);
  color: var(--success);
}

.flow-steps li.done::before {
  background: rgba(95, 211, 154, 0.18);
  color: var(--success);
}

.flow-bar {
  height: 4px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--bg-input);
}

.flow-bar span {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--success);
  transition: width 0.25s;
}

.checklist {
  margin-top: 16px;
}

.check-item {
  padding: 18px 22px;
}

.check-item.checked {
  border-color: rgba(95, 211, 154, 0.4);
}

.check-head {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  user-select: none;
}

.check-head input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.check-box {
  display: inline-flex;
  flex: 0 0 28px;
  align-items: center;
  justify-content: center;
  height: 28px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  background: var(--bg-elev);
  color: var(--text-dim);
  font-family: "Cascadia Code", Consolas, monospace;
  font-size: 13px;
  font-weight: 700;
}

.check-head input:focus-visible + .check-box {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.check-item.checked .check-box {
  border-color: rgba(95, 211, 154, 0.55);
  background: rgba(95, 211, 154, 0.16);
  color: var(--success);
}

.check-title {
  font-size: 16px;
  font-weight: 600;
}

.check-item.checked .check-title {
  color: var(--text-dim);
}

.check-body {
  padding-left: 40px;
}

.check-body > p {
  margin-top: 8px;
  color: var(--text-dim);
  font-size: 13.5px;
  line-height: 1.8;
}

.tips {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 10px 0 0;
  padding-left: 18px;
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.75;
}

.links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.verify-example {
  margin-top: 12px;
}

.params {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
}

.param {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  color: var(--text-dim);
  font-size: 12.5px;
}

.faq {
  margin-top: 16px;
}

.faq details {
  border-bottom: 1px solid var(--border);
  padding: 11px 0;
}

.faq details:last-of-type {
  border-bottom: 0;
}

.faq summary {
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.faq details p {
  margin-top: 8px;
  color: var(--text-dim);
  font-size: 13.5px;
  line-height: 1.8;
}

.faq-note {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  font-size: 13px;
}

.cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-top: 20px;
  padding: 20px 22px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--bg-panel-2);
}

.cta h3 {
  font-size: 17px;
  font-weight: 600;
}

.cta p {
  margin-top: 4px;
  font-size: 13px;
}

.cta-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

@media (max-width: 640px) {
  .check-body {
    padding-left: 0;
  }

  .cta-actions {
    width: 100%;
  }

  .cta-actions .btn {
    flex: 1;
  }
}
</style>
