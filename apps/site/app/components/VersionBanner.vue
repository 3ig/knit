<script setup lang="ts">
// Above every page of `next` (unreleased main) and of older releases: says so, and links to the same
// page in the latest release's docs.
const route = useRoute()
const { docs } = useRuntimeConfig().public
// The live list (the deployment's versions.json), not the one this build knew: an older version is
// built once and cached, and must still name the newest release after later ones ship.
const { versions } = useDocsVersions()
const latest = computed(() => versions.value.find(version => version.channel === 'latest')?.label)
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
