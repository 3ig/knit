<script setup lang="ts">
defineProps<{ collapsed?: boolean }>()
const config = useAdminConfig()
</script>

<template>
  <NuxtLink to="/admin" class="flex min-w-0 items-center gap-2.5" :aria-label="config.title">
    <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-inverted shadow-sm">
      <UIcon :name="config.icon" class="size-4.5" />
    </span>
    <span v-if="!collapsed" class="truncate text-sm font-semibold text-highlighted">{{ config.title }}</span>
  </NuxtLink>
</template>
