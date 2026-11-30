<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'
import type { AdminLogResponse, AdminModelMeta, AdminRow } from '#framework/admin-types'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const slug = computed(() => String(route.params.model))
const id = computed(() => String(route.params.id))
const base = computed(() => `/api/_admin/${slug.value}/${encodeURIComponent(id.value)}`)

const { data: meta, error: metaError } = await useFetch<AdminModelMeta>(() => `/api/_admin/${slug.value}/_meta`)
if (metaError.value || !meta.value) {
  const statusCode = metaError.value?.statusCode ?? 404
  throw createError({ statusCode, statusMessage: adminErrorMessage(statusCode, 'Unknown admin model'), fatal: true })
}

// The object may have been deleted; history is still available.
const { data: record } = await useFetch<AdminRow>(base)
const { data: history, status } = await useFetch<AdminLogResponse>(() => `${base.value}/history`)

const title = computed(() => {
  const fromRecord = record.value?.[meta.value?.displayField ?? '']
  const fromLog = history.value?.entries[0]?.objectRepr
  return String(fromRecord ?? fromLog ?? `${meta.value?.label} ${id.value}`)
})
useHead({ title: () => `History · ${title.value}` })

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
  { label: 'Admin', to: '/admin' },
  { label: meta.value?.labelPlural ?? '', to: `/admin/${slug.value}` },
  { label: title.value, to: record.value ? `/admin/${slug.value}/${encodeURIComponent(id.value)}` : undefined },
  { label: 'History' },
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
            :label="`Back to ${meta?.label.toLowerCase()}`"
            color="neutral"
            variant="ghost"
          />
        </template>
      </AdminNavbar>
    </template>

    <template #body>
      <div class="mx-auto w-full max-w-4xl space-y-4">
        <div>
          <h1 class="text-xl font-semibold text-highlighted">Change history</h1>
          <p class="mt-1 text-sm text-muted">
            Every change made to “{{ title }}” through the admin, newest first.
            <template v-if="!record">This {{ meta?.label.toLowerCase() }} no longer exists.</template>
          </p>
        </div>

        <UCard :ui="{ body: 'p-0 sm:p-0' }">
          <ol v-if="history?.entries.length" class="divide-y divide-default">
            <li v-for="entry in history.entries" :key="entry.id" class="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <AdminActionFlagBadge :flag="entry.actionFlag" class="mt-0.5" />
              <div class="min-w-0 flex-1">
                <p class="text-sm text-highlighted"><AdminLogMessage :entry="entry" /></p>
                <p class="text-xs text-muted">
                  {{ entry.userLabel ?? 'Unknown user' }} ·
                  <NuxtTime :datetime="entry.actionTime" date-style="medium" time-style="short" />
                </p>
              </div>
            </li>
          </ol>
          <UEmpty
            v-else-if="status !== 'pending'"
            icon="i-lucide-history"
            title="No history yet"
            description="Changes made through the admin will appear here."
            variant="naked"
            class="py-12"
          />
        </UCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
