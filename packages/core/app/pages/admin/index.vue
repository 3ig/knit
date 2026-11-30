<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useHead({ title: 'Dashboard' })

const { data: index, models } = await useAdminIndex()
const { user } = useAuth()
const config = useAdminConfig()

const totalRecords = computed(() => models.value.reduce((sum, m) => sum + m.count, 0))

const tips = [
  { keys: ['meta', 'k'], label: 'Search models and actions' },
  { keys: ['n'], label: 'Add a record from any list' },
  { keys: ['/'], label: 'Focus the list search' },
  { keys: ['meta', 's'], label: 'Save the current form' },
]
</script>

<template>
  <UDashboardPanel id="admin-dashboard">
    <template #header>
      <AdminNavbar title="Dashboard" />
    </template>

    <template #body>
      <div class="mx-auto w-full max-w-6xl space-y-10">
        <header class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="text-2xl font-semibold text-highlighted">
              Welcome back{{ user?.name ? `, ${user.name}` : '' }}
            </h1>
            <p class="mt-1 text-sm text-muted">
              {{ models.length }} {{ models.length === 1 ? 'model' : 'models' }} across
              {{ index?.groups.length ?? 0 }} {{ (index?.groups.length ?? 0) === 1 ? 'app' : 'apps' }} ·
              {{ totalRecords.toLocaleString() }} records
            </p>
          </div>
          <UButton :to="config.siteUrl" target="_blank" icon="i-lucide-external-link" color="neutral" variant="outline" label="View site" />
        </header>

        <section v-for="group in index?.groups ?? []" :key="group.name" class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-muted">{{ group.name }}</h2>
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
                <p class="text-sm text-muted tabular-nums">
                  {{ m.count.toLocaleString() }} {{ m.count === 1 ? m.label.toLowerCase() : m.labelPlural.toLowerCase() }}
                </p>
              </div>
              <UTooltip v-if="m.permissions.create" :text="`Add ${m.label.toLowerCase()}`">
                <UButton
                  :to="`/admin/${m.slug}/new`"
                  icon="i-lucide-plus"
                  color="neutral"
                  variant="ghost"
                  class="relative z-10"
                  :aria-label="`Add ${m.label.toLowerCase()}`"
                />
              </UTooltip>
            </UCard>
          </div>
        </section>

        <UEmpty
          v-if="!models.length"
          icon="i-lucide-inbox"
          title="No models registered"
          description="Call registerAdminModel() in a layer's admin.ts, then restart the dev server."
        />

        <section class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-muted">Keyboard shortcuts</h2>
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
