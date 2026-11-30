<script setup lang="ts">
import { fileUrl } from '#framework/files-types'

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const { data: post, error } = await useFetch(() => `/api/blog/posts/${slug.value}`)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Post not found', fatal: true })

useHead({ title: () => post.value?.title ?? 'Post' })
</script>

<template>
  <UContainer v-if="post" class="space-y-6 py-12">
    <UButton to="/blog" icon="i-lucide-arrow-left" color="neutral" variant="link" label="All posts" class="px-0" />
    <article class="space-y-4">
      <img
        v-if="post.cover"
        :src="fileUrl(post.cover)"
        :alt="post.title"
        class="aspect-[2/1] w-full rounded-lg object-cover"
      >
      <h1 class="text-3xl font-bold text-highlighted">
        {{ post.title }}
      </h1>
      <p class="text-sm text-muted">
        <span v-if="post.publishedAt">{{ naturalday(post.publishedAt) }}</span>
        <span v-if="post.author"> · {{ post.author.name }}</span>
        <span v-if="post.category"> · {{ post.category.name }}</span>
      </p>
      <p class="whitespace-pre-line text-default">
        {{ post.body }}
      </p>
    </article>
  </UContainer>
</template>
