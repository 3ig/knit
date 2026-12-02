<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'
import type { AdminLogResponse, AdminModelMeta, AdminRow } from '#knit/admin-types'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const { t, locale } = useI18n()
const { localizeMeta, modelParams } = useAdminI18n()
const slug = computed(() => String(route.params['model']))
const id = computed(() => String(route.params['id']))
const base = computed(() => `/api/_admin/${slug.value}/${encodeURIComponent(id.value)}`)

const { data: rawMeta, error: metaError } = await useFetch<AdminModelMeta>(() => `/api/_admin/${slug.value}/_meta`)
if (metaError.value || !rawMeta.value) {
  const statusCode = metaError.value?.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, t('knit.admin.errors.unknownModel')), fatal: true })
}
const meta = computed(() => (rawMeta.value ? localizeMeta(rawMeta.value) : null))
const params = computed(() => modelParams(meta.value))

// The object may have been deleted; history is still available.
const { data: record } = await useFetch<AdminRow>(base)
const { data: history, status } = await useFetch<AdminLogResponse>(() => `${base.value}/history`)

const title = computed(() => {
  const fromRecord = record.value?.[meta.value?.displayField ?? '']
  const fromLog = history.value?.entries[0]?.objectRepr
  return String(fromRecord ?? fromLog ?? t('knit.admin.form.fallbackTitle', { ...params.value, id: id.value }))
})
useHead({ title: () => t('knit.admin.history.pageTitle', { name: title.value }) })

// Field-level changes (models with `history` in their meta): labels from the model, values as text.
const REDACTED = '[redacted]'
const fieldName = (key: string): string => meta.value?.fields.find(f => f.key === key)?.label
  ?? key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase())
function shownValue(value: unknown): { text: string, muted: boolean } {
  if (value === null || value === undefined || value === '') return { text: t('knit.admin.history.emptyValue'), muted: true }
  if (value === REDACTED) return { text: t('knit.admin.history.hidden'), muted: true }
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return { text: text.length > 160 ? `${text.slice(0, 159)}…` : text, muted: false }
}

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
  { label: t('knit.admin.breadcrumb'), to: '/admin' },
  { label: meta.value?.labelPlural ?? '', to: `/admin/${slug.value}` },
  { label: title.value, ...(record.value ? { to: `/admin/${slug.value}/${encodeURIComponent(id.value)}` } : {}) },
  { label: t('knit.admin.history.title') },
])
</script>

<template>
  <UDashboardPanel :id="`admin-history-${slug}`">
    <template #header>
      <AdminNavbar :breadcrumbs="breadcrumbs">
        <template #right>
          <UButton
            v-if="record"
            :to="`/admin/${slug}/${encodeURIComponent(id)}`"
            icon="i-lucide-arrow-left"
            :label="t('knit.admin.history.back', params)"
            color="neutral"
            variant="ghost"
          />
        </template>
      </AdminNavbar>
    </template>

    <template #body>
      <div class="mx-auto w-full max-w-4xl space-y-4">
        <div>
          <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.admin.history.heading') }}</h1>
          <p class="mt-1 text-sm text-muted">
            {{ t('knit.admin.history.intro', { name: title }) }}
            <template v-if="!record">{{ t('knit.admin.history.gone', params) }}</template>
          </p>
        </div>

        <UCard :ui="{ body: 'p-0 sm:p-0' }">
          <ol v-if="history?.entries.length" class="divide-y divide-default">
            <li v-for="entry in history.entries" :key="`${entry.source ?? 'admin'}-${entry.id}`" class="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <AdminActionFlagBadge :flag="entry.actionFlag" class="mt-0.5" />
              <div class="min-w-0 flex-1">
                <p class="text-sm text-highlighted"><AdminLogMessage :entry="entry" /></p>
                <p class="text-xs text-muted">
                  {{ entry.userLabel ?? t('knit.common.unknownUser') }} ·
                  <NuxtTime :datetime="entry.actionTime" :locale="locale" date-style="medium" time-style="short" />
                  <template v-if="entry.source === 'history'"> · {{ t('knit.admin.history.outsideAdmin') }}</template>
                </p>
                <table v-if="entry.changes && Object.keys(entry.changes).length" class="mt-2 w-full table-fixed text-xs">
                  <thead class="text-left text-muted">
                    <tr>
                      <th class="w-1/4 py-1 pr-2 font-medium">{{ t('knit.admin.history.field') }}</th>
                      <th class="py-1 pr-2 font-medium">{{ t('knit.admin.history.before') }}</th>
                      <th class="py-1 font-medium">{{ t('knit.admin.history.after') }}</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-default">
                    <tr v-for="(pair, key) in entry.changes" :key="key" class="align-top">
                      <td class="py-1 pr-2 text-toned">{{ fieldName(String(key)) }}</td>
                      <td class="py-1 pr-2 break-words" :class="shownValue(pair[0]).muted ? 'text-dimmed italic' : 'text-default line-through decoration-error/50'">{{ shownValue(pair[0]).text }}</td>
                      <td class="py-1 break-words" :class="shownValue(pair[1]).muted ? 'text-dimmed italic' : 'text-highlighted'">{{ shownValue(pair[1]).text }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </li>
          </ol>
          <UEmpty
            v-else-if="status !== 'pending'"
            icon="i-lucide-history"
            :title="t('knit.admin.history.empty')"
            :description="t('knit.admin.history.emptyDescription')"
            variant="naked"
            class="py-12"
          />
        </UCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
