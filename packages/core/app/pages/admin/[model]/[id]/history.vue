<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'
import type { AdminLogResponse, AdminModelMeta, AdminRow } from '#framework/admin-types'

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
            <li v-for="entry in history.entries" :key="entry.id" class="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <AdminActionFlagBadge :flag="entry.actionFlag" class="mt-0.5" />
              <div class="min-w-0 flex-1">
                <p class="text-sm text-highlighted"><AdminLogMessage :entry="entry" /></p>
                <p class="text-xs text-muted">
                  {{ entry.userLabel ?? t('knit.common.unknownUser') }} ·
                  <NuxtTime :datetime="entry.actionTime" :locale="locale" date-style="medium" time-style="short" />
                </p>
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
