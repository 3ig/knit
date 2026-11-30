<script setup lang="ts">
const { data: posts } = await useFetch('/api/blog/posts')
const { loggedIn, fetchSession } = useAuth()
const { t } = useI18n()
await fetchSession()

useHead({
  title: () => t('blog.title'),
  link: [
    { rel: 'alternate', type: 'application/rss+xml', title: t('blog.feed', { format: 'RSS' }), href: '/blog/feed.xml' },
    { rel: 'alternate', type: 'application/atom+xml', title: t('blog.feed', { format: 'Atom' }), href: '/blog/atom.xml' },
  ],
})

const counting = ref<number | null>(null)
async function countWords(postId: number): Promise<void> {
  counting.value = postId
  try {
    await $fetch('/api/blog/word-count', { method: 'POST', body: { postId } })
  }
  finally {
    counting.value = null
    // The handler called flash(); show it now instead of on the next page.
    useFlash().check()
  }
}
</script>

<template>
  <UContainer class="space-y-6 py-12">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-3xl font-bold text-highlighted">
        {{ t('blog.title') }}
      </h1>
      <div class="flex gap-2">
        <UButton to="/blog/feed.xml" external target="_blank" icon="i-lucide-rss" color="neutral" variant="outline" label="RSS" />
        <UButton to="/blog/atom.xml" external target="_blank" icon="i-lucide-rss" color="neutral" variant="outline" label="Atom" />
      </div>
    </div>

    <p v-if="!posts?.length" class="text-muted">
      {{ t('blog.empty') }}
    </p>

    <UCard v-for="post in posts" :key="post.id">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <ULink :to="`/blog/${post.slug}`" class="text-lg font-semibold text-highlighted">
            {{ post.title }}
          </ULink>
          <p class="text-sm text-muted">
            <span v-if="post.publishedAt">{{ naturalday(post.publishedAt) }}</span>
            <span v-if="post.author"> · {{ post.author.name }}</span>
            <span v-if="post.category"> · {{ post.category.name }}</span>
          </p>
          <p class="text-sm text-toned">
            {{ truncatewords(post.body, 30) }}
          </p>
        </div>
        <UButton
          v-if="loggedIn"
          icon="i-lucide-hash"
          size="sm"
          color="neutral"
          variant="soft"
          :label="t('blog.countWords')"
          :loading="counting === post.id"
          @click="countWords(post.id)"
        />
      </div>
    </UCard>
  </UContainer>
</template>
