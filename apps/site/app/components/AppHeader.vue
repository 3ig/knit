<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const route = useRoute()
const { data: guides } = await useGuides()
const navigation = inject(navigationKey)

/** Header links that are guides themselves; each appears with its file. */
const has = (slug: string): boolean => guides.value.some(guide => guide.slug === slug)
const own = (path: string): boolean => route.path === path || route.path.startsWith(`${path}/`)

const items = computed<NavigationMenuItem[]>(() => [
  { label: 'Docs', to: '/docs', active: route.path.startsWith('/docs') && !own('/docs/roadmap') && !own('/docs/reference') },
  ...(has('reference') ? [{ label: 'Reference', to: '/docs/reference', active: own('/docs/reference') }] : []),
  { label: 'Changelog', to: '/changelog' },
  ...(has('roadmap') ? [{ label: 'Roadmap', to: '/docs/roadmap' }] : []),
  { label: 'GitHub', to: GITHUB_URL, target: '_blank' },
])
</script>

<template>
  <UHeader to="/" title="Knit">
    <template #title>
      <AppLogo />
    </template>

    <UNavigationMenu :items="items" variant="link" />

    <template #right>
      <VersionSwitcher />
      <UContentSearchButton :collapsed="false" class="hidden lg:flex w-52" />
      <UContentSearchButton class="lg:hidden" />
      <UColorModeButton />
    </template>

    <template #body>
      <UNavigationMenu :items="items" orientation="vertical" class="-mx-2.5" />
      <USeparator class="my-4" />
      <UContentNavigation v-if="navigation" :navigation="navigation" highlight />
    </template>
  </UHeader>
</template>
