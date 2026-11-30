<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useHead({ title: 'Groups & permissions' })

const { can } = useAuth()

const sections = computed(() => [
  {
    to: '/admin/auth/groups',
    icon: 'i-lucide-users-round',
    title: 'Groups',
    description: 'Bundle permissions into roles like “Editors”, then add users to them.',
    allowed: can('auth.view_group'),
  },
  {
    to: '/admin/auth/users',
    icon: 'i-lucide-user-cog',
    title: 'Users',
    description: 'Give users staff or superuser status, groups and individual permissions.',
    allowed: can('auth.view_user'),
  },
])
</script>

<template>
  <UDashboardPanel id="admin-auth">
    <template #header>
      <AdminNavbar title="Groups & permissions" />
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
          title="No access"
          description="You need auth.view_group or auth.view_user to manage permissions."
        />
      </div>
    </template>
  </UDashboardPanel>
</template>
