<script setup lang="ts">
/**
 * Edit-page panel of a post (`panels: [{ component: 'PostComments' }]`): its five latest comments,
 * from the comments' admin list (so the user's comment permissions and scope apply).
 * Gets `row` (the post), `meta` (the post model's metadata) and `refresh`.
 */
import type { AdminListResponse, AdminModelMeta, AdminRow } from '@knit-framework/core/admin/types'

const props = defineProps<{
  row: AdminRow
  meta: AdminModelMeta
  refresh: () => Promise<void>
}>()

const { t, locale } = useI18n()
const postId = computed(() => String(props.row['id']))
const { data, error } = useFetch<AdminListResponse>('/api/_admin/blog_comment', {
  query: { 'f.postId': postId, 'perPage': 5, 'sort': '-createdAt' },
  key: `blog-post-comments-${postId.value}`,
  lazy: true,
})
</script>

<template>
  <!-- Users who may not view comments get a 403 here: the panel then stays empty. -->
  <p v-if="error" class="text-sm text-muted">{{ t('blog.admin.commentsUnavailable') }}</p>
  <div v-else class="space-y-3 text-sm">
    <ul v-if="data?.items.length" class="space-y-2">
      <li v-for="item in data.items" :key="String(item['id'])" class="flex items-start gap-2">
        <UIcon :name="item['approved'] ? 'i-lucide-check' : 'i-lucide-clock'" :class="item['approved'] ? 'text-success' : 'text-warning'" class="mt-0.5 size-3.5 shrink-0" />
        <div class="min-w-0">
          <NuxtLink :to="`/admin/blog_comment/${String(item['id'])}`" class="line-clamp-2 text-highlighted hover:text-primary">{{ item['body'] }}</NuxtLink>
          <NuxtTime :datetime="String(item['createdAt'])" :locale="locale" relative class="text-xs text-muted" />
        </div>
      </li>
    </ul>
    <p v-else class="text-muted">{{ t('blog.noComments') }}</p>
    <ULink v-if="data?.total" :to="`/admin/blog_comment?f.postId=${postId}`" class="text-xs text-muted hover:text-highlighted">
      {{ t('blog.admin.allComments', { count: data.total }) }}
    </ULink>
  </div>
</template>
