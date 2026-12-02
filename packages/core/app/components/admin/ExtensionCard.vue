<script setup lang="ts">
/**
 * An `app/admin/` component (dashboard card, edit-page panel) in a titled card; without a title the
 * component renders its own frame. Attributes go to the component.
 */
defineOptions({ inheritAttrs: false })

defineProps<{
  /** Component name without the `Admin` prefix. */
  name: string
  /** Card heading. */
  title?: string | undefined
}>()
</script>

<template>
  <UCard v-if="title" class="h-full" :ui="{ header: 'py-3 sm:px-5', body: 'sm:p-5' }">
    <template #header>
      <h2 class="text-sm font-semibold text-highlighted">{{ title }}</h2>
    </template>
    <AdminExtension :name="name" v-bind="$attrs" />
  </UCard>
  <AdminExtension v-else :name="name" v-bind="$attrs" />
</template>
