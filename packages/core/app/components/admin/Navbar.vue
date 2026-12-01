<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'

defineProps<{
  title?: string | undefined
  breadcrumbs?: BreadcrumbItem[]
}>()
</script>

<template>
  <UDashboardNavbar v-bind="title !== undefined ? { title } : {}" :ui="{ right: 'gap-1.5' }">
    <template #leading>
      <UDashboardSidebarCollapse />
    </template>
    <template v-if="breadcrumbs?.length" #title>
      <UBreadcrumb :items="breadcrumbs" :ui="{ item: 'min-w-0', link: 'text-base', linkLabel: 'truncate max-w-48 sm:max-w-80' }" />
    </template>
    <template #right>
      <slot name="right" />
      <UTooltip :text="$t('knit.common.toggleColorMode')">
        <UColorModeButton />
      </UTooltip>
    </template>
  </UDashboardNavbar>
</template>
