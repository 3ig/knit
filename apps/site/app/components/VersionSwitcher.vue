<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

// Switches to the same page in another docs version. The versions are separate builds (other base
// paths), so this navigates the browser instead of the router.
const route = useRoute()
const { current, versions } = useDocsVersions()

const items = computed<DropdownMenuItem[]>(() => versions.value.map(version => ({
  label: version.channel === 'latest' ? `${version.label} (latest)` : version.channel === 'next' ? 'next (unreleased)' : version.label,
  icon: version.channel === current.channel && version.label === current.label ? 'i-lucide-check' : undefined,
  onSelect: () => {
    window.location.assign(versionHref(version, route.fullPath))
  },
})))
</script>

<template>
  <UDropdownMenu v-if="versions.length > 1" :items="items" :content="{ align: 'end' }">
    <UButton
      :label="current.channel === 'next' ? 'next' : `v${current.label}`"
      trailing-icon="i-lucide-chevron-down"
      color="neutral"
      variant="ghost"
      size="sm"
      aria-label="Docs version"
    />
  </UDropdownMenu>
</template>
