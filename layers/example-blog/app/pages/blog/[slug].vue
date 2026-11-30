<script setup lang="ts">
const route = useRoute()
const slug = computed(() => String(route.params.slug))
const { data: post, error } = await useFetch(() => `/api/blog/posts/${encodeURIComponent(slug.value)}`)
if (error.value) throw createError({ statusCode: error.value.statusCode ?? 404, statusMessage: 'Post not found', fatal: true })
useHead({ title: () => post.value?.title ?? '' })
</script>

<template>
  <UContainer class="max-w-3xl space-y-4 py-12">
    <ULink to="/" class="text-sm text-muted hover:text-highlighted">← Home</ULink>
    <article v-if="post" class="space-y-4">
      <header class="space-y-1">
        <h1 class="text-3xl font-bold text-highlighted">{{ post.title }}</h1>
        <p class="text-sm text-muted">
          <NuxtTime v-if="post.publishedAt" :datetime="post.publishedAt" date-style="long" />
          <template v-if="post.category"> · {{ post.category.name }}</template>
        </p>
      </header>
      <p class="whitespace-pre-line text-default">{{ post.body }}</p>
    </article>
  </UContainer>
</template>
