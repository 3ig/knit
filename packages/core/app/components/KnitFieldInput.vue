<script setup lang="ts">
/**
 * Generic form input for one field's metadata. Renders every
 * widget the admin infers (text, textarea, number, boolean, datetime, date, select, relation,
 * rawId, json, file), and a field's custom widget component (`field.component`). Relation options come from `choicesUrl`, any endpoint answering
 * `?q=`, `?ids=` and `?limit=` with `{ value, label }[]` (a resource's `_choices/<field>` or the
 * admin's `_choices`).
 *
 * <KnitFieldInput v-model="state.postId" :field="field" :choices-url="field.choicesUrl" />
 */
import type { AdminChoice, AdminFieldMeta } from '#knit/admin-types'
import { isStoredFile, type StoredFile } from '#knit/files-types'
import { KNIT_FIELD_INPUT_LABELS, type KnitFieldInputLabels } from '#knit/resources-types'

const props = defineProps<{
  /** The field's metadata (a `ResourceSchema` or admin field): its widget, label and constraints. */
  field: AdminFieldMeta
  /** Options endpoint for `relation` / `rawId` fields; without it they are plain id inputs. */
  choicesUrl?: string | undefined
  /** Render the input disabled. */
  disabled?: boolean | undefined
  /** Placeholder for text-like inputs. */
  placeholder?: string | undefined
  /** UI strings to override; the defaults follow the active locale. `{label}` is replaced by the field label. */
  labels?: Partial<KnitFieldInputLabels> | undefined
}>()

const model = defineModel<unknown>()

const i18n = useI18n()
// Defaults follow the active locale (knit.admin.fields.* / knit.common.*); `labels` overrides them.
// `{label}` stays a placeholder so custom labels and translations share one substitution.
const text$ = computed<KnitFieldInputLabels>(() => {
  const keep = { field: '{label}' }
  return {
    ...KNIT_FIELD_INPUT_LABELS,
    select: i18n.t('knit.admin.fields.select', keep),
    search: i18n.t('knit.common.search'),
    noMatches: i18n.t('knit.common.noMatches'),
    notFound: i18n.t('knit.admin.fields.notFound'),
    idPlaceholder: i18n.t('knit.admin.fields.rawId', keep),
    lookup: i18n.t('knit.admin.fields.lookup', keep),
    ...props.labels,
  }
})
function t(key: keyof KnitFieldInputLabels): string {
  // Labels keep their case: German capitalises nouns mid-sentence.
  return text$.value[key].replace('{label}', props.field.label)
}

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

const isRelation = computed(() => props.field.widget === 'relation' || props.field.widget === 'rawId')

// Foreign keys: remote, searchable options.
const searchTerm = ref('')
const choices = ref<AdminChoice[]>([])
const loadingChoices = ref(false)

// `null` is what USelectMenu's clear button emits, so an empty value uses it too.
const relationValue = computed<string | number | null>({
  get: () => (model.value === null || model.value === undefined || model.value === '' ? null : model.value as string | number),
  set: (v) => { model.value = v ?? null },
})

async function fetchChoices(query: Record<string, string | number | undefined>): Promise<AdminChoice[]> {
  if (!props.choicesUrl) return []
  return $fetch<AdminChoice[]>(props.choicesUrl, { query })
}

async function loadChoices(): Promise<void> {
  if (!props.choicesUrl) return
  loadingChoices.value = true
  try {
    const current = relationValue.value
    choices.value = await fetchChoices({ q: searchTerm.value || undefined, ids: current === null ? undefined : String(current) })
  }
  catch {
    choices.value = []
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
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(rawTimer)
})

// Raw id widget: a plain id input, the current row's label, and a lookup popover.
const rawText = computed<string>({
  get: () => (model.value === null || model.value === undefined ? '' : String(model.value)),
  set: (v) => {
    const trimmed = v.trim()
    model.value = trimmed === '' ? null : props.field.relation?.numeric && /^-?\d+$/.test(trimmed) ? Number(trimmed) : trimmed
  },
})
const rawLabel = ref<string | null>(null)
const rawMissing = ref(false)
const lookupOpen = ref(false)

async function loadRawLabel(): Promise<void> {
  const current = rawText.value
  if (!props.choicesUrl || !current) {
    rawLabel.value = null
    return
  }
  try {
    const [match] = await fetchChoices({ ids: current, limit: 1 })
    rawMissing.value = !match || String(match.value) !== current
    rawLabel.value = rawMissing.value ? t('notFound') : match!.label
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

// Optional attributes are bound only when set, so components never receive an explicit `undefined`.
const placeholderAttrs = computed(() => (props.placeholder !== undefined ? { placeholder: props.placeholder } : {}))
const maxLengthAttrs = computed(() => (props.field.maxLength !== undefined ? { maxlength: props.field.maxLength } : {}))

function pickRaw(choice: AdminChoice): void {
  model.value = choice.value
  lookupOpen.value = false
}
</script>

<template>
  <!-- A custom widget from a layer's app/admin/ folder (`widgets: { field: { component } }`). -->
  <AdminExtension
    v-if="field.component"
    v-model="model"
    :name="field.component.name"
    :field="field"
    :disabled="disabled"
    v-bind="field.component.props ?? {}"
  />

  <USwitch v-else-if="field.widget === 'boolean'" v-model="bool" :disabled="disabled" />

  <KnitFileInput v-else-if="field.widget === 'file'" v-model="file" :disabled="disabled" class="w-full" />

  <UInputNumber
    v-else-if="field.widget === 'number' || (isRelation && !choicesUrl && field.relation?.numeric)"
    v-model="num"
    :disabled="disabled"
    v-bind="placeholderAttrs"
    class="w-full"
  />

  <USelectMenu
    v-else-if="field.widget === 'relation' && choicesUrl"
    v-model="relationValue"
    v-model:search-term="searchTerm"
    :items="choices"
    value-key="value"
    label-key="label"
    ignore-filter
    :loading="loadingChoices"
    :disabled="disabled"
    :clear="field.nullable"
    :placeholder="t('select')"
    class="w-full"
  />

  <div v-else-if="isRelation" class="space-y-1">
    <div class="flex gap-2">
      <UInput v-model="rawText" :disabled="disabled" :placeholder="t('idPlaceholder')" class="w-full font-mono" />
      <UPopover v-if="choicesUrl" v-model:open="lookupOpen" :content="{ align: 'end' }">
        <UButton type="button" icon="i-lucide-search" color="neutral" variant="outline" :disabled="disabled" :aria-label="t('lookup')" />
        <template #content>
          <div class="w-72 space-y-2 p-2">
            <UInput v-model="searchTerm" icon="i-lucide-search" size="sm" :placeholder="t('search')" autofocus class="w-full" :loading="loadingChoices" />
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
              <p v-if="!choices.length && !loadingChoices" class="px-2 py-3 text-center text-xs text-muted">
                {{ t('noMatches') }}
              </p>
            </div>
          </div>
        </template>
      </UPopover>
    </div>
    <p v-if="rawLabel" class="text-xs" :class="rawMissing ? 'text-error' : 'text-muted'">
      <UIcon :name="rawMissing ? 'i-lucide-circle-alert' : 'i-lucide-link'" class="size-3 align-middle" />
      {{ rawLabel }}
    </p>
  </div>

  <USelect
    v-else-if="field.widget === 'select'"
    v-model="text"
    :items="field.enumValues ?? []"
    :disabled="disabled"
    v-bind="placeholderAttrs"
    class="w-full"
  />

  <UTextarea
    v-else-if="field.widget === 'textarea' || field.widget === 'json'"
    v-model="text"
    :disabled="disabled"
    v-bind="{ ...placeholderAttrs, ...maxLengthAttrs }"
    :rows="field.widget === 'json' ? 8 : 4"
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

  <UInput v-else v-model="text" v-bind="{ ...maxLengthAttrs, ...placeholderAttrs }" :disabled="disabled" class="w-full" />
</template>
