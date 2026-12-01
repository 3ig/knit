<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const route = useRoute()
const { data: guides } = await useGuides()
const navigation = inject(navigationKey)

const items = computed<NavigationMenuItem[]>(() => [
  { label: 'Docs', to: '/docs', active: route.path.startsWith('/docs') && !route.path.startsWith('/docs/roadmap') },
  { label: 'Changelog', to: '/changelog' },
  // The roadmap is a guide (docs/roadmap.md); the link appears with the file.
  ...(guides.value.some(guide => guide.slug === 'roadmap') ? [{ label: 'Roadmap', to: '/docs/roadmap' }] : []),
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
