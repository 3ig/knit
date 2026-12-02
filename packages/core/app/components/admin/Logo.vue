<script setup lang="ts">
defineProps<{ collapsed?: boolean }>()
const config = useAdminConfig()
</script>

<template>
  <NuxtLink to="/admin" class="flex min-w-0 items-center gap-2.5" :aria-label="config.title">
    <!-- `knit.admin.logo`: an image per color mode (CSS picks one, so SSR and hydration agree). -->
    <template v-if="config.logo">
      <img :src="config.logo.light" alt="" class="h-8 w-auto max-w-32 shrink-0 object-contain dark:hidden">
      <img :src="config.logo.dark" alt="" class="hidden h-8 w-auto max-w-32 shrink-0 object-contain dark:block">
    </template>
    <span v-else class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-inverted shadow-sm">
      <UIcon :name="config.icon" class="size-4.5" />
    </span>
    <span v-if="!collapsed" class="truncate text-sm font-semibold text-highlighted">{{ config.title }}</span>
  </NuxtLink>
</template>
