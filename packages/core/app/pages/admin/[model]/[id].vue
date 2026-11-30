<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'
import type { AdminModelMeta, AdminRow } from '#framework/admin-types'

// Remount when moving between records (e.g. "Save and add another") so all state resets.
definePageMeta({ layout: 'admin', key: route => route.fullPath })

const route = useRoute()
const toast = useToast()
const slug = computed(() => String(route.params.model))
const id = computed(() => String(route.params.id))
const isNew = computed(() => id.value === 'new')
const recordUrl = computed(() => `/api/_admin/${slug.value}/${encodeURIComponent(id.value)}`)

const { data: meta, error: metaError } = await useFetch<AdminModelMeta>(() => `/api/_admin/${slug.value}/_meta`)
if (metaError.value || !meta.value) {
  const statusCode = metaError.value?.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, 'Unknown admin model'), fatal: true })
}
if (isNew.value && !meta.value.permissions.create) {
  throw createError({ statusCode: 403, statusMessage: `Adding ${meta.value.labelPlural.toLowerCase()} is disabled`, fatal: true })
}

const { data: record, error: recordError, refresh: refreshRecord } = await useFetch<AdminRow>(recordUrl, {
  immediate: !isNew.value,
})
if (!isNew.value && recordError.value) {
  const statusCode = recordError.value.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, `${meta.value.label} not found`), fatal: true })
}

const label = computed(() => meta.value?.label.toLowerCase() ?? '')
const title = computed(() => {
  if (!meta.value) return ''
  if (isNew.value) return `Add ${label.value}`
  return String(record.value?.[meta.value.displayField] ?? `${meta.value.label} ${id.value}`)
})
useHead({ title })

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
  { label: 'Admin', to: '/admin' },
  { label: meta.value?.labelPlural ?? '', to: `/admin/${slug.value}` },
  { label: title.value },
])

// ── Form state & dirty tracking ─────────────────────────────────────────────────────────────
const state = reactive<Record<string, unknown>>(adminInitialState(meta.value, record.value))
const snapshot = ref(JSON.stringify(state))
const dirty = computed(() => JSON.stringify(state) !== snapshot.value)

function resetState(row: AdminRow | null | undefined): void {
  if (!meta.value) return
  Object.assign(state, adminInitialState(meta.value, row))
  snapshot.value = JSON.stringify(state)
}

const canEdit = computed(() => (isNew.value ? meta.value?.permissions.create : meta.value?.permissions.update) ?? false)
const editableFields = computed(() => (meta.value?.fields ?? []).filter(f => !f.readonly))
const readonlyFields = computed(() => (meta.value?.fields ?? []).filter(f => f.readonly))

const form = useTemplateRef('form')
const formKey = ref(0)

// Django `prepopulated_fields`: slugify the source while creating, until the user edits the target.
for (const field of editableFields.value) {
  const source = field.prepopulateFrom
  if (!source || !isNew.value) continue
  watch(() => state[source], (value) => {
    const touched = form.value?.dirtyFields as ReadonlySet<string> | undefined
    if (!touched?.has(field.key)) state[field.key] = adminSlugify(String(value ?? ''))
  })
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
  if (issues.length) {
    form.value?.setErrors(issues.map(i => ({ name: i.path, message: i.message })))
    formError.value = 'Please correct the errors below.'
    return
  }

  saving.value = true
  try {
    const saved = await $fetch<AdminRow>(isNew.value ? `/api/_admin/${slug.value}` : recordUrl.value, {
      method: isNew.value ? 'POST' : 'PATCH',
      body: payload,
    })
    snapshot.value = JSON.stringify(state) // nothing unsaved any more; lets the route guard pass
    toast.add({
      title: `${meta.value.label} ${isNew.value ? 'created' : 'saved'}`,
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
      const newId = encodeURIComponent(String(saved[meta.value.primaryKey]))
      await navigateTo(`/admin/${slug.value}/${newId}`, { replace: true })
    }
    else {
      await refreshRecord()
      resetState(record.value)
    }
  }
  catch (error) {
    const { issues: serverIssues, message } = adminParseError(error)
    const fieldIssues = serverIssues.filter(i => i.path)
    if (fieldIssues.length) form.value?.setErrors(fieldIssues.map(i => ({ name: i.path, message: i.message })))
    formError.value = serverIssues.find(i => !i.path)?.message
      ?? (fieldIssues.length ? 'Please correct the errors below.' : message)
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
    toast.add({ title: `${meta.value.label} deleted`, color: 'success', icon: 'i-lucide-trash-2' })
    snapshot.value = JSON.stringify(state)
    confirmDelete.value = false
    void refreshAdminIndex()
    await navigateTo(`/admin/${slug.value}`)
  }
  catch (error) {
    toast.add({ title: 'Delete failed', description: adminParseError(error).message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    deleting.value = false
  }
}

// ── Unsaved-changes guard ───────────────────────────────────────────────────────────────────
onBeforeRouteLeave(() => {
  if (dirty.value && !saving.value && !window.confirm('You have unsaved changes. Leave without saving?')) return false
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
          <UBadge v-if="dirty" color="warning" variant="subtle" icon="i-lucide-circle-dot" label="Unsaved" class="hidden sm:inline-flex" />
          <UButton
            v-if="canEdit"
            icon="i-lucide-save"
            label="Save"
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
        <div class="space-y-4">
          <UAlert
            v-if="formError"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="formError"
            :close="{ color: 'error', variant: 'link' }"
            @update:open="formError = ''"
          />
          <UAlert
            v-if="!canEdit && !isNew"
            color="neutral"
            variant="subtle"
            icon="i-lucide-lock"
            :title="`${meta?.labelPlural} are read-only`"
            description="Editing is disabled for this model in its admin.ts."
          />

          <UCard :ui="{ body: 'space-y-6 sm:p-6' }">
            <UFormField
              v-for="field in editableFields"
              :key="field.key"
              :name="field.key"
              :label="field.label"
              :required="field.required"
              :help="field.help"
              :hint="field.prepopulateFrom && isNew ? `From ${meta?.fields.find(f => f.key === field.prepopulateFrom)?.label.toLowerCase()}` : undefined"
            >
              <AdminFieldInput v-model="state[field.key]" :field="field" :disabled="!canEdit" />
            </UFormField>
            <p v-if="!editableFields.length" class="text-sm text-muted">This model has no editable fields.</p>
          </UCard>
        </div>

        <aside class="space-y-4 lg:sticky lg:top-0">
          <UCard v-if="canEdit || (!isNew && meta?.permissions.delete)" :ui="{ header: 'flex items-center justify-between gap-2 py-3 sm:px-5', body: 'space-y-2 sm:p-5' }">
            <template #header>
              <h2 class="text-sm font-semibold text-highlighted">Actions</h2>
              <UBadge v-if="dirty" color="warning" variant="subtle" size="sm" label="Unsaved changes" />
            </template>

            <template v-if="canEdit">
              <UButton
                type="button"
                icon="i-lucide-save"
                label="Save"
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
                label="Save and continue editing"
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
                label="Save and add another"
                block
                :loading="saving && saveMode === 'another'"
                :disabled="saving"
                @click="submitWith('another')"
              />
            </template>

            <template v-if="!isNew && meta?.permissions.delete">
              <USeparator v-if="canEdit" class="py-2" />
              <UButton
                type="button"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                :label="`Delete ${label}`"
                block
                @click="confirmDelete = true"
              />
            </template>
          </UCard>

          <UCard v-if="!isNew && readonlyFields.length" :ui="{ header: 'py-3 sm:px-5', body: 'sm:p-5' }">
            <template #header>
              <h2 class="text-sm font-semibold text-highlighted">Details</h2>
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
        </aside>
      </UForm>

      <UModal
        v-model:open="confirmDelete"
        :title="`Delete ${label}?`"
        :description="`“${title}” will be permanently deleted.`"
        :ui="{ footer: 'justify-end' }"
      >
        <template #body>
          <UAlert
            color="error"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            title="This can’t be undone."
            description="Related records may also be removed or unlinked, depending on their foreign-key rules."
          />
        </template>
        <template #footer="{ close }">
          <UButton color="neutral" variant="ghost" label="Cancel" @click="close" />
          <UButton color="error" icon="i-lucide-trash-2" label="Delete" :loading="deleting" @click="remove" />
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
