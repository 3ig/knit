<script setup lang="ts">
import type { AdminFieldMeta } from '#knit/admin-types'
import { fileUrl, isStoredFile } from '#knit/files-types'

const props = defineProps<{
  field: AdminFieldMeta
  value: unknown
  /** Display label for relation values. */
  relationLabel?: string | undefined
}>()

const text = computed(() => {
  const v = props.value
  if (v === null || v === undefined || v === '') return ''
  if (props.field.widget === 'json') return JSON.stringify(v)
  return String(v)
})
</script>

<template>
  <!-- A custom widget's cell component (`widgets: { field: { component, cell? } }`). -->
  <AdminExtension
    v-if="field.cellComponent"
    :name="field.cellComponent.name"
    :value="value"
    :field="field"
    v-bind="field.cellComponent.props ?? {}"
  />
  <span v-else-if="value === null || value === undefined || value === ''" class="text-dimmed">—</span>
  <UBadge
    v-else-if="field.widget === 'boolean'"
    :color="value ? 'success' : 'neutral'"
    variant="subtle"
    :icon="value ? 'i-lucide-check' : 'i-lucide-x'"
    :label="value ? $t('knit.common.yes') : $t('knit.common.no')"
  />
  <NuxtTime
    v-else-if="field.widget === 'datetime'"
    :datetime="String(value)"
    :locale="$i18n.locale"
    date-style="medium"
    time-style="short"
  />
  <NuxtTime v-else-if="field.widget === 'date'" :datetime="String(value)" :locale="$i18n.locale" date-style="medium" />
  <ULink
    v-else-if="field.widget === 'file' && isStoredFile(value)"
    :to="fileUrl(value)"
    target="_blank"
    class="inline-flex max-w-xs items-center gap-1 text-primary hover:underline"
  >
    <UIcon name="i-lucide-paperclip" class="size-3.5 shrink-0" />
    <span class="truncate">{{ value.name }}</span>
  </ULink>
  <ULink
    v-else-if="(field.widget === 'relation' || field.widget === 'rawId') && field.relation?.model"
    :to="`/admin/${field.relation.model}/${encodeURIComponent(String(value))}`"
    class="text-primary hover:underline"
  >
    {{ relationLabel ?? text }}
  </ULink>
  <span v-else class="block max-w-xs truncate" :title="text">{{ text }}</span>
</template>
