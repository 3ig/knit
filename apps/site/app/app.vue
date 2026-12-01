<script setup lang="ts">
import type { ContentNavigationItem } from '@nuxt/content'
import type { GuideLink } from '~/composables/useGuides'

const { data: guides } = await useGuides()

/** A guide's sidebar entry; a section's pages are its children. */
function navItem(guide: GuideLink): ContentNavigationItem {
  const pages = sectionPages(guides.value, guide.slug)
  return pages.length
    ? { title: guide.title, path: guide.path, children: [{ title: 'Overview', path: guide.path }, ...pages.map(navItem)] }
    : { title: guide.title, path: guide.path }
}

/** The guides' sidebar, also used by the search palette. */
const navigation = computed<ContentNavigationItem[]>(() => groupGuides(guides.value).map(group => ({
  title: group.title,
  icon: group.icon,
  path: group.items[0]?.path ?? '/docs',
  children: group.items.map(navItem),
})))
provide(navigationKey, navigation)

const { data: sections } = useLazyAsyncData('search-sections', () => queryCollectionSearchSections('docs'), { server: false })
/** Content lowercases paths; the pages live at the file's own case (`/docs/errors/KNIT_E1203`). */
const files = computed(() => {
  const real = new Map(guides.value.map(guide => [guide.path.toLowerCase(), guide.path]))
  const fix = (id: string): string => {
    const [path = '', hash] = id.split('#')
    const fixed = real.get(path.toLowerCase()) ?? path
    return hash === undefined ? fixed : `${fixed}#${hash}`
  }
  return sections.value?.map(section => ({ ...section, id: fix(section.id) }))
})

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
