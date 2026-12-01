<script setup lang="ts">
/**
 * Generated form for a public resource: loads `<prefix>/<resource>/_schema`, renders a
 * `<KnitFieldInput>` per field, POSTs (create) or PATCHes (`id` given), and maps the server's
 * 422 `data.issues` onto the fields.
 *
 * <KnitModelForm resource="comments" :initial="{ postId: post.id }" :fields="['body']" @saved="refresh" />
 *
 * Slots: `field-<key>` (override one field; props `{ field, value, update, error, disabled }`),
 * `actions` (`{ saving, isEdit, submit }`), `forbidden` (shown when the user may not save).
 * Hidden writable fields are sent from `initial` (e.g. the post a comment belongs to).
 */
import {
  DEFAULT_RESOURCE_PREFIX,
  KNIT_MODEL_FORM_LABELS,
  resourceFromFormValue,
  resourceParseError,
  resourceToFormValue,
  resourceUrl,
  type KnitFieldInputLabels,
  type KnitModelFormLabels,
  type ResourceFieldMeta,
  type ResourceSchema,
  type ResourceValidationIssue,
} from '#knit/resources-types'
import type { KnitResourceSlugInput } from '../../shared/knit-types'

type FormRow = Record<string, unknown>

const props = withDefaults(defineProps<{
  /** Resource slug, e.g. `comments`: the project's slugs autocomplete, any string is accepted. */
  resource: KnitResourceSlugInput
  /** Primary key of the row to edit; omit to create. */
  id?: string | number
  /** Initial values; keys not shown as fields are still sent (hidden fields). */
  initial?: FormRow
  /** Fields to show, in order. Default: every writable field (plus readonly ones when editing with `showReadonly`). */
  fields?: string[]
  /** Show readonly fields (disabled) when editing. */
  showReadonly?: boolean
  /** Clear the form after a successful create. */
  resetOnSave?: boolean
  /** Show a cancel button (emits `cancel`). */
  cancelable?: boolean
  /** Per-field placeholders. */
  placeholders?: Record<string, string>
  /** Hide field labels (e.g. a one-field comment box). */
  hideLabels?: boolean
  /** UI strings to override (`create`, `save`, `cancel`, `loading`, `error`, `forbidden`); the defaults follow the active locale. */
  labels?: Partial<KnitModelFormLabels>
  /** UI strings passed to every `<KnitFieldInput>`. */
  inputLabels?: Partial<KnitFieldInputLabels>
}>(), {
  showReadonly: false,
  resetOnSave: true,
  cancelable: false,
  hideLabels: false,
})

const emit = defineEmits<{
  /** After a successful save: the row the API returned, and whether it was created. */
  saved: [row: FormRow, created: boolean]
  /** A save failed: the validation issues (empty for non-422 errors) and a message. */
  error: [issues: ResourceValidationIssue[], message: string]
  /** The cancel button was clicked (with `cancelable`). */
  cancel: []
}>()

interface FieldSlotProps {
  field: ResourceFieldMeta
  value: unknown
  update: (value: unknown) => void
  error: string | undefined
  disabled: boolean
}

defineSlots<{
  [key: `field-${string}`]: (props: FieldSlotProps) => unknown
  actions?: (props: { saving: boolean, isEdit: boolean, submit: () => Promise<void> }) => unknown
  forbidden?: (props: { schema: ResourceSchema }) => unknown
}>()

const formI18n = useI18n()
// Defaults follow the active locale (knit.forms.*); `labels` overrides them.
const text = computed<KnitModelFormLabels>(() => ({
  ...KNIT_MODEL_FORM_LABELS,
  create: formI18n.t('knit.forms.create'),
  save: formI18n.t('knit.forms.save'),
  cancel: formI18n.t('knit.forms.cancel'),
  loading: formI18n.t('knit.forms.loading'),
  error: formI18n.t('knit.forms.error'),
  forbidden: formI18n.t('knit.forms.forbidden'),
  ...props.labels,
}))
const prefix = (useAppConfig() as { knitResources?: { prefix?: string } }).knitResources?.prefix || DEFAULT_RESOURCE_PREFIX
const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
const isEdit = computed(() => props.id !== undefined && props.id !== null && props.id !== '')

const { data: schema, error: schemaError } = useFetch<ResourceSchema>(() => resourceUrl(prefix, props.resource, '_schema'), {
  key: `knit:resource-schema:${props.resource}`,
  headers,
})
const { data: row, error: rowError } = useFetch<FormRow>(() => resourceUrl(prefix, props.resource, props.id ?? ''), {
  key: () => `knit:resource-row:${props.resource}:${String(props.id ?? '')}`,
  headers,
  immediate: isEdit.value,
})

// Optional per-resource translations: knit.resources.<slug>.fields.<field> / .help.<field>.
function localizeField(field: ResourceFieldMeta): ResourceFieldMeta {
  const base = `knit.resources.${props.resource}`
  const labelKey = `${base}.fields.${field.key}`
  const helpKey = `${base}.help.${field.key}`
  return {
    ...field,
    label: formI18n.te(labelKey) ? formI18n.t(labelKey) : field.label,
    ...(formI18n.te(helpKey) ? { help: formI18n.t(helpKey) } : {}),
  }
}

const shown = computed<ResourceFieldMeta[]>(() => {
  const all = (schema.value?.fields ?? []).filter(f => !f.primary).map(localizeField)
  if (props.fields) {
    return props.fields
      .map(key => all.find(f => f.key === key))
      .filter((f): f is ResourceFieldMeta => Boolean(f))
  }
  return all.filter(f => !f.readonly || (props.showReadonly && isEdit.value))
})

const allowed = computed(() => {
  const p = schema.value?.permissions
  return p ? (isEdit.value ? p.update : p.create) : false
})

const state = reactive<FormRow>({})
const errors = ref<Record<string, string>>({})
const formError = ref<string | null>(null)
const saving = ref(false)

function reset(): void {
  const fields = schema.value?.fields ?? []
  const source: FormRow = { ...(isEdit.value ? row.value ?? {} : {}), ...props.initial }
  for (const key of Object.keys(state)) delete state[key]
  for (const field of fields) state[field.key] = resourceToFormValue(field, source[field.key])
  errors.value = {}
  formError.value = null
}

// Compare `initial` by content: parents often pass a fresh object literal on every render.
watch([schema, row, () => JSON.stringify(props.initial ?? {})], reset, { immediate: true })

function payload(): { body: FormRow, issues: ResourceValidationIssue[] } {
  const body: FormRow = {}
  const issues: ResourceValidationIssue[] = []
  const visible = new Set(shown.value.map(f => f.key))
  for (const field of schema.value?.fields ?? []) {
    if (field.readonly || field.primary) continue
    if (visible.has(field.key)) {
      const converted = resourceFromFormValue(field, state[field.key])
      if (converted.issue) issues.push({ path: field.key, message: converted.issue })
      else if ('value' in converted) body[field.key] = converted.value
    }
    else if (props.initial && field.key in props.initial) {
      body[field.key] = props.initial[field.key]
    }
  }
  return { body, issues }
}

function showIssues(issues: ResourceValidationIssue[], message: string): void {
  const byField: Record<string, string> = {}
  const general: string[] = []
  const visible = new Set(shown.value.map(f => f.key))
  for (const issue of issues) {
    if (issue.path && visible.has(issue.path)) {
      byField[issue.path] ??= issue.message
    }
    else {
      const label = schema.value?.fields.find(f => f.key === issue.path)?.label
      general.push(label ? `${label}: ${issue.message}` : issue.message)
    }
  }
  errors.value = byField
  formError.value = general.length ? general.join(' ') : (issues.length ? null : message)
}

async function submit(): Promise<void> {
  if (!schema.value || saving.value) return
  const { body, issues } = payload()
  if (issues.length) {
    showIssues(issues, text.value.error)
    return
  }
  saving.value = true
  errors.value = {}
  formError.value = null
  try {
    const url = isEdit.value ? resourceUrl(prefix, props.resource, props.id!) : resourceUrl(prefix, props.resource)
    const saved = await $fetch<FormRow>(url, { method: isEdit.value ? 'PATCH' : 'POST', body })
    emit('saved', saved, !isEdit.value)
    if (!isEdit.value && props.resetOnSave) reset()
  }
  catch (error) {
    const parsed = resourceParseError(error)
    showIssues(parsed.issues, parsed.message)
    emit('error', parsed.issues, parsed.message)
  }
  finally {
    saving.value = false
  }
}

defineExpose({ submit, reset, state })

// UFormField props for one field; unset ones are left out rather than passed as `undefined`.
function formFieldProps(field: ResourceFieldMeta): { label?: string, help?: string, error?: string } {
  const error = errors.value[field.key]
  return {
    ...(props.hideLabels ? {} : { label: field.label }),
    ...(field.help !== undefined ? { help: field.help } : {}),
    ...(error !== undefined ? { error } : {}),
  }
}

const loadError = computed(() => schemaError.value ?? rowError.value)
</script>

<template>
  <div class="space-y-4">
    <UAlert
      v-if="loadError"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="resourceParseError(loadError).message"
    />

    <p v-else-if="!schema" class="text-sm text-muted">
      {{ text.loading }}
    </p>

    <template v-else-if="!allowed">
      <slot name="forbidden" :schema="schema">
        <UAlert color="neutral" variant="subtle" icon="i-lucide-lock" :title="text.forbidden" />
      </slot>
    </template>

    <form v-else class="space-y-4" novalidate @submit.prevent="submit">
      <UAlert
        v-if="formError"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="text.error"
        :description="formError"
      />

      <template v-for="field in shown" :key="field.key">
        <slot
          :name="`field-${field.key}`"
          :field="field"
          :value="state[field.key]"
          :update="(value: unknown) => { state[field.key] = value }"
          :error="errors[field.key]"
          :disabled="saving || field.readonly"
        >
          <UFormField
            v-bind="formFieldProps(field)"
            :name="field.key"
            :required="field.required"
          >
            <KnitFieldInput
              v-model="state[field.key]"
              :field="field"
              :choices-url="field.choicesUrl"
              :disabled="saving || field.readonly"
              :placeholder="placeholders?.[field.key]"
              :labels="inputLabels"
              :aria-label="field.label"
            />
          </UFormField>
        </slot>
      </template>

      <slot name="actions" :saving="saving" :is-edit="isEdit" :submit="submit">
        <div class="flex justify-end gap-2">
          <UButton v-if="cancelable" type="button" color="neutral" variant="ghost" :label="text.cancel" @click="emit('cancel')" />
          <UButton type="submit" :loading="saving" :label="isEdit ? text.save : text.create" />
        </div>
      </slot>
    </form>
  </div>
</template>
