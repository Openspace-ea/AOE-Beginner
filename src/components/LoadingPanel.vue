<script setup lang="ts">
defineProps<{
  title?: string
  steps: { label: string; detail?: string; status: 'pending' | 'active' | 'done' | 'error' }[]
  elapsedMs?: number
}>()
</script>

<template>
  <div class="loading-panel">
    <div class="loading-head">
      <span class="loading-title">
        <span v-if="steps.some((s) => s.status === 'active')" class="spinner" />
        {{ title || '处理进度' }}
      </span>
      <span v-if="elapsedMs !== undefined" class="loading-elapsed">已用时 {{ (elapsedMs / 1000).toFixed(1) }} 秒</span>
    </div>
    <ol class="loading-steps">
      <li v-for="(step, index) in steps" :key="index" class="loading-step" :class="step.status">
        <span class="step-icon" aria-hidden="true">
          <template v-if="step.status === 'done'">✓</template>
          <template v-else-if="step.status === 'error'">!</template>
          <template v-else-if="step.status === 'active'"><span class="spinner" /></template>
          <template v-else>·</template>
        </span>
        <span class="step-body">
          <span class="step-label">{{ step.label }}</span>
          <span v-if="step.detail" class="step-detail">{{ step.detail }}</span>
        </span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.loading-panel {
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-elev);
}

.loading-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.loading-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.loading-elapsed {
  color: var(--text-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.loading-steps {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.loading-step {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: var(--text-muted);
  font-size: 13px;
}

.loading-step.active {
  color: var(--text);
}

.loading-step.done {
  color: var(--text-dim);
}

.loading-step.error {
  color: var(--danger);
}

.step-icon {
  display: inline-flex;
  flex: 0 0 16px;
  align-items: center;
  justify-content: center;
  height: 20px;
  font-size: 12px;
  font-weight: 700;
}

.loading-step.done .step-icon {
  color: var(--success);
}

.loading-step.active .step-icon {
  color: var(--accent);
}

.step-icon .spinner {
  width: 11px;
  height: 11px;
}

.step-body {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  min-width: 0;
}

.step-detail {
  color: var(--text-muted);
  font-size: 12px;
  word-break: break-all;
}
</style>
