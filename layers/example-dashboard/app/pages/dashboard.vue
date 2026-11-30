<script setup lang="ts">
// Type-only: the dashboard reads the blog's public `posts` resource.
import type { post } from '../../../example-blog/server/database/schema'

/**
 * Rendered in the browser only: this layer sets `knit: { spa: true }`, so the server sends an
 * empty shell and Vue renders here. Browser-only APIs are safe to use directly.
 */
const { t, locale } = useI18n()
useHead({ title: () => t('dashboard.title') })

const posts = useResource<typeof post>('posts').list({ perPage: 100, key: 'dashboard-posts' })

const browser = reactive({
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  online: navigator.onLine,
  viewport: `${window.innerWidth} × ${window.innerHeight}`,
})
const update = () => {
  browser.online = navigator.onLine
  browser.viewport = `${window.innerWidth} × ${window.innerHeight}`
}
onMounted(() => {
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
  window.addEventListener('resize', update)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', update)
  window.removeEventListener('offline', update)
  window.removeEventListener('resize', update)
})

const latest = computed(() => posts.items.value[0])
</script>

<template>
  <UContainer class="space-y-8 py-12">
    <div class="space-y-2">
      <UBadge color="primary" variant="subtle" icon="i-lucide-monitor-smartphone" :label="t('dashboard.badge')" />
      <h1 class="text-3xl font-bold text-highlighted">
        {{ t('dashboard.title') }}
      </h1>
      <p class="text-muted">
        {{ t('dashboard.intro') }}
      </p>
    </div>

    <div class="grid gap-4 sm:grid-cols-3">
      <UCard>
        <p class="text-sm text-muted">{{ t('dashboard.published') }}</p>
        <p class="text-3xl font-semibold text-highlighted" data-testid="post-count">{{ posts.total.value }}</p>
      </UCard>
      <UCard>
        <p class="text-sm text-muted">{{ t('dashboard.latest') }}</p>
        <p class="truncate font-medium text-highlighted">{{ latest?.title ?? '—' }}</p>
      </UCard>
      <UCard>
        <p class="text-sm text-muted">{{ t('dashboard.browser') }}</p>
        <p class="font-medium text-highlighted">{{ browser.timeZone }}</p>
        <p class="text-sm text-muted">
          {{ browser.viewport }} · {{ browser.online ? t('dashboard.online') : t('dashboard.offline') }} · {{ locale }}
        </p>
      </UCard>
    </div>
  </UContainer>
</template>
