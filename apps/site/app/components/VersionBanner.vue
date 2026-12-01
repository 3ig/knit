<script setup lang="ts">
// Above every page of `next` (unreleased main) and of older releases: says so, and links to the same
// page in the latest release's docs.
const route = useRoute()
const { docs } = useRuntimeConfig().public
const latest = computed(() => docs.versions.find(version => version.channel === 'latest')?.label)
const title = computed(() => docs.channel === 'next'
  ? 'Unreleased docs (main branch)'
  : `Docs for Knit ${docs.label}, an older version`)
const latestPage = computed(() => `${docs.latestUrl}${route.path === '/' ? '/' : route.path}`)
</script>

<template>
  <UBanner
    v-if="docs.channel !== 'latest'"
    id="docs-version-banner"
    icon="i-lucide-triangle-alert"
    :color="docs.channel === 'next' ? 'info' : 'warning'"
    :title="title"
    :actions="[{ label: latest ? `Latest: ${latest}` : 'Latest release', to: latestPage, color: 'neutral', variant: 'outline', trailingIcon: 'i-lucide-arrow-right' }]"
  />
</template>
