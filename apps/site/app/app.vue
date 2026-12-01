<script setup lang="ts">
import type { ContentNavigationItem } from '@nuxt/content'

const { data: guides } = await useGuides()

/** The guides' sidebar, also used by the search palette. */
const navigation = computed<ContentNavigationItem[]>(() => groupGuides(guides.value).map(group => ({
  title: group.title,
  icon: group.icon,
  path: group.items[0]?.path ?? '/docs',
  children: group.items.map(guide => ({ title: guide.title, path: guide.path })),
})))
provide(navigationKey, navigation)

const { data: files } = useLazyAsyncData('search-sections', () => queryCollectionSearchSections('docs'), { server: false })

const searchLinks = [
  { label: 'Documentation', icon: 'i-lucide-book-open', to: '/docs' },
  { label: 'Getting started', icon: 'i-lucide-rocket', to: '/docs/getting-started' },
  { label: 'Changelog', icon: 'i-lucide-history', to: '/changelog' },
  { label: 'GitHub', icon: 'i-simple-icons-github', to: GITHUB_URL, target: '_blank' },
]
</script>

<template>
  <UApp>
    <NuxtLoadingIndicator color="var(--ui-primary)" />
    <AppHeader />
    <UMain>
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </UMain>
    <AppFooter />
    <ClientOnly>
      <LazyUContentSearch :files="files" :navigation="navigation" :links="searchLinks" :fuse="{ resultLimit: 30 }" />
    </ClientOnly>
  </UApp>
</template>
