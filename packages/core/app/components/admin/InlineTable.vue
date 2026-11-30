<script setup lang="ts">
import type { AdminInlineFormRow, AdminInlineMeta } from '#framework/admin-types'

/** Django `TabularInline`: child rows edited on the parent's change form. */
const props = defineProps<{
  inline: AdminInlineMeta
  disabled?: boolean
}>()
const rows = defineModel<AdminInlineFormRow[]>({ required: true })

let counter = 0
function blankRow(): AdminInlineFormRow {
  counter += 1
  return {
    key: `new-${Date.now()}-${counter}`,
    values: Object.fromEntries(props.inline.fields.map(f => [f.key, adminToFormValue(f, undefined)])),
    deleted: false,
  }
}

function addRow(): void {
  rows.value = [...rows.value, blankRow()]
}

function toggleRemove(row: AdminInlineFormRow): void {
  if (row.pk === undefined) rows.value = rows.value.filter(r => r.key !== row.key)
  else row.deleted = !row.deleted
}

const activeCount = computed(() => rows.value.filter(r => r.pk !== undefined && !r.deleted).length)
const childPath = (row: AdminInlineFormRow): string | undefined =>
  props.inline.model && row.pk !== undefined ? `/admin/${props.inline.model}/${encodeURIComponent(String(row.pk))}` : undefined
</script>

<template>
  <UCard :ui="{ header: 'flex items-center justify-between gap-3 py-3 sm:px-6', body: 'p-0 sm:p-0' }">
    <template #header>
      <div>
        <h2 class="text-sm font-semibold text-highlighted">{{ inline.label }}</h2>
        <p class="text-xs text-muted">{{ activeCount }} saved · changes are saved with the form</p>
      </div>
      <UButton
        v-if="!disabled"
        type="button"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        size="sm"
        :label="`Add row`"
        @click="addRow"
      />
    </template>

    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b border-default bg-elevated/50 text-left">
            <th v-for="field in inline.fields" :key="field.key" class="px-3 py-2 font-semibold text-toned">
              {{ field.label }}<span v-if="field.required" class="text-error"> *</span>
            </th>
            <th class="sticky right-0 w-20 bg-elevated px-3 py-2"><span class="sr-only">Row actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, index) in rows"
            :key="row.key"
            class="border-b border-default align-top last:border-b-0"
            :class="row.deleted ? 'bg-error/5 opacity-60' : ''"
          >
            <td v-for="field in inline.fields" :key="field.key" class="px-3 py-2" :class="field.widget === 'boolean' ? 'w-24' : 'min-w-40'">
              <UFormField :name="`inlines.${inline.name}.${index}.${field.key}`" :ui="{ error: 'text-xs' }">
                <AdminFieldInput v-model="row.values[field.key]" :field="field" :disabled="disabled || row.deleted" />
              </UFormField>
            </td>
            <td class="sticky right-0 bg-default px-3 py-2">
              <div class="flex items-center justify-end gap-1">
                <UTooltip v-if="childPath(row)" text="Open">
                  <UButton :to="childPath(row)" icon="i-lucide-arrow-up-right" color="neutral" variant="ghost" size="sm" aria-label="Open row" />
                </UTooltip>
                <UTooltip v-if="!disabled" :text="row.deleted ? 'Undo delete' : row.pk === undefined ? 'Remove' : 'Delete on save'">
                  <UButton
                    type="button"
                    :icon="row.deleted ? 'i-lucide-undo-2' : 'i-lucide-trash-2'"
                    :color="row.deleted ? 'neutral' : 'error'"
                    variant="ghost"
                    size="sm"
                    :aria-label="row.deleted ? 'Undo delete' : 'Delete row'"
                    @click="toggleRemove(row)"
                  />
                </UTooltip>
              </div>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td :colspan="inline.fields.length + 1" class="px-3 py-6 text-center text-sm text-muted">
              No {{ inline.label.toLowerCase() }} yet.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </UCard>
</template>
