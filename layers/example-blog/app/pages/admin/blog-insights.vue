<script setup lang="ts">
/**
 * A custom admin page, linked in the sidebar by `registerAdminPage({ path: 'blog-insights' })` in
 * admin.ts. The admin layout signs users in; the data endpoint checks `blog.view_post`.
 */
definePageMeta({ layout: 'admin' })

const { t, n } = useI18n()
const { breadcrumbs } = useAdminPage()

const { data, error } = await useFetch('/api/blog/insights')
const maxComments = computed(() => Math.max(1, ...(data.value?.topPosts ?? []).map(p => p.comments)))
</script>

<template>
  <UDashboardPanel id="blog-insights">
    <template #header>
      <AdminNavbar :breadcrumbs="breadcrumbs" />
    </template>

    <template #body>
      <div class="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-2">
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="t('blog.admin.insightsFailed')" class="lg:col-span-2" />

        <UCard :ui="{ header: 'py-3 sm:px-5', body: 'sm:p-5' }">
          <template #header>
            <h2 class="text-sm font-semibold text-highlighted">{{ t('blog.admin.mostCommented') }}</h2>
          </template>
          <ul v-if="data?.topPosts.length" class="space-y-3">
            <li v-for="item in data.topPosts" :key="item.id" class="space-y-1">
              <div class="flex items-baseline justify-between gap-3 text-sm">
                <NuxtLink :to="`/admin/blog_post/${item.id}`" class="truncate text-highlighted hover:text-primary">{{ item.title }}</NuxtLink>
                <span class="shrink-0 text-muted tabular-nums">{{ n(item.comments) }}</span>
              </div>
              <UProgress :model-value="item.comments" :max="maxComments" size="xs" />
            </li>
          </ul>
          <p v-else class="text-sm text-muted">{{ t('blog.admin.noPosts') }}</p>
        </UCard>

        <UCard :ui="{ header: 'py-3 sm:px-5', body: 'p-0 sm:p-0' }">
          <template #header>
            <h2 class="text-sm font-semibold text-highlighted">{{ t('blog.admin.postsPerCategory') }}</h2>
          </template>
          <ul v-if="data?.categories.length" class="divide-y divide-default">
            <li v-for="item in data.categories" :key="item.id" class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
              <NuxtLink :to="`/admin/blog_post?f.categoryId=${item.id}`" class="truncate text-highlighted hover:text-primary">{{ item.name }}</NuxtLink>
              <UBadge color="neutral" variant="subtle" :label="n(item.posts)" />
            </li>
          </ul>
          <p v-else class="px-4 py-3 text-sm text-muted sm:px-5">{{ t('blog.admin.noCategories') }}</p>
        </UCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
