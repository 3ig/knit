<script setup lang="ts">
/**
 * Dashboard card (registerDashboardCard in admin.ts): post and comment counts. `data` is what the
 * card's `data()` returned on the server; `refresh` loads it again.
 */
const props = defineProps<{
  data: { posts: number, published: number, comments: number, pending: number } | null
  refresh: () => Promise<void>
}>()

const { t, n } = useI18n()
const stats = computed(() => [
  { label: t('blog.admin.posts'), value: props.data?.posts ?? 0, hint: t('blog.admin.published', { count: n(props.data?.published ?? 0) }), to: '/admin/blog_post' },
  { label: t('blog.admin.comments'), value: props.data?.comments ?? 0, hint: t('blog.admin.pending', { count: n(props.data?.pending ?? 0) }), to: '/admin/blog_comment?f.approved=false' },
])
</script>

<template>
  <div class="grid grid-cols-2 gap-4">
    <NuxtLink v-for="stat in stats" :key="stat.label" :to="stat.to" class="group rounded-lg p-1 -m-1 hover:bg-elevated/50">
      <p class="text-xs text-muted">{{ stat.label }}</p>
      <p class="text-2xl font-semibold text-highlighted tabular-nums">{{ n(stat.value) }}</p>
      <p class="text-xs text-muted group-hover:text-primary">{{ stat.hint }}</p>
    </NuxtLink>
  </div>
</template>
