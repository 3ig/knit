<script setup lang="ts">
import type { BreadcrumbItem, ButtonProps, DropdownMenuItem, TableColumn } from '@nuxt/ui'
import type { VNode } from 'vue'
import type {
  AdminActionMeta,
  AdminActionResponse,
  AdminBulkDeleteResponse,
  AdminBulkRestoreResponse,
  AdminComputedColumnMeta,
  AdminFieldMeta,
  AdminListResponse,
  AdminModelMeta,
  AdminRow,
} from '#knit/admin-types'
import { AdminCellValue, AdminEditableCell, AdminExtension, NuxtLink, UButton, UDropdownMenu } from '#components'

// Resolved by name like the Nuxt UI table examples: the typed import trips `h()`'s overloads.
const UCheckbox = resolveComponent('UCheckbox')
const UTooltip = resolveComponent('UTooltip')
const UIcon = resolveComponent('UIcon')

definePageMeta({ layout: 'admin' })

const route = useRoute()
const router = useRouter()
const toast = useToast()
const { t, n } = useI18n()
const { actionMessage, localizeMeta, modelParams, countOf } = useAdminI18n()
const adminConfig = useAdminConfig()
const slug = computed(() => String(route.params['model']))

const { data: rawMeta, error: metaError } = await useFetch<AdminModelMeta>(() => `/api/_admin/${slug.value}/_meta`)
if (metaError.value || !rawMeta.value) {
  const statusCode = metaError.value?.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, t('knit.admin.errors.unknownModel')), fatal: true })
}
/** Model metadata with labels, help texts and action texts in the active language. */
const meta = computed(() => (rawMeta.value ? localizeMeta(rawMeta.value) : null))
/** Where Add leads: the model's own page (`addPage`), else the generic form. */
const addTo = computed(() => meta.value?.addPage ?? `/admin/${slug.value}/new`)
const params = computed(() => modelParams(meta.value))
useHead({ title: () => meta.value?.labelPlural ?? '' })

// ── List state (mirrored to the URL so it survives reloads and can be shared) ──────────────
const PER_PAGE_OPTIONS = [10, 25, 50, 100]
const queryNumber = (value: unknown): number | undefined => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

const page = ref(queryNumber(route.query['page']) ?? 1)
const perPage = ref(queryNumber(route.query['perPage']) ?? rawMeta.value.perPage)
const search = ref(typeof route.query['q'] === 'string' ? route.query['q'] : '')
const q = ref(search.value)
const sort = ref<string | undefined>(typeof route.query['sort'] === 'string' ? route.query['sort'] : undefined)
/** Only rows the user owns (models whose row-level policy names an owner field). */
const mine = ref(route.query['mine'] === '1')
/** The trash of a soft-delete model (`?deleted=only`): restore or delete permanently. */
const trash = ref(route.query['deleted'] === 'only')

/** `listFilter` / `dateHierarchy` params (`f.<field>[__lookup]`), mirrored to the URL as-is. */
function readFilters(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(route.query)
      .filter((e): e is [string, string] => e[0].startsWith('f.') && typeof e[1] === 'string' && e[1] !== ''),
  )
}
const filters = ref<Record<string, string>>(readFilters())
const activeFilterCount = computed(() => Object.keys(filters.value).length)

const perPageItems = computed(() =>
  [...new Set([...PER_PAGE_OPTIONS, meta.value?.perPage ?? 25])].sort((a, b) => a - b).map(count => ({ label: t('knit.admin.list.perPage', { count }), value: count })),
)

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    q.value = value.trim()
    page.value = 1
  }, 250)
})
watch([perPage, filters, mine, trash], () => {
  page.value = 1
})
watch([page, perPage, q, sort, filters, mine, trash], () => {
  void router.replace({
    query: {
      page: page.value > 1 ? page.value : undefined,
      perPage: perPage.value !== meta.value?.perPage ? perPage.value : undefined,
      q: q.value || undefined,
      sort: sort.value,
      mine: mine.value ? '1' : undefined,
      deleted: trash.value ? 'only' : undefined,
      ...filters.value,
    },
  })
})

const listQuery = computed(() => ({ page: page.value, perPage: perPage.value, q: q.value || undefined, sort: sort.value, mine: mine.value ? '1' : undefined, deleted: trash.value ? 'only' : undefined, ...filters.value }))
const { data: list, status, error: listError, refresh } = await useFetch<AdminListResponse>(() => `/api/_admin/${slug.value}`, {
  query: listQuery,
})

// ── Date hierarchy ──────────────────────────────────────────────────────────────────────────
function selectDate(parts: { year?: number | undefined, month?: number | undefined, day?: number | undefined }): void {
  const field = meta.value?.dateHierarchy
  if (!field) return
  const next = { ...filters.value }
  for (const part of ['year', 'month', 'day'] as const) {
    const value = parts[part]
    if (value) next[`f.${field}__${part}`] = String(value)
    else delete next[`f.${field}__${part}`]
  }
  filters.value = next
}

// ── Export (same filters, search and sort as the list) ──────────────────────────────────────
function exportUrl(format: 'csv' | 'json'): string {
  const params = new URLSearchParams({ format })
  if (q.value) params.set('q', q.value)
  if (sort.value) params.set('sort', sort.value)
  if (trash.value) params.set('deleted', 'only')
  for (const [key, value] of Object.entries(filters.value)) params.set(key, value)
  return `/api/_admin/${slug.value}/_export?${params.toString()}`
}
const exportItems = computed<DropdownMenuItem[]>(() => [
  { label: t('knit.admin.list.exportCsv'), icon: 'i-lucide-file-spreadsheet', to: exportUrl('csv'), external: true, target: '_blank' },
  { label: t('knit.admin.list.exportJson'), icon: 'i-lucide-file-json', to: exportUrl('json'), external: true, target: '_blank' },
])

/** False for a model with `count: false`: no total, previous and next instead of numbered pages. */
const isCounted = computed(() => list.value?.total !== null)
const shown = computed(() => list.value?.items.length ?? 0)
const total = computed(() => list.value?.total ?? shown.value)
const rangeStart = computed(() => (shown.value === 0 ? 0 : (page.value - 1) * perPage.value + 1))
const rangeEnd = computed(() => (isCounted.value ? Math.min(page.value * perPage.value, total.value) : (page.value - 1) * perPage.value + shown.value))
/** "1 post" / "3 posts" in the active language. */
const counted = (count: number): string => countOf(meta.value, count)

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
  { label: t('knit.admin.breadcrumb'), to: '/admin' },
  { label: meta.value?.group ?? '' },
  { label: meta.value?.labelPlural ?? '' },
])

// ── Selection & deletion ────────────────────────────────────────────────────────────────────
const rowSelection = ref<Record<string, boolean>>({})
watch(list, () => {
  rowSelection.value = {}
})

const selectedRows = computed<AdminRow[]>(() =>
  Object.entries(rowSelection.value)
    .filter(([, selected]) => selected)
    .map(([index]) => list.value?.items[Number(index)])
    .filter((row): row is AdminRow => Boolean(row)),
)

const rowId = (row: AdminRow): string | number => row[meta.value!.primaryKey] as string | number
/** Model permission, narrowed by the row-level policy when the model has one (`list.access`). */
const canChangeRow = (row: AdminRow): boolean => Boolean(meta.value?.permissions.update) && (list.value?.access?.[String(rowId(row))]?.change ?? true)
const canDeleteRow = (row: AdminRow): boolean => Boolean(meta.value?.permissions.delete) && (list.value?.access?.[String(rowId(row))]?.delete ?? true)
const rowLabel = (row: AdminRow): string => String(row[meta.value!.displayField] ?? rowId(row))
const editPath = (row: AdminRow): string => `/admin/${slug.value}/${encodeURIComponent(String(rowId(row)))}`

const pendingDelete = ref<{ ids: (string | number)[], label: string, skipped: number } | null>(null)
const deleting = ref(false)
const deleteOpen = computed({
  get: () => pendingDelete.value !== null,
  set: (open) => {
    if (!open) pendingDelete.value = null
  },
})

/** Deletes only the rows the user may delete (row-level policy); says how many it leaves alone. */
function askDelete(rows: AdminRow[]): void {
  if (!rows.length) return
  const allowed = rows.filter(canDeleteRow)
  if (!allowed.length) {
    toast.add({ title: t('knit.admin.list.noneAllowed', { count: rows.length }, rows.length), color: 'warning', icon: 'i-lucide-lock' })
    return
  }
  pendingDelete.value = { ids: allowed.map(rowId), label: rowLabel(allowed[0]!), skipped: rows.length - allowed.length }
}
/** Soft-delete models move deleted rows to the trash (restorable); others delete them for good. */
const softDelete = computed(() => Boolean(meta.value?.softDelete))
const deleteDescription = computed(() => {
  const pending = pendingDelete.value
  if (!pending) return undefined
  const one = softDelete.value ? 'knit.admin.list.trashOneDescription' : 'knit.admin.list.deleteOneDescription'
  const many = softDelete.value ? 'knit.admin.list.trashManyDescription' : 'knit.admin.list.deleteManyDescription'
  const text = pending.ids.length === 1
    ? t(one, { name: pending.label })
    : t(many, { count: counted(pending.ids.length) })
  return pending.skipped ? `${text} ${t('knit.admin.list.skippedRows', { count: pending.skipped }, pending.skipped)}` : text
})

async function confirmDelete(): Promise<void> {
  if (!pendingDelete.value) return
  deleting.value = true
  try {
    // Widen to `string`: the typed-route matcher can't infer methods for dynamic segments.
    const url: string = `/api/_admin/${slug.value}`
    const { deleted } = await $fetch<AdminBulkDeleteResponse>(url, {
      method: 'DELETE',
      body: { ids: pendingDelete.value.ids },
    })
    toast.add({ title: t(softDelete.value ? 'knit.admin.list.trashed' : 'knit.admin.list.deleted', { count: counted(deleted) }), color: 'success', icon: 'i-lucide-trash-2' })
    pendingDelete.value = null
    if (page.value > 1 && (list.value?.items.length ?? 0) <= deleted) page.value -= 1
    await Promise.all([refresh(), refreshAdminIndex()])
  }
  catch (error) {
    toast.add({ title: t('knit.admin.list.deleteFailed'), description: adminParseError(error).message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    deleting.value = false
  }
}

// ── Trash (soft-delete models): restore, or delete permanently ─────────────────────────────
const restoring = ref(false)
async function restoreRows(rows: AdminRow[]): Promise<void> {
  const allowed = rows.filter(canChangeRow)
  if (!allowed.length) {
    toast.add({ title: t('knit.admin.list.noneAllowed', { count: rows.length }, rows.length), color: 'warning', icon: 'i-lucide-lock' })
    return
  }
  restoring.value = true
  try {
    const url: string = `/api/_admin/${slug.value}/_restore`
    const { restored } = await $fetch<AdminBulkRestoreResponse>(url, { method: 'POST', body: { ids: allowed.map(rowId) } })
    toast.add({ title: t('knit.admin.list.restored', { count: counted(restored) }), color: 'success', icon: 'i-lucide-undo-2' })
    if (page.value > 1 && (list.value?.items.length ?? 0) <= restored) page.value -= 1
    await Promise.all([refresh(), refreshAdminIndex()])
  }
  catch (error) {
    toast.add({ title: t('knit.admin.list.restoreFailed'), description: adminParseError(error).message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    restoring.value = false
  }
}

const pendingPurge = ref<{ ids: (string | number)[], label: string } | null>(null)
const purging = ref(false)
const purgeOpen = computed({
  get: () => pendingPurge.value !== null,
  set: (open) => {
    if (!open) pendingPurge.value = null
  },
})
function askPurge(rows: AdminRow[]): void {
  const allowed = rows.filter(canDeleteRow)
  if (!allowed.length) {
    toast.add({ title: t('knit.admin.list.noneAllowed', { count: rows.length }, rows.length), color: 'warning', icon: 'i-lucide-lock' })
    return
  }
  pendingPurge.value = { ids: allowed.map(rowId), label: rowLabel(allowed[0]!) }
}
async function confirmPurge(): Promise<void> {
  if (!pendingPurge.value) return
  purging.value = true
  try {
    const url: string = `/api/_admin/${slug.value}/_trash`
    const { deleted } = await $fetch<AdminBulkDeleteResponse>(url, { method: 'DELETE', body: { ids: pendingPurge.value.ids } })
    toast.add({ title: t('knit.admin.list.purged', { count: counted(deleted) }), color: 'success', icon: 'i-lucide-trash-2' })
    pendingPurge.value = null
    if (page.value > 1 && (list.value?.items.length ?? 0) <= deleted) page.value -= 1
    await Promise.all([refresh(), refreshAdminIndex()])
  }
  catch (error) {
    toast.add({ title: t('knit.admin.list.deleteFailed'), description: adminParseError(error).message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    purging.value = false
  }
}

// ── Admin actions ────────────────────────────────────────────────────────
const pendingAction = ref<{ action: AdminActionMeta, ids: (string | number)[] } | null>(null)
const runningAction = ref(false)
const actionOpen = computed({
  get: () => pendingAction.value !== null,
  set: (open) => {
    if (!open) pendingAction.value = null
  },
})

const actionItems = computed<DropdownMenuItem[][]>(() => {
  const m = meta.value
  if (!m) return []
  const groups: DropdownMenuItem[][] = []
  if (m.actions.length) {
    groups.push(m.actions.map(action => ({
      label: action.label,
      icon: action.icon,
      color: action.color,
      onSelect: () => askAction(action),
    })))
  }
  if (m.permissions.delete) {
    groups.push([{ label: t('knit.admin.list.deleteSelected'), icon: 'i-lucide-trash-2', color: 'error', onSelect: () => askDelete(selectedRows.value) }])
  }
  return groups
})

function askAction(action: AdminActionMeta): void {
  // Actions change rows: only the ones the row-level policy lets the user change.
  const selected = selectedRows.value
  const ids = selected.filter(canChangeRow).map(rowId)
  if (!selected.length) return
  if (!ids.length) {
    toast.add({ title: t('knit.admin.list.noneAllowed', { count: selected.length }, selected.length), color: 'warning', icon: 'i-lucide-lock' })
    return
  }
  if (ids.length < selected.length) {
    toast.add({ title: t('knit.admin.list.skippedRows', { count: selected.length - ids.length }, selected.length - ids.length), color: 'neutral', icon: 'i-lucide-lock' })
  }
  if (action.confirm) pendingAction.value = { action, ids }
  else void runAction(action, ids)
}

async function runAction(action: AdminActionMeta, ids: (string | number)[]): Promise<void> {
  runningAction.value = true
  try {
    const url: string = `/api/_admin/${slug.value}/_actions/${action.name}`
    const response = await $fetch<AdminActionResponse>(url, { method: 'POST', body: { ids } })
    toast.add({ title: actionMessage(slug.value, 'actions', action.name, response), color: 'success', icon: action.icon ?? 'i-lucide-circle-check' })
    pendingAction.value = null
    await Promise.all([refresh(), refreshAdminIndex()])
  }
  catch (error) {
    toast.add({ title: t('knit.admin.list.actionFailed', { action: action.label }), description: adminParseError(error).message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    runningAction.value = false
  }
}

// ── Columns ─────────────────────────────────────────────────────────────────────────────────
const fieldsByKey = computed(() => new Map((meta.value?.fields ?? []).map(f => [f.key, f])))
const computedByName = computed(() => new Map((meta.value?.computedColumns ?? []).map(c => [c.name, c])))

function toggleSort(key: string): void {
  sort.value = sort.value === key ? `-${key}` : sort.value === `-${key}` ? undefined : key
}

function sortIcon(key: string): string {
  if (sort.value === key) return 'i-lucide-arrow-up-narrow-wide'
  if (sort.value === `-${key}`) return 'i-lucide-arrow-down-wide-narrow'
  return 'i-lucide-arrow-up-down'
}

function rowActions(row: AdminRow): DropdownMenuItem[][] {
  const m = meta.value!
  if (trash.value) {
    const items: DropdownMenuItem[][] = [[{ label: t('knit.admin.list.history'), icon: 'i-lucide-history', to: `${editPath(row)}/history` }]]
    if (canChangeRow(row)) items[0]!.unshift({ label: t('knit.admin.list.restore'), icon: 'i-lucide-undo-2', onSelect: () => void restoreRows([row]) })
    if (m.canHardDelete && canDeleteRow(row)) items.push([{ label: t('knit.admin.list.deletePermanently'), icon: 'i-lucide-trash-2', color: 'error', onSelect: () => askPurge([row]) }])
    return items
  }
  const siteUrl = list.value?.siteUrls[String(rowId(row))]
  const items: DropdownMenuItem[][] = [[
    { label: canChangeRow(row) ? t('knit.common.edit') : t('knit.common.view'), icon: canChangeRow(row) ? 'i-lucide-pencil' : 'i-lucide-eye', to: editPath(row) },
    { label: t('knit.admin.list.history'), icon: 'i-lucide-history', to: `${editPath(row)}/history` },
    ...(siteUrl ? [{ label: t('knit.admin.list.viewOnSite'), icon: 'i-lucide-external-link', to: siteUrl, target: '_blank' }] : []),
  ]]
  if (canDeleteRow(row)) {
    items.push([{ label: t('knit.common.delete'), icon: 'i-lucide-trash-2', color: 'error', onSelect: () => askDelete([row]) }])
  }
  return items
}

const columns = computed<TableColumn<AdminRow>[]>(() => {
  const m = meta.value
  if (!m) return []

  /** The first column links to the change form. */
  const firstColumnLink = (row: AdminRow, cell: VNode): VNode =>
    // Rows in the trash have no change form (restore them first).
    trash.value ? cell : h(NuxtLink, { to: editPath(row), class: 'font-medium text-highlighted hover:text-primary' }, () => cell)

  /** A computed column (`listDisplay: [{ name, value }]`): its value from `list.computed`, not sortable. */
  const computedColumn = (column: AdminComputedColumnMeta, index: number): TableColumn<AdminRow> => ({
    id: column.name,
    header: () => h('span', { class: 'font-semibold text-toned' }, column.label),
    cell: ({ row }) => {
      const value = list.value?.computed?.[String(rowId(row.original))]?.[column.name] ?? null
      const empty = value === null || value === undefined || value === ''
      const text = empty ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
      const cell = column.component
        ? h(AdminExtension, { name: column.component.name, value, row: row.original, column, ...column.component.props })
        : empty ? h('span', { class: 'text-dimmed' }, '—') : h('span', { class: 'block max-w-xs truncate', title: text }, text)
      return index === 0 ? firstColumnLink(row.original, cell) : cell
    },
  })

  const fieldColumn = (field: AdminFieldMeta, index: number): TableColumn<AdminRow> => ({
    id: field.key,
    accessorKey: field.key,
    header: () =>
      h(UButton, {
        'color': 'neutral',
        'variant': 'ghost',
        'size': 'sm',
        'label': field.label,
        'trailingIcon': sortIcon(field.key),
        'class': ['-mx-2.5 font-semibold', sort.value?.replace(/^-/, '') === field.key ? 'text-highlighted' : 'text-toned'],
        'aria-label': t('knit.admin.list.sortBy', { field: field.label }),
        'onClick': () => toggleSort(field.key),
      }),
    cell: ({ row }) => {
      const value = row.original[field.key]
      if (index > 0 && !trash.value && canChangeRow(row.original) && m.listEditable.includes(field.key)) {
        return h(AdminEditableCell, {
          field,
          value,
          slug: slug.value,
          id: rowId(row.original),
          rowLabel: rowLabel(row.original),
          onSaved: () => refresh(),
        })
      }
      const cell = h(AdminCellValue, { field, value, relationLabel: list.value?.labels[field.key]?.[String(value)] })
      if (index !== 0 || trash.value) return cell
      // The first column links to the change form; a lock marks rows the row-level policy keeps read-only.
      const link = firstColumnLink(row.original, cell)
      if (!list.value?.access || canChangeRow(row.original)) return link
      return h('span', { class: 'inline-flex items-center gap-1.5' }, [
        h(UTooltip, { text: t('knit.admin.list.rowReadOnly', params.value) }, () =>
          h(UIcon, { 'name': 'i-lucide-lock', 'class': 'size-3.5 shrink-0 text-dimmed', 'aria-label': t('knit.admin.list.rowReadOnly', params.value) })),
        link,
      ])
    },
  })

  // In the trash, the soft-delete field shows when each row was deleted.
  const deletedField = trash.value && m.softDelete && !m.listDisplay.includes(m.softDelete) ? [m.softDelete] : []
  const dataColumns: TableColumn<AdminRow>[] = [...m.listDisplay, ...deletedField].flatMap((key, index): TableColumn<AdminRow>[] => {
    const field = fieldsByKey.value.get(key)
    if (field) return [fieldColumn(field, index)]
    const column = computedByName.value.get(key)
    return column ? [computedColumn(column, index)] : []
  })

  const selectColumn: TableColumn<AdminRow> = {
    id: 'select',
    header: ({ table }) =>
      h(UCheckbox, {
        'modelValue': table.getIsSomePageRowsSelected() ? 'indeterminate' : table.getIsAllPageRowsSelected(),
        'onUpdate:modelValue': (value: boolean | 'indeterminate') => table.toggleAllPageRowsSelected(!!value),
        'aria-label': t('knit.admin.list.selectAll'),
      }),
    cell: ({ row }) =>
      h(UCheckbox, {
        'modelValue': row.getIsSelected(),
        'onUpdate:modelValue': (value: boolean | 'indeterminate') => row.toggleSelected(!!value),
        'aria-label': t('knit.admin.list.selectRow', { name: rowLabel(row.original) }),
      }),
    meta: { class: { th: 'w-10', td: 'w-10' } },
  }

  const actionsColumn: TableColumn<AdminRow> = {
    id: 'actions',
    header: () => h('span', { class: 'sr-only' }, t('knit.admin.list.rowActions')),
    cell: ({ row }) =>
      h(UDropdownMenu, { items: rowActions(row.original), content: { align: 'end' } }, () =>
        h(UButton, {
          'icon': 'i-lucide-ellipsis-vertical',
          'color': 'neutral',
          'variant': 'ghost',
          'size': 'sm',
          'aria-label': t('knit.admin.list.actionsFor', { name: rowLabel(row.original) }),
        })),
    meta: { class: { th: 'w-12', td: 'w-12 text-right' } },
  }

  const selectable = trash.value ? m.permissions.update || m.canHardDelete : m.permissions.delete || m.actions.length
  return [...(selectable ? [selectColumn] : []), ...dataColumns, actionsColumn]
})

// ── Empty state & keyboard shortcuts ────────────────────────────────────────────────────────
const emptyDescription = computed<string | undefined>(() => {
  if (trash.value && !q.value && !activeFilterCount.value) return t('knit.admin.list.trashEmptyDescription', params.value)
  if (q.value) return t('knit.admin.list.nothingMatches', { query: q.value })
  if (activeFilterCount.value) return t('knit.admin.list.noFilterMatches')
  return meta.value?.permissions.create ? t('knit.admin.list.createFirst', params.value) : undefined
})

const emptyActions = computed<ButtonProps[]>(() => {
  const m = meta.value
  if (q.value || activeFilterCount.value) {
    return [{
      label: t('knit.admin.list.clearFilters'),
      icon: 'i-lucide-x',
      color: 'neutral',
      variant: 'outline',
      onClick: () => {
        search.value = ''
        filters.value = {}
      },
    }]
  }
  if (trash.value) return [{ label: t('knit.admin.list.backToList', params.value), icon: 'i-lucide-arrow-left', color: 'neutral', variant: 'outline', onClick: () => { trash.value = false } }]
  if (m?.permissions.create) return [{ label: t('knit.admin.list.addFirst', params.value), icon: 'i-lucide-plus', to: addTo.value }]
  return []
})

const searchInput = useTemplateRef('searchInput')

defineShortcuts({
  '/': () => searchInput.value?.inputRef?.focus(),
  'n': () => {
    if (meta.value?.permissions.create) void navigateTo(addTo.value)
  },
  'escape': {
    usingInput: 'search',
    handler: () => {
      search.value = ''
      searchInput.value?.inputRef?.blur()
    },
  },
})
</script>

<template>
  <UDashboardPanel :id="`admin-list-${slug}`">
    <template #header>
      <AdminNavbar :breadcrumbs="breadcrumbs">
        <template #right>
          <UButton
            v-if="meta?.permissions.create"
            :to="addTo"
            icon="i-lucide-plus"
            :label="t('knit.admin.nav.add', params)"
          >
            <template #trailing>
              <UKbd value="n" class="hidden bg-inverted/15 text-inverted ring-0 sm:inline-flex" />
            </template>
          </UButton>
        </template>
      </AdminNavbar>

      <UDashboardToolbar>
        <template #left>
          <USwitch
            v-if="meta?.softDelete"
            v-model="trash"
            :label="t('knit.admin.list.trash')"
            :title="t('knit.admin.list.trashHint', params)"
            size="sm"
            class="shrink-0"
          />
          <USwitch
            v-if="meta?.ownerField"
            v-model="mine"
            :label="t('knit.admin.list.mine')"
            :title="t('knit.admin.list.mineHint', params)"
            size="sm"
            class="shrink-0"
          />
          <UInput
            v-if="meta?.searchFields.length || meta?.fullTextSearch"
            ref="searchInput"
            v-model="search"
            name="search"
            icon="i-lucide-search"
            :placeholder="t('knit.admin.list.search', params)"
            :loading="status === 'pending' && !!q"
            class="w-full max-w-xs sm:w-72"
          >
            <template #trailing>
              <UKbd v-if="!search" value="/" />
              <UButton
                v-else
                color="neutral"
                variant="link"
                size="sm"
                icon="i-lucide-x"
                :aria-label="t('knit.admin.list.clearSearch')"
                @click="search = ''"
              />
            </template>
          </UInput>
          <span v-else class="text-sm text-muted">{{ meta?.labelPlural }}</span>
        </template>

        <template #right>
          <Transition
            enter-active-class="transition duration-150"
            enter-from-class="opacity-0 translate-y-1"
            leave-active-class="transition duration-100"
            leave-to-class="opacity-0"
          >
            <div v-if="selectedRows.length && trash" class="flex items-center gap-1.5">
              <UButton
                v-if="meta?.permissions.update"
                color="primary"
                variant="soft"
                icon="i-lucide-undo-2"
                :label="t('knit.admin.list.restore')"
                :loading="restoring"
                @click="restoreRows(selectedRows)"
              />
              <UButton
                v-if="meta?.canHardDelete"
                color="error"
                variant="soft"
                icon="i-lucide-trash-2"
                :label="t('knit.admin.list.deletePermanently')"
                @click="askPurge(selectedRows)"
              />
            </div>
            <div v-else-if="selectedRows.length" class="flex items-center gap-1.5">
              <UDropdownMenu v-if="meta?.actions.length" :items="actionItems" :content="{ align: 'end' }">
                <UButton
                  color="primary"
                  variant="soft"
                  icon="i-lucide-zap"
                  trailing-icon="i-lucide-chevron-down"
                  :label="t('knit.admin.list.actionsCount', { count: n(selectedRows.length) })"
                  :loading="runningAction"
                />
              </UDropdownMenu>
              <UButton
                v-if="meta?.permissions.delete"
                color="error"
                variant="soft"
                icon="i-lucide-trash-2"
                :label="meta?.actions.length ? t('knit.common.delete') : t('knit.admin.list.deleteCount', { count: n(selectedRows.length) }, selectedRows.length)"
                @click="askDelete(selectedRows)"
              />
            </div>
          </Transition>
          <UDropdownMenu :items="exportItems" :content="{ align: 'end' }">
            <UButton color="neutral" variant="ghost" icon="i-lucide-download" :label="t('knit.admin.list.exportLabel')" class="hidden sm:inline-flex" />
          </UDropdownMenu>
          <USelect
            v-model="perPage"
            :items="perPageItems"
            value-key="value"
            color="neutral"
            variant="ghost"
            :aria-label="t('knit.admin.list.rowsPerPage')"
            class="hidden w-32 sm:flex"
          />
        </template>
      </UDashboardToolbar>

      <UDashboardToolbar v-if="meta?.listFilter.length" :ui="{ root: 'h-auto min-h-12' }">
        <AdminFilterBar v-model="filters" :meta="meta" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <AdminDateHierarchy v-if="list?.dateHierarchy" :data="list.dateHierarchy" @select="selectDate" />

      <UTable
        v-model:row-selection="rowSelection"
        :data="list?.items ?? []"
        :columns="columns"
        :loading="status === 'pending'"
        sticky
        class="min-h-0 flex-1 rounded-lg border border-default"
        :ui="{
          base: 'table-fixed border-separate border-spacing-0',
          thead: '[&>tr]:bg-elevated/50 [&>tr]:after:content-none',
          tbody: '[&>tr]:last:[&>td]:border-b-0',
          th: 'py-2 border-b border-default first:rounded-tl-lg last:rounded-tr-lg',
          td: adminConfig.density === 'compact' ? 'border-b border-default py-2' : 'border-b border-default',
          tr: 'hover:bg-elevated/40 data-[selected=true]:bg-primary/5',
        }"
      >
        <template #empty>
          <UEmpty
            v-if="listError"
            icon="i-lucide-cloud-alert"
            :title="t('knit.admin.list.loadFailed', params)"
            :description="adminParseError(listError).message"
            :actions="[{ label: t('knit.common.retry'), icon: 'i-lucide-refresh-cw', color: 'neutral', variant: 'outline', onClick: () => refresh() }]"
            variant="naked"
            class="py-12"
          />
          <UEmpty
            v-else
            :icon="q || activeFilterCount ? 'i-lucide-search-x' : trash ? 'i-lucide-trash' : meta?.icon"
            :title="q || activeFilterCount ? t('knit.admin.list.noMatchesTitle') : trash ? t('knit.admin.list.trashEmpty') : t('knit.admin.list.noneYet', params)"
            v-bind="emptyDescription !== undefined ? { description: emptyDescription } : {}"
            :actions="emptyActions"
            variant="naked"
            class="py-12"
          />
        </template>
      </UTable>

      <div v-if="total > 0 || page > 1" class="flex shrink-0 flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <p class="tabular-nums">
          <template v-if="selectedRows.length">{{ t('knit.admin.list.selected', { count: n(selectedRows.length) }, selectedRows.length) }} · </template>
          {{ isCounted ? t('knit.admin.list.showing', { start: n(rangeStart), end: n(rangeEnd), total: counted(total) }) : t('knit.admin.list.showingUncounted', { start: n(rangeStart), end: n(rangeEnd) }) }}
        </p>
        <div v-if="!isCounted && (page > 1 || list?.hasMore)" class="flex items-center gap-2" data-testid="uncounted-pagination">
          <UButton :label="t('knit.admin.list.previous')" icon="i-lucide-chevron-left" color="neutral" variant="outline" size="sm" :disabled="page <= 1" @click="page -= 1" />
          <UButton :label="t('knit.admin.list.next')" trailing-icon="i-lucide-chevron-right" color="neutral" variant="outline" size="sm" :disabled="!list?.hasMore" @click="page += 1" />
        </div>
        <UPagination
          v-else-if="isCounted && total > perPage"
          v-model:page="page"
          :total="total"
          :items-per-page="perPage"
          :sibling-count="1"
          show-edges
        />
      </div>

      <UModal
        v-model:open="actionOpen"
        :title="pendingAction ? t('knit.admin.list.actionConfirmTitle', { action: pendingAction.action.label }) : ''"
        v-bind="pendingAction ? { description: t('knit.admin.list.actionSelected', { count: counted(pendingAction.ids.length) }) } : {}"
        :ui="{ footer: 'justify-end' }"
      >
        <template #body>
          <p class="text-sm text-default">{{ pendingAction && meta?.actions.find(a => a.name === pendingAction?.action.name)?.confirm }}</p>
        </template>
        <template #footer="{ close }">
          <UButton color="neutral" variant="ghost" :label="t('knit.common.cancel')" @click="close" />
          <UButton
            :color="pendingAction?.action.color ?? 'primary'"
            :icon="pendingAction?.action.icon"
            :label="pendingAction?.action.label ?? t('knit.common.run')"
            :loading="runningAction"
            @click="pendingAction && runAction(pendingAction.action, pendingAction.ids)"
          />
        </template>
      </UModal>

      <UModal
        v-model:open="deleteOpen"
        :title="pendingDelete && pendingDelete.ids.length > 1 ? t('knit.admin.list.deleteManyTitle', { count: counted(pendingDelete.ids.length) }) : t('knit.admin.list.deleteOneTitle', params)"
        v-bind="deleteDescription !== undefined ? { description: deleteDescription } : {}"
        :ui="{ footer: 'justify-end' }"
      >
        <template v-if="!softDelete" #body>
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
          <UButton color="error" icon="i-lucide-trash-2" :label="t('knit.common.delete')" :loading="deleting" @click="confirmDelete" />
        </template>
      </UModal>

      <UModal
        v-model:open="purgeOpen"
        :title="pendingPurge && pendingPurge.ids.length > 1 ? t('knit.admin.list.purgeManyTitle', { count: counted(pendingPurge.ids.length) }) : t('knit.admin.list.purgeOneTitle', params)"
        :description="pendingPurge && pendingPurge.ids.length > 1 ? t('knit.admin.list.purgeManyDescription', { count: counted(pendingPurge.ids.length) }) : t('knit.admin.list.purgeOneDescription', { name: pendingPurge?.label ?? '' })"
        :ui="{ footer: 'justify-end' }"
      >
        <template #body>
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
          <UButton color="error" icon="i-lucide-trash-2" :label="t('knit.admin.list.deletePermanently')" :loading="purging" @click="confirmPurge" />
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
