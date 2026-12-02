<script setup lang="ts">
/** List cell of the posts' computed "comments" column: approved and pending counts, linking to the comments. */
const props = defineProps<{
  value: { approved: number, pending: number } | null
  row: Record<string, unknown>
}>()

const { t, n } = useI18n()
const to = computed(() => `/admin/blog_comment?f.postId=${encodeURIComponent(String(props.row['id']))}`)
</script>

<template>
  <span v-if="!value" class="text-dimmed">—</span>
  <NuxtLink v-else :to="to" class="inline-flex items-center gap-1.5" :aria-label="t('blog.admin.commentCounts', { approved: n(value.approved), pending: n(value.pending) })">
    <UBadge color="neutral" variant="subtle" icon="i-lucide-message-square" :label="n(value.approved)" />
    <UBadge v-if="value.pending" color="warning" variant="subtle" icon="i-lucide-clock" :label="n(value.pending)" />
  </NuxtLink>
</template>
