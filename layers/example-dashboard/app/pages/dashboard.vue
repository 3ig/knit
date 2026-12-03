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

// A list that grows: five posts now, five more per click. It pages by cursor, so the server counts nothing.
const recent = useResource<typeof post>('posts').infinite({ perPage: 5, key: 'dashboard-recent' })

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

    <UCard data-testid="recent-posts">
      <template #header>
        <h2 class="font-semibold text-highlighted">{{ t('dashboard.recent') }}</h2>
      </template>
      <ul class="divide-y divide-default">
        <li v-for="item in recent.items.value" :key="item.id" class="flex items-center justify-between gap-3 py-2">
          <ULink :to="`/blog/${item.slug}`" class="min-w-0 truncate font-medium">{{ item.title }}</ULink>
          <NuxtTime v-if="item.publishedAt" :datetime="item.publishedAt" :locale="locale" date-style="medium" class="shrink-0 text-sm text-muted" />
        </li>
      </ul>
      <p v-if="!recent.items.value.length" class="text-sm text-muted">—</p>
      <template v-if="recent.hasMore.value" #footer>
        <UButton :label="t('dashboard.loadMore')" icon="i-lucide-chevrons-down" color="neutral" variant="subtle" :loading="recent.loadingMore.value" data-testid="load-more" @click="recent.loadMore()" />
      </template>
    </UCard>
  </UContainer>
</template>
