<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'

const props = defineProps<{
  title?: string | undefined
  breadcrumbs?: BreadcrumbItem[]
}>()

/** On a phone only the current page's crumb shows, with a back button to the one before it. */
const parent = computed(() => {
  const items = props.breadcrumbs ?? []
  return items.length > 1 ? items[items.length - 2] : undefined
})
</script>

<template>
  <UDashboardNavbar v-bind="title !== undefined ? { title } : {}" :ui="{ right: 'gap-1.5' }">
    <template #leading>
      <UDashboardSidebarCollapse />
    </template>
    <template v-if="breadcrumbs?.length" #title>
      <UButton
        v-if="parent?.to"
        :to="parent.to"
        icon="i-lucide-arrow-left"
        color="neutral"
        variant="ghost"
        size="sm"
        class="sm:hidden"
        :aria-label="$t('knit.common.backTo', { page: parent.label ?? '' })"
      />
      <UBreadcrumb
        :items="breadcrumbs"
        class="min-w-0"
        :ui="{ item: 'min-w-0 max-sm:hidden max-sm:last:flex', separator: 'max-sm:hidden', link: 'text-base', linkLabel: 'truncate max-w-48 sm:max-w-80' }"
      />
    </template>
    <template #right>
      <slot name="right" />
      <UTooltip :text="$t('knit.common.toggleColorMode')">
        <UColorModeButton />
      </UTooltip>
    </template>
  </UDashboardNavbar>
</template>
