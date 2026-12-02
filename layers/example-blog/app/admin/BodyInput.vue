<script setup lang="ts">
/**
 * Custom admin widget for a post's body (`widgets: { body: { component: 'BodyInput' } }`):
 * a textarea with a live word count and reading time. Gets `v-model`, `field` and `disabled`.
 */
import type { AdminFieldMeta } from '@knit-framework/core/admin/types'

defineProps<{
  field: AdminFieldMeta
  disabled?: boolean
}>()
const model = defineModel<unknown>()

const { t, n } = useI18n()
const text = computed<string>({
  get: () => (typeof model.value === 'string' ? model.value : ''),
  set: (value) => { model.value = value },
})
const words = computed(() => text.value.split(/\s+/).filter(Boolean).length)
</script>

<template>
  <div class="space-y-1">
    <UTextarea v-model="text" :disabled="disabled" :rows="10" autoresize class="w-full" />
    <p class="text-xs text-muted tabular-nums">
      {{ t('blog.admin.wordCount', { words: n(words), minutes: n(Math.max(1, Math.round(words / 230))) }) }}
    </p>
  </div>
</template>
