<script setup lang="ts">
import type { post } from '../../../server/database/schema'

/**
 * Route-level opt-out: only this page skips server-side rendering. The rest of /blog stays
 * server-rendered. (Equivalent to `routeRules: { '/blog/stats': { ssr: false } }`.)
 */
defineRouteRules({ ssr: false })

const { t } = useI18n()
useHead({ title: () => t('blog.stats.title') })

const posts = useResource<typeof post>('posts').list({ perPage: 100, key: 'blog-stats' })
const words = computed(() => posts.items.value.reduce((sum, p) => sum + String(p.body ?? '').split(/\s+/).filter(Boolean).length, 0))
// Read from the browser: something the server could not know.
const readingSpeed = ref(Number(localStorage.getItem('knit:wpm')) || 230)
watch(readingSpeed, v => localStorage.setItem('knit:wpm', String(v)))
</script>

<template>
  <UContainer class="space-y-6 py-12">
    <UButton to="/blog" icon="i-lucide-arrow-left" color="neutral" variant="link" :label="t('blog.allPosts')" class="px-0" />
    <h1 class="text-3xl font-bold text-highlighted">
      {{ t('blog.stats.title') }}
    </h1>
    <p class="text-muted" data-testid="stats-summary">
      {{ t('blog.stats.summary', { posts: posts.total.value, words, minutes: Math.max(1, Math.round(words / readingSpeed)) }) }}
    </p>
    <UFormField :label="t('blog.stats.speed')" :help="t('blog.stats.speedHelp')">
      <UInputNumber v-model="readingSpeed" :min="50" :max="1000" :step="10" />
    </UFormField>
  </UContainer>
</template>
