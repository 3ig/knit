<script setup lang="ts">
definePageMeta({ layout: 'admin' })

const { t } = useI18n()
useHead({ title: () => t('knit.auth.title') })

const { can } = useAuth()

const sections = computed(() => [
  {
    to: '/admin/auth/groups',
    icon: 'i-lucide-users-round',
    title: t('knit.auth.groups'),
    description: t('knit.auth.groupsDescription'),
    allowed: can('auth.view_group'),
  },
  {
    to: '/admin/auth/users',
    icon: 'i-lucide-user-cog',
    title: t('knit.auth.users'),
    description: t('knit.auth.usersDescription'),
    allowed: can('auth.view_user'),
  },
])
</script>

<template>
  <UDashboardPanel id="admin-auth">
    <template #header>
      <AdminNavbar :title="t('knit.auth.title')" />
    </template>
    <template #body>
      <div class="mx-auto grid w-full max-w-4xl gap-4 sm:grid-cols-2">
        <UCard
          v-for="section in sections.filter(s => s.allowed)"
          :key="section.to"
          class="relative transition hover:ring-primary/40"
          :ui="{ body: 'flex items-start gap-4 sm:p-5' }"
        >
          <span class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <UIcon :name="section.icon" class="size-5" />
          </span>
          <div>
            <NuxtLink :to="section.to" class="font-medium text-highlighted after:absolute after:inset-0">{{ section.title }}</NuxtLink>
            <p class="mt-1 text-sm text-muted">{{ section.description }}</p>
          </div>
        </UCard>
        <UEmpty
          v-if="!sections.some(s => s.allowed)"
          class="sm:col-span-2"
          icon="i-lucide-lock"
          :title="t('knit.auth.noAccess')"
          :description="t('knit.auth.noAccessDescription')"
        />
      </div>
    </template>
  </UDashboardPanel>
</template>
