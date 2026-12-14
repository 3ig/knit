<script setup lang="ts">
import type { AdminLogResponse } from '#knit/admin-types'

definePageMeta({ layout: 'admin' })

const { t, n, locale } = useI18n()
useHead({ title: () => t('knit.admin.dashboard.title') })

const { groups, models, cards } = await useAdminIndex()
/** Dashboard card widths: a quarter, half or the whole row on wide screens. */
const CARD_SIZES = { sm: '', md: 'sm:col-span-2', lg: 'sm:col-span-2 xl:col-span-4' } as const
const { user } = useAuth()
const config = useAdminConfig()
const { modelLabel, modelParams, countOf } = useAdminI18n()

// The "Recent actions" box.
const { data: recent } = await useFetch<AdminLogResponse>('/api/_admin/_log', { query: { limit: 10 } })
const objectPath = (model: string, objectId: string): string => `/admin/${model}/${encodeURIComponent(objectId)}`

const totalRecords = computed(() => models.value.reduce((sum, m) => sum + (m.count ?? 0), 0))
const summary = computed(() => t('knit.admin.dashboard.summary', {
  models: t('knit.admin.dashboard.models', { count: n(models.value.length) }, models.value.length),
  apps: t('knit.admin.dashboard.apps', { count: n(groups.value.length) }, groups.value.length),
  records: t('knit.admin.dashboard.records', { count: n(totalRecords.value) }, totalRecords.value),
}))

const tips = computed(() => [
  { keys: ['meta', 'k'], label: t('knit.admin.dashboard.tips.search') },
  { keys: ['n'], label: t('knit.admin.dashboard.tips.add') },
  { keys: ['/'], label: t('knit.admin.dashboard.tips.focusSearch') },
  { keys: ['meta', 's'], label: t('knit.admin.dashboard.tips.save') },
])
</script>

<template>
  <UDashboardPanel id="admin-dashboard">
    <template #header>
      <AdminNavbar :title="t('knit.admin.dashboard.title')" />
    </template>

    <template #body>
      <div class="mx-auto w-full max-w-6xl space-y-10">
        <header class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="text-2xl font-semibold text-highlighted">
              {{ user?.name ? t('knit.admin.dashboard.welcomeName', { name: user.name }) : t('knit.admin.dashboard.welcome') }}
            </h1>
            <p class="mt-1 text-sm text-muted">{{ summary }}</p>
          </div>
          <UButton :to="config.siteUrl" target="_blank" icon="i-lucide-external-link" color="neutral" variant="outline" :label="t('knit.admin.nav.viewSite')" />
        </header>

        <section v-if="cards.length" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" :aria-label="t('knit.admin.dashboard.cards')">
          <div v-for="card in cards" :key="card.name" :class="CARD_SIZES[card.size] ?? ''">
            <AdminDashboardCard :card="card" />
          </div>
        </section>

        <section v-for="group in groups.filter(g => g.models.length)" :key="group.name" class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-muted">{{ group.label }}</h2>
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <UCard
              v-for="m in group.models"
              :key="m.slug"
              class="group relative transition hover:ring-primary/40"
              :ui="{ body: 'flex items-center gap-4 sm:p-5' }"
            >
              <span class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <UIcon :name="m.icon" class="size-5" />
              </span>
              <div class="min-w-0 flex-1">
                <NuxtLink :to="`/admin/${m.slug}`" class="font-medium text-highlighted after:absolute after:inset-0 focus-visible:outline-none">
                  {{ m.labelPlural }}
                </NuxtLink>
                <p v-if="m.unmigrated" class="flex items-center gap-1 text-sm text-warning">
                  <UIcon name="i-lucide-triangle-alert" class="size-3.5 shrink-0" />
                  {{ t('knit.admin.dashboard.unmigrated') }}
                </p>
                <p v-else-if="m.count !== null" class="text-sm text-muted tabular-nums" :title="m.approximate ? t('knit.admin.dashboard.approximate') : undefined">
                  {{ m.approximate ? '≈ ' : '' }}{{ countOf(m, m.count) }}
                </p>
              </div>
              <UTooltip v-if="m.permissions.create && !m.unmigrated" :text="t('knit.admin.nav.add', modelParams(m))">
                <UButton
                  :to="m.addPage ?? `/admin/${m.slug}/new`"
                  icon="i-lucide-plus"
                  color="neutral"
                  variant="ghost"
                  class="relative z-10"
                  :aria-label="t('knit.admin.nav.add', modelParams(m))"
                />
              </UTooltip>
            </UCard>
          </div>
        </section>

        <UEmpty
          v-if="!models.length"
          icon="i-lucide-inbox"
          :title="t('knit.admin.dashboard.noModels')"
          :description="t('knit.admin.dashboard.noModelsDescription')"
        />

        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-xs font-semibold uppercase tracking-wider text-muted">{{ t('knit.admin.dashboard.recentActions') }}</h2>
            <ULink to="/admin/log-entries" class="text-xs text-muted hover:text-highlighted">{{ t('knit.admin.dashboard.viewAll') }}</ULink>
          </div>
          <UCard :ui="{ body: 'p-0 sm:p-0' }">
            <ul v-if="recent?.entries.length" class="divide-y divide-default">
              <li v-for="entry in recent.entries" :key="entry.id" class="flex items-start gap-3 px-4 py-3 sm:px-5">
                <AdminActionFlagBadge :flag="entry.actionFlag" class="mt-0.5 shrink-0" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm">
                    <span v-if="entry.actionFlag === 'delete'" class="font-medium text-highlighted">{{ entry.objectRepr }}</span>
                    <NuxtLink v-else :to="objectPath(entry.model, entry.objectId)" class="font-medium text-highlighted hover:text-primary">
                      {{ entry.objectRepr }}
                    </NuxtLink>
                    <span class="text-muted"> · {{ modelLabel(entry.model, entry.modelLabel) }}</span>
                  </p>
                  <p class="truncate text-xs text-muted">
                    <AdminLogMessage :entry="entry" /> · {{ entry.userLabel ?? t('knit.common.unknownUser') }} ·
                    <NuxtTime :datetime="entry.actionTime" :locale="locale" relative />
                  </p>
                </div>
                <UTooltip :text="t('knit.admin.list.history')">
                  <UButton
                    :to="`${objectPath(entry.model, entry.objectId)}/history`"
                    icon="i-lucide-history"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                    :aria-label="t('knit.admin.dashboard.historyOf', { name: entry.objectRepr })"
                  />
                </UTooltip>
              </li>
            </ul>
            <UEmpty
              v-else
              icon="i-lucide-history"
              :title="t('knit.admin.dashboard.noActions')"
              :description="t('knit.admin.dashboard.noActionsDescription')"
              variant="naked"
              class="py-8"
            />
          </UCard>
        </section>

        <section class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-muted">{{ t('knit.admin.dashboard.shortcuts') }}</h2>
          <UCard :ui="{ body: 'grid gap-3 sm:grid-cols-2 sm:p-5' }">
            <div v-for="tip in tips" :key="tip.label" class="flex items-center justify-between gap-3 text-sm">
              <span class="text-muted">{{ tip.label }}</span>
              <span class="flex shrink-0 gap-1">
                <UKbd v-for="key in tip.keys" :key="key" :value="key" />
              </span>
            </div>
          </UCard>
        </section>
      </div>
    </template>
  </UDashboardPanel>
</template>
