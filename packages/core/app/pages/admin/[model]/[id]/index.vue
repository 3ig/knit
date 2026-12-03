<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'
import type {
  AdminFieldMeta,
  AdminFormContext,
  AdminIndexResponse,
  AdminInlineFormRow,
  AdminInlineRow,
  AdminModelMeta,
  AdminRelatedPayload,
  AdminRow,
  AdminValidationIssue,
} from '#knit/admin-types'

// Remount when moving between records (e.g. "Save and add another") so all state resets.
definePageMeta({ layout: 'admin', key: route => route.fullPath })

const route = useRoute()
const toast = useToast()
const { t } = useI18n()
const { localizeMeta, modelParams } = useAdminI18n()
const slug = computed(() => String(route.params['model']))
const id = computed(() => String(route.params['id']))
const isNew = computed(() => id.value === 'new')
const recordUrl = computed(() => `/api/_admin/${slug.value}/${encodeURIComponent(id.value)}`)

const { data: rawMeta, error: metaError } = await useFetch<AdminModelMeta>(() => `/api/_admin/${slug.value}/_meta`)
if (metaError.value || !rawMeta.value) {
  const statusCode = metaError.value?.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, t('knit.admin.errors.unknownModel')), fatal: true })
}
/** Model metadata with labels, help texts and action texts in the active language. */
const meta = computed(() => (rawMeta.value ? localizeMeta(rawMeta.value) : null))
const params = computed(() => modelParams(meta.value))
if (isNew.value && !rawMeta.value.permissions.create) {
  throw createError({ statusCode: 403, statusMessage: t('knit.admin.errors.addDisabled', params.value), fatal: true })
}

const { data: record, error: recordError, refresh: refreshRecord } = await useFetch<AdminRow>(recordUrl, {
  immediate: !isNew.value,
})
if (!isNew.value && recordError.value) {
  const statusCode = recordError.value.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, t('knit.admin.errors.recordNotFound', params.value)), fatal: true })
}

// Inline rows, M2M selections, object actions and "View on site" for existing rows.
const { data: context, refresh: refreshContext } = await useFetch<AdminFormContext>(() => `${recordUrl.value}/_form`, {
  immediate: !isNew.value,
})

const title = computed(() => {
  if (!meta.value) return ''
  if (isNew.value) return t('knit.admin.form.add', params.value)
  return String(record.value?.[meta.value.displayField] ?? t('knit.admin.form.fallbackTitle', { ...params.value, id: id.value }))
})
useHead({ title })

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
  { label: t('knit.admin.breadcrumb'), to: '/admin' },
  { label: meta.value?.labelPlural ?? '', to: `/admin/${slug.value}` },
  { label: title.value },
])

// ── Form state & dirty tracking ─────────────────────────────────────────────────────────────
const state = reactive<Record<string, unknown>>(adminInitialState(rawMeta.value, record.value))
const inlineRows = reactive<Record<string, AdminInlineFormRow[]>>({})
const m2m = reactive<Record<string, (string | number)[]>>({})

// Inline rows and selections are rows of other models: the form shows only those of models the
// user may view (the ones in the admin index); the server leaves the others untouched.
// The layout has loaded the index under this key already.
const adminIndex = useNuxtData<AdminIndexResponse>('knit-admin-index')
const mayViewModel = (model: string): boolean => !adminIndex.data.value || adminIndex.data.value.groups.some(g => g.models.some(m => m.slug === model))
const inlines = computed(() => (meta.value?.inlines ?? []).filter(inline => inline.model === null || mayViewModel(inline.model)))
const relations = computed(() => (meta.value?.manyToMany ?? []).filter(relation => mayViewModel(relation.target)))

let rowCounter = 0
function initRelated(ctx: AdminFormContext | null | undefined): void {
  for (const inline of inlines.value) {
    const existing = (ctx?.inlines[inline.name] ?? []).map(row => ({
      key: `pk-${String(row[inline.primaryKey])}`,
      pk: row[inline.primaryKey] as string | number,
      values: Object.fromEntries(inline.fields.map(f => [f.key, adminToFormValue(f, row[f.key])])),
      deleted: false,
    }))
    const extra = Array.from({ length: inline.extra }, () => ({
      key: `extra-${++rowCounter}`,
      values: Object.fromEntries(inline.fields.map(f => [f.key, adminToFormValue(f, undefined)])),
      deleted: false,
    }))
    inlineRows[inline.name] = [...existing, ...extra]
  }
  for (const relation of relations.value) {
    m2m[relation.name] = [...(ctx?.manyToMany[relation.name] ?? [])]
  }
}
initRelated(context.value)

const serialize = (): string => JSON.stringify({ state, inlineRows, m2m })
const snapshot = ref(serialize())
const dirty = computed(() => serialize() !== snapshot.value)

function resetState(row: AdminRow | null | undefined, ctx?: AdminFormContext | null): void {
  if (!meta.value) return
  Object.assign(state, adminInitialState(meta.value, row))
  initRelated(ctx)
  snapshot.value = serialize()
}

// Model permissions, narrowed by the row-level policy for this row (`context.access`) when the model has one.
const canEdit = computed(() => (isNew.value ? meta.value?.permissions.create : (meta.value?.permissions.update && (context.value?.access?.change ?? true))) ?? false)
const canDelete = computed(() => !isNew.value && Boolean(meta.value?.permissions.delete) && (context.value?.access?.delete ?? true))
const editableFields = computed(() => (meta.value?.fields ?? []).filter(f => !f.readonly))
const readonlyFields = computed(() => (meta.value?.fields ?? []).filter(f => f.readonly))
const fieldByKey = computed(() => new Map((meta.value?.fields ?? []).map(f => [f.key, f])))

// Fieldsets: titled (optionally collapsible) sections of editable fields.
const sections = computed(() => (meta.value?.fieldsets ?? [])
  .map((set, index) => ({
    ...set,
    index,
    fields: set.fields.map(k => fieldByKey.value.get(k)).filter((f): f is AdminFieldMeta => Boolean(f && !f.readonly)),
  }))
  .filter(set => set.fields.length))
const sectionOpen = reactive<Record<number, boolean>>(
  Object.fromEntries((rawMeta.value.fieldsets ?? []).map((set, i) => [i, !set.collapsed])),
)

const objectActions = computed(() =>
  (meta.value?.objectActions ?? []).filter(a => context.value?.objectActions.includes(a.name)))

const form = useTemplateRef('form')
const formKey = ref(0)

// Prepopulated fields: slugify the source while creating, until the user edits the target.
for (const field of editableFields.value) {
  const source = field.prepopulateFrom
  if (!source || !isNew.value) continue
  watch(() => state[source], (value) => {
    const touched = form.value?.dirtyFields as ReadonlySet<string> | undefined
    if (!touched?.has(field.key)) state[field.key] = adminSlugify(String(value ?? ''))
  })
}

// ── Related payload (inlines + many-to-many) ────────────────────────────────────────────────
const hasRelated = computed(() => Boolean(inlines.value.length || relations.value.length))

/** Payload plus, per inline, the UI index of each sent row (server issues use the sent index). */
function buildRelated(): { payload: AdminRelatedPayload, indexMap: Record<string, number[]>, issues: AdminValidationIssue[] } {
  const payload: AdminRelatedPayload = { inlines: {}, manyToMany: {} }
  const indexMap: Record<string, number[]> = {}
  const issues: AdminValidationIssue[] = []
  if (!meta.value) return { payload, indexMap, issues }
  for (const inline of inlines.value) {
    const rows = inlineRows[inline.name] ?? []
    const sent: { rows: AdminInlineRow[], deleted: (string | number)[] } = { rows: [], deleted: [] }
    indexMap[inline.name] = []
    rows.forEach((row, uiIndex) => {
      if (row.deleted) {
        if (row.pk !== undefined) sent.deleted.push(row.pk)
        return
      }
      const built = adminBuildPayload({ ...meta.value!, fields: inline.fields }, row.values)
      for (const issue of built.issues) issues.push({ path: `inlines.${inline.name}.${uiIndex}.${issue.path}`, message: issue.message })
      indexMap[inline.name]!.push(uiIndex)
      sent.rows.push({ ...(row.pk !== undefined ? { pk: row.pk } : {}), values: built.payload })
    })
    payload.inlines![inline.name] = sent
  }
  for (const relation of relations.value) payload.manyToMany![relation.name] = [...(m2m[relation.name] ?? [])]
  return { payload, indexMap, issues }
}

/** Optional UFormField props for a model field; unset ones are left out rather than passed as `undefined`. */
function fieldFormProps(field: AdminFieldMeta): { help?: string, hint?: string } {
  const source = field.prepopulateFrom
  return {
    ...(field.help !== undefined ? { help: field.help } : {}),
    ...(source && isNew.value
      ? { hint: t('knit.admin.form.prepopulatedFrom', { field: meta.value?.fields.find(f => f.key === source)?.label ?? source }) }
      : {}),
  }
}

/** Maps server paths `inlines.<name>.<sentIndex>.<field>` back to UI row indexes. */
function remapIssues(issues: AdminValidationIssue[], indexMap: Record<string, number[]>): AdminValidationIssue[] {
  return issues.map((issue) => {
    const match = /^inlines\.([^.]+)\.(\d+)\.(.+)$/.exec(issue.path)
    if (!match) return issue
    const [, name = '', index = '0', field = ''] = match
    const uiIndex = indexMap[name]?.[Number(index)] ?? Number(index)
    return { ...issue, path: `inlines.${name}.${uiIndex}.${field}` }
  })
}

function showIssues(issues: AdminValidationIssue[]): void {
  const fieldIssues = issues.filter(i => i.path)
  form.value?.setErrors(fieldIssues.map(i => ({ name: i.path, message: i.message })))
  // Open collapsed sections that contain an error.
  for (const section of sections.value) {
    if (section.fields.some(f => fieldIssues.some(i => i.path === f.key))) sectionOpen[section.index] = true
  }
}

// ── Saving ──────────────────────────────────────────────────────────────────────────────────
type SaveMode = 'list' | 'continue' | 'another'
const saveMode = ref<SaveMode>('list')
const saving = ref(false)
const formError = ref('')

async function save(): Promise<void> {
  if (!meta.value || !canEdit.value) return
  const mode = saveMode.value
  saveMode.value = 'list'
  formError.value = ''
  form.value?.clear()

  const { payload, issues } = adminBuildPayload(meta.value, state)
  const related = hasRelated.value ? buildRelated() : undefined
  const clientIssues = [...issues, ...(related?.issues ?? [])]
  if (clientIssues.length) {
    showIssues(clientIssues)
    formError.value = t('knit.admin.form.correctErrors')
    return
  }

  saving.value = true
  try {
    // Check child rows and selections first (validation, permissions, targets the user may pick),
    // so a refused related save never leaves a half-saved form.
    if (related) {
      try {
        await $fetch(`/api/_admin/${slug.value}/_validate_related`, {
          method: 'POST',
          body: related.payload,
          ...(isNew.value ? {} : { query: { id: id.value } }),
        })
      }
      catch (error) {
        const parsed = adminParseError(error)
        showIssues(remapIssues(parsed.issues, related.indexMap))
        formError.value = parsed.issues.length ? t('knit.admin.form.correctErrors') : parsed.message
        return
      }
    }

    const saved = await $fetch<AdminRow>(isNew.value ? `/api/_admin/${slug.value}` : recordUrl.value, {
      method: isNew.value ? 'POST' : 'PATCH',
      body: payload,
    })
    const savedId = encodeURIComponent(String(saved[meta.value.primaryKey]))

    if (related) {
      try {
        const url: string = `/api/_admin/${slug.value}/${savedId}/_related`
        await $fetch(url, { method: 'PUT', body: related.payload })
      }
      catch (error) {
        const parsed = adminParseError(error)
        if (isNew.value) {
          // The parent exists now; continue on its change form so nothing else is lost.
          toast.add({ title: t('knit.admin.form.createdRelatedFailed', params.value), description: parsed.message, color: 'warning', icon: 'i-lucide-triangle-alert' })
          snapshot.value = serialize()
          await navigateTo(`/admin/${slug.value}/${savedId}`, { replace: true })
          return
        }
        // The row itself is saved by now (the check above passed, then this was refused): say so.
        showIssues(remapIssues(parsed.issues, related.indexMap))
        formError.value = `${t('knit.admin.form.savedRelatedFailed', params.value)}: ${parsed.issues.length ? t('knit.admin.form.correctErrors') : parsed.message}`
        return
      }
    }

    snapshot.value = serialize() // nothing unsaved any more; lets the route guard pass
    toast.add({
      title: t(isNew.value ? 'knit.admin.form.created' : 'knit.admin.form.saved', params.value),
      description: String(saved[meta.value.displayField] ?? ''),
      color: 'success',
      icon: 'i-lucide-circle-check',
    })
    void refreshAdminIndex()

    if (mode === 'list') {
      await navigateTo(`/admin/${slug.value}`)
    }
    else if (mode === 'another') {
      if (isNew.value) {
        // Same route (`/new` → `/new`), so nothing remounts: reset state and re-key the form
        // to clear its tracked edits (which re-enables prepopulated fields).
        resetState(null)
        formKey.value++
      }
      else {
        await navigateTo(`/admin/${slug.value}/new`)
      }
    }
    else if (isNew.value) {
      await navigateTo(`/admin/${slug.value}/${savedId}`, { replace: true })
    }
    else {
      await Promise.all([refreshRecord(), refreshContext()])
      resetState(record.value, context.value)
    }
  }
  catch (error) {
    const { issues: serverIssues, message } = adminParseError(error)
    const fieldIssues = serverIssues.filter(i => i.path)
    if (fieldIssues.length) showIssues(fieldIssues)
    formError.value = serverIssues.find(i => !i.path)?.message
      ?? (fieldIssues.length ? t('knit.admin.form.correctErrors') : message)
  }
  finally {
    saving.value = false
  }
}

function submitWith(mode: SaveMode): void {
  saveMode.value = mode
  void form.value?.submit()
}

defineShortcuts({
  meta_s: {
    usingInput: true,
    handler: () => submitWith('list'),
  },
})

// ── Panels (`panels: [{ component, position }]`) ────────────────────────────────────────────
const sidebarPanels = computed(() => (meta.value?.panels ?? []).filter(p => p.position === 'sidebar'))
const belowPanels = computed(() => (meta.value?.panels ?? []).filter(p => p.position === 'below'))
/** Given to panels: reloads the row (and the form, unless it has unsaved changes). */
async function refreshPanels(): Promise<void> {
  await Promise.all([refreshRecord(), refreshContext()])
  if (!dirty.value) resetState(record.value, context.value)
}

async function onObjectActionDone(): Promise<void> {
  await Promise.all([refreshRecord(), refreshContext()])
  resetState(record.value, context.value)
  void refreshAdminIndex()
}

// ── Deleting ────────────────────────────────────────────────────────────────────────────────
const confirmDelete = ref(false)
const deleting = ref(false)

async function remove(): Promise<void> {
  if (!meta.value) return
  deleting.value = true
  try {
    // Widen to `string`: the typed-route matcher can't tell `[id]` apart from `_meta`/`_choices`.
    const url: string = recordUrl.value
    await $fetch<{ deleted: boolean }>(url, { method: 'DELETE' })
    toast.add({ title: t(meta.value?.softDelete ? 'knit.admin.form.trashed' : 'knit.admin.form.deleted', params.value), color: 'success', icon: 'i-lucide-trash-2' })
    snapshot.value = serialize()
    confirmDelete.value = false
    void refreshAdminIndex()
    await navigateTo(`/admin/${slug.value}`)
  }
  catch (error) {
    toast.add({ title: t('knit.admin.form.deleteFailed'), description: adminParseError(error).message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    deleting.value = false
  }
}

// ── Unsaved-changes guard ───────────────────────────────────────────────────────────────────
onBeforeRouteLeave(() => {
  if (dirty.value && !saving.value && !window.confirm(t('knit.admin.form.leaveConfirm'))) return false
})

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!dirty.value) return
  event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
</script>

<template>
  <UDashboardPanel :id="`admin-edit-${slug}`">
    <template #header>
      <AdminNavbar :breadcrumbs="breadcrumbs">
        <template #right>
          <UBadge v-if="dirty" color="warning" variant="subtle" icon="i-lucide-circle-dot" :label="t('knit.admin.form.unsaved')" class="hidden sm:inline-flex" />
          <template v-if="!isNew">
            <UButton
              :to="`/admin/${slug}/${encodeURIComponent(id)}/history`"
              icon="i-lucide-history"
              :label="t('knit.admin.form.history')"
              color="neutral"
              variant="ghost"
              class="hidden sm:inline-flex"
            />
            <UButton
              v-if="context?.siteUrl"
              :to="context.siteUrl"
              target="_blank"
              icon="i-lucide-external-link"
              :label="t('knit.admin.form.viewOnSite')"
              color="neutral"
              variant="outline"
              class="hidden sm:inline-flex"
            />
          </template>
          <UButton
            v-if="canEdit"
            icon="i-lucide-save"
            :label="t('knit.admin.form.save')"
            :loading="saving && saveMode === 'list'"
            class="lg:hidden"
            @click="submitWith('list')"
          />
        </template>
      </AdminNavbar>
    </template>

    <template #body>
      <UForm
        :key="formKey"
        ref="form"
        :state="state"
        :disabled="!canEdit"
        :loading-auto="false"
        class="mx-auto grid w-full max-w-6xl items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
        @submit="save"
      >
        <div class="min-w-0 space-y-4">
          <UAlert
            v-if="formError"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="formError"
            :close="{ color: 'error', variant: 'link' }"
            @update:open="formError = ''"
          />
          <!-- The row-level policy keeps this row read-only, though the model is editable. -->
          <UAlert
            v-if="!canEdit && !isNew && meta?.permissions.update"
            color="neutral"
            variant="subtle"
            icon="i-lucide-lock"
            :title="t('knit.admin.form.rowReadOnly', params)"
            :description="t('knit.admin.form.rowReadOnlyDescription', params)"
          />
          <UAlert
            v-else-if="!canEdit && !isNew"
            color="neutral"
            variant="subtle"
            icon="i-lucide-lock"
            :title="t('knit.admin.form.readOnly', params)"
            :description="t('knit.admin.form.readOnlyDescription')"
          />

          <UCard
            v-for="section in sections"
            :key="section.index"
            :ui="{ header: 'py-3 sm:px-6', body: section.collapsible && !sectionOpen[section.index] ? 'hidden' : 'space-y-6 sm:p-6' }"
          >
            <template v-if="section.title" #header>
              <component
                :is="section.collapsible ? 'button' : 'div'"
                :type="section.collapsible ? 'button' : undefined"
                class="flex w-full items-start justify-between gap-3 text-left"
                :aria-expanded="section.collapsible ? sectionOpen[section.index] : undefined"
                @click="section.collapsible && (sectionOpen[section.index] = !sectionOpen[section.index])"
              >
                <span>
                  <span class="block text-sm font-semibold text-highlighted">{{ section.title }}</span>
                  <span v-if="section.description" class="mt-0.5 block text-xs text-muted">{{ section.description }}</span>
                </span>
                <UIcon
                  v-if="section.collapsible"
                  name="i-lucide-chevron-down"
                  class="mt-0.5 size-4 shrink-0 text-muted transition-transform"
                  :class="sectionOpen[section.index] ? 'rotate-180' : ''"
                />
              </component>
            </template>
            <UFormField
              v-for="field in section.fields"
              :key="field.key"
              :name="field.key"
              :label="field.label"
              :required="field.required"
              v-bind="fieldFormProps(field)"
            >
              <AdminFieldInput v-model="state[field.key]" :field="field" :disabled="!canEdit" />
            </UFormField>
          </UCard>
          <UCard v-if="!sections.length">
            <p class="text-sm text-muted">{{ t('knit.admin.form.noEditableFields') }}</p>
          </UCard>

          <UCard v-if="relations.length" :ui="{ header: 'py-3 sm:px-6', body: 'space-y-6 sm:p-6' }">
            <template #header>
              <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.admin.form.relations') }}</h2>
            </template>
            <UFormField
              v-for="relation in relations"
              :key="relation.name"
              :name="`manyToMany.${relation.name}`"
              :label="relation.label"
              v-bind="relation.help !== undefined ? { help: relation.help } : {}"
            >
              <AdminManyToManyInput v-model="m2m[relation.name]!" :relation="relation" :disabled="!canEdit" />
            </UFormField>
          </UCard>

          <AdminInlineTable
            v-for="inline in inlines"
            :key="inline.name"
            v-model="inlineRows[inline.name]!"
            :inline="inline"
            :disabled="!canEdit"
          />

          <template v-if="!isNew && record && meta">
            <AdminExtensionCard
              v-for="(panel, i) in belowPanels"
              :key="`below-${i}`"
              :name="panel.component.name"
              :title="panel.title"
              :row="record"
              :meta="meta"
              :refresh="refreshPanels"
              v-bind="panel.component.props ?? {}"
            />
          </template>
        </div>

        <aside class="space-y-4 lg:sticky lg:top-0">
          <UCard v-if="canEdit || canDelete" :ui="{ header: 'flex items-center justify-between gap-2 py-3 sm:px-5', body: 'space-y-2 sm:p-5' }">
            <template #header>
              <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.admin.form.actions') }}</h2>
              <UBadge v-if="dirty" color="warning" variant="subtle" size="sm" :label="t('knit.admin.form.unsavedChanges')" />
            </template>

            <template v-if="canEdit">
              <UButton
                type="button"
                icon="i-lucide-save"
                :label="t('knit.admin.form.save')"
                block
                :loading="saving && saveMode === 'list'"
                :disabled="saving"
                @click="submitWith('list')"
              >
                <template #trailing>
                  <span class="ms-auto flex gap-0.5">
                    <UKbd value="meta" class="bg-inverted/15 text-inverted ring-0" />
                    <UKbd value="s" class="bg-inverted/15 text-inverted ring-0" />
                  </span>
                </template>
              </UButton>
              <UButton
                type="button"
                color="neutral"
                variant="outline"
                :label="t('knit.admin.form.saveContinue')"
                block
                :loading="saving && saveMode === 'continue'"
                :disabled="saving"
                @click="submitWith('continue')"
              />
              <UButton
                v-if="meta?.permissions.create"
                type="button"
                color="neutral"
                variant="outline"
                :label="t('knit.admin.form.saveAnother')"
                block
                :loading="saving && saveMode === 'another'"
                :disabled="saving"
                @click="submitWith('another')"
              />
            </template>

            <template v-if="canDelete">
              <USeparator v-if="canEdit" class="py-2" />
              <UButton
                type="button"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                :label="t('knit.admin.form.delete', params)"
                block
                @click="confirmDelete = true"
              />
            </template>
          </UCard>

          <UCard v-if="!isNew && objectActions.length" :ui="{ header: 'py-3 sm:px-5', body: 'sm:p-5' }">
            <template #header>
              <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.admin.form.tools') }}</h2>
            </template>
            <AdminObjectActions :actions="objectActions" :slug="slug" :id="id" @done="onObjectActionDone" />
          </UCard>

          <UCard v-if="!isNew && readonlyFields.length" :ui="{ header: 'py-3 sm:px-5', body: 'sm:p-5' }">
            <template #header>
              <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.admin.form.details') }}</h2>
            </template>
            <dl class="space-y-3 text-sm">
              <div v-for="field in readonlyFields" :key="field.key" class="flex items-baseline justify-between gap-4">
                <dt class="shrink-0 text-muted">{{ field.label }}</dt>
                <dd class="min-w-0 truncate text-right text-highlighted tabular-nums">
                  <AdminCellValue :field="field" :value="record?.[field.key]" />
                </dd>
              </div>
            </dl>
          </UCard>

          <template v-if="!isNew && record && meta">
            <AdminExtensionCard
              v-for="(panel, i) in sidebarPanels"
              :key="`sidebar-${i}`"
              :name="panel.component.name"
              :title="panel.title"
              :row="record"
              :meta="meta"
              :refresh="refreshPanels"
              v-bind="panel.component.props ?? {}"
            />
          </template>
        </aside>
      </UForm>

      <UModal
        v-model:open="confirmDelete"
        :title="t('knit.admin.list.deleteOneTitle', params)"
        :description="t(meta?.softDelete ? 'knit.admin.list.trashOneDescription' : 'knit.admin.list.deleteOneDescription', { name: title })"
        :ui="{ footer: 'justify-end' }"
      >
        <template v-if="!meta?.softDelete" #body>
          <UAlert
            color="error"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            :title="t('knit.admin.list.cantUndo')"
            :description="t('knit.admin.list.cascadeWarning')"
          />
        </template>
        <template #footer="{ close }">
          <UButton color="neutral" variant="ghost" :label="t('knit.common.cancel')" @click="close" />
          <UButton color="error" icon="i-lucide-trash-2" :label="t('knit.common.delete')" :loading="deleting" @click="remove" />
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
