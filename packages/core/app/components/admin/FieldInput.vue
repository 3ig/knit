<script setup lang="ts">
import type { AdminChoice, AdminFieldMeta } from '#framework/admin-types'
import { isStoredFile, type StoredFile } from '#framework/files-types'

const props = defineProps<{
  field: AdminFieldMeta
  disabled?: boolean
}>()

const model = defineModel<unknown>()
const { t } = useI18n()

const file = computed<StoredFile | null>({
  get: () => (isStoredFile(model.value) ? model.value : null),
  set: (v) => { model.value = v },
})

const text = computed<string>({
  get: () => (model.value === null || model.value === undefined ? '' : String(model.value)),
  set: (v) => { model.value = v },
})

const num = computed<number | null>({
  get: () => (typeof model.value === 'number' ? model.value : model.value ? Number(model.value) : null),
  set: (v) => { model.value = v ?? null },
})

const bool = computed<boolean>({
  get: () => Boolean(model.value),
  set: (v) => { model.value = v },
})

// Foreign keys: remote, searchable options from the referenced model's `_choices` endpoint.
const target = computed(() => props.field.relation?.model ?? null)
const searchTerm = ref('')
const choices = ref<AdminChoice[]>([])
const loadingChoices = ref(false)

const relationValue = computed<string | number | undefined>({
  get: () => (model.value === null || model.value === undefined || model.value === '' ? undefined : model.value as string | number),
  set: (v) => { model.value = v ?? null },
})

async function loadChoices(): Promise<void> {
  if (!target.value) return
  loadingChoices.value = true
  try {
    const current = relationValue.value
    choices.value = await $fetch<AdminChoice[]>(`/api/_admin/${target.value}/_choices`, {
      query: { q: searchTerm.value || undefined, ids: current === undefined ? undefined : String(current) },
    })
  }
  finally {
    loadingChoices.value = false
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(searchTerm, () => {
  clearTimeout(timer)
  timer = setTimeout(loadChoices, 250)
})

onMounted(() => {
  if (props.field.widget === 'relation') void loadChoices()
  if (props.field.widget === 'rawId') void loadRawLabel()
})

// Django `raw_id_fields`: a plain id input, the current row's label, and a lookup popover.
const rawText = computed<string>({
  get: () => (model.value === null || model.value === undefined ? '' : String(model.value)),
  set: (v) => {
    const trimmed = v.trim()
    model.value = trimmed === '' ? null : props.field.relation?.numeric && /^-?\d+$/.test(trimmed) ? Number(trimmed) : trimmed
  },
})
const rawLabel = ref<string | null>(null)
const rawFound = ref(true)
const lookupOpen = ref(false)

async function loadRawLabel(): Promise<void> {
  const current = rawText.value
  if (!target.value || !current) {
    rawLabel.value = null
    return
  }
  try {
    const [match] = await $fetch<AdminChoice[]>(`/api/_admin/${target.value}/_choices`, { query: { ids: current, limit: 1 } })
    rawFound.value = Boolean(match && String(match.value) === current)
    rawLabel.value = match && rawFound.value ? match.label : t('knit.admin.fields.notFound')
  }
  catch {
    rawLabel.value = null
  }
}

let rawTimer: ReturnType<typeof setTimeout> | undefined
watch(rawText, () => {
  if (props.field.widget !== 'rawId') return
  clearTimeout(rawTimer)
  rawTimer = setTimeout(loadRawLabel, 300)
})

watch(lookupOpen, (open) => {
  if (open) void loadChoices()
})

function pickRaw(choice: AdminChoice): void {
  model.value = choice.value
  lookupOpen.value = false
}
</script>

<template>
  <USwitch v-if="field.widget === 'boolean'" v-model="bool" :disabled="disabled" />

  <KnitFileInput v-else-if="field.widget === 'file'" v-model="file" :disabled="disabled" class="w-full" />

  <UInputNumber
    v-else-if="field.widget === 'number' || (field.widget === 'relation' && !target)"
    v-model="num"
    :disabled="disabled"
    class="w-full"
  />

  <USelectMenu
    v-else-if="field.widget === 'relation'"
    v-model="relationValue"
    v-model:search-term="searchTerm"
    :items="choices"
    value-key="value"
    label-key="label"
    ignore-filter
    :loading="loadingChoices"
    :disabled="disabled"
    :clear="field.nullable"
    :placeholder="t('knit.admin.fields.select', { field: field.label })"
    class="w-full"
  />

  <div v-else-if="field.widget === 'rawId'" class="space-y-1">
    <div class="flex gap-2">
      <UInput v-model="rawText" :disabled="disabled" :placeholder="t('knit.admin.fields.rawId', { field: field.label })" class="w-full font-mono" />
      <UPopover v-if="target" v-model:open="lookupOpen" :content="{ align: 'end' }">
        <UButton type="button" icon="i-lucide-search" color="neutral" variant="outline" :disabled="disabled" :aria-label="t('knit.admin.fields.lookup', { field: field.label })" />
        <template #content>
          <div class="w-72 space-y-2 p-2">
            <UInput v-model="searchTerm" icon="i-lucide-search" size="sm" :placeholder="t('knit.common.search')" autofocus class="w-full" :loading="loadingChoices" />
            <div class="max-h-64 overflow-y-auto">
              <UButton
                v-for="choice in choices"
                :key="String(choice.value)"
                type="button"
                color="neutral"
                variant="ghost"
                size="sm"
                block
                class="justify-between"
                @click="pickRaw(choice)"
              >
                <span class="min-w-0 flex-1 truncate text-left">{{ choice.label }}</span>
                <span class="max-w-20 shrink-0 truncate font-mono text-xs text-dimmed">{{ choice.value }}</span>
              </UButton>
              <p v-if="!choices.length && !loadingChoices" class="px-2 py-3 text-center text-xs text-muted">{{ t('knit.common.noMatches') }}</p>
            </div>
          </div>
        </template>
      </UPopover>
    </div>
    <p v-if="rawLabel" class="text-xs" :class="rawFound ? 'text-muted' : 'text-error'">
      <UIcon :name="rawFound ? 'i-lucide-link' : 'i-lucide-circle-alert'" class="size-3 align-middle" />
      {{ rawLabel }}
    </p>
  </div>

  <USelect
    v-else-if="field.widget === 'select'"
    v-model="text"
    :items="field.enumValues ?? []"
    :disabled="disabled"
    class="w-full"
  />

  <UTextarea
    v-else-if="field.widget === 'textarea' || field.widget === 'json'"
    v-model="text"
    :disabled="disabled"
    :rows="field.widget === 'json' ? 8 : 5"
    autoresize
    :class="['w-full', field.widget === 'json' ? 'font-mono' : '']"
  />

  <UInput
    v-else-if="field.widget === 'datetime'"
    v-model="text"
    type="datetime-local"
    :disabled="disabled"
    class="w-full"
  />

  <UInput v-else-if="field.widget === 'date'" v-model="text" type="date" :disabled="disabled" class="w-full" />

  <UInput v-else v-model="text" :maxlength="field.maxLength" :disabled="disabled" class="w-full" />
</template>
