<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { aoeState } from '@/stores/aoeStore'

const route = useRoute()

interface NavItem {
  path: string
  label: string
  done?: boolean
}

const navItems = computed<NavItem[]>(() => {
  const progress = aoeState.progress
  // 后面的步骤完成后，前面的步骤视为已完成，保证顶部标签状态连续一致
  const earthDone = progress.earth
  const tableDone = progress.table || earthDone
  const connectDone = progress.token || progress.fetched || Boolean(aoeState.dataset) || tableDone
  const applyDone = progress.account || connectDone
  return [
    { path: '/', label: '概览' },
    { path: '/apply', label: '申请 API Key', done: applyDone },
    { path: '/connect', label: '配置并拉取', done: connectDone },
    { path: '/table', label: '表格读字段', done: tableDone },
    { path: '/earth', label: '3D 看卫星', done: earthDone }
  ]
})

function isActive(path: string): boolean {
  return route.path === path
}
</script>

<template>
  <div class="app">
    <header class="app-header">
      <router-link to="/" class="brand">
        <span class="brand-text">
          <strong>AOE Beginner</strong>
          <small>卫星轨道数据入门</small>
        </span>
      </router-link>

      <nav class="nav" aria-label="步骤导航">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{ active: isActive(item.path), done: item.done }"
        >
          <span v-if="item.done" class="nav-check" aria-label="已完成">✓</span>
          {{ item.label }}
        </router-link>
      </nav>
    </header>

    <main class="app-main">
      <router-view />
    </main>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.app-header {
  position: relative;
  z-index: 50;
  display: flex;
  flex: 0 0 var(--header-h);
  align-items: center;
  gap: 22px;
  height: var(--header-h);
  padding: 0 22px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-elev);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text);
  text-decoration: none;
}

.brand:hover {
  text-decoration: none;
}

.brand-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  line-height: 1.2;
}

.brand-text strong {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.brand-text small {
  color: var(--text-muted);
  font-size: 11px;
}

.nav {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
}

.nav-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--text-dim);
  font-size: 13px;
  white-space: nowrap;
  text-decoration: none;
}

.nav-item:hover {
  color: var(--text);
  text-decoration: none;
}

.nav-item.active {
  border-color: var(--border-strong);
  background: var(--bg-panel-2);
  color: var(--text);
}

.nav-item.done {
  color: var(--success);
}

.nav-item.active.done {
  color: var(--success);
}

.nav-check {
  font-size: 11px;
  font-weight: 700;
}

.app-main {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

@media (max-width: 960px) {
  .app-header {
    gap: 10px;
    padding: 0 12px;
  }

  .brand-text small {
    display: none;
  }
}

@media (max-width: 640px) {
  .brand-text {
    display: none;
  }

  .nav-item {
    padding: 6px 8px;
    font-size: 12px;
  }
}
</style>
