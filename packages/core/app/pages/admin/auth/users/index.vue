<script setup lang="ts">
import { ADMIN_ROLE, STAFF_ROLE, hasRole, type UserSummary } from '#framework/auth-types'

definePageMeta({ layout: 'admin' })
useHead({ title: 'User permissions' })

const q = ref('')
const query = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
watch(q, (value) => {
  clearTimeout(timer)
  timer = setTimeout(() => (query.value = value), 250)
})
const { data: users, error } = await useFetch<UserSummary[]>('/api/_framework/auth/users', { query: { q: query } })

function roleBadge(user: UserSummary): { label: string, color: 'primary' | 'info' | 'neutral' } {
  if (hasRole(user.role, ADMIN_ROLE)) return { label: 'Superuser', color: 'primary' }
  if (hasRole(user.role, STAFF_ROLE)) return { label: 'Staff', color: 'info' }
  return { label: 'Member', color: 'neutral' }
}
</script>

<template>
  <UDashboardPanel id="admin-auth-users">
    <template #header>
      <AdminNavbar :breadcrumbs="[{ label: 'Groups & permissions', to: '/admin/auth' }, { label: 'Users' }]" />
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-4xl space-y-6">
        <UInput v-model="q" icon="i-lucide-search" placeholder="Search by email or name…" class="w-full sm:w-80" />
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="adminErrorMessage(error.statusCode, 'Not found')" />
        <div class="overflow-hidden rounded-lg border border-default">
          <table class="w-full text-sm">
            <thead class="bg-elevated/50 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th class="px-4 py-2 font-medium">User</th>
                <th class="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-default">
              <tr v-for="user in users ?? []" :key="user.id" class="hover:bg-elevated/40">
                <td class="px-4 py-2.5">
                  <NuxtLink :to="`/admin/auth/users/${encodeURIComponent(user.id)}`" class="font-medium text-highlighted hover:text-primary">
                    {{ user.email }}
                  </NuxtLink>
                  <p class="text-xs text-muted">{{ user.name }}</p>
                </td>
                <td class="px-4 py-2.5">
                  <div class="flex gap-1.5">
                    <UBadge v-bind="roleBadge(user)" variant="subtle" />
                    <UBadge v-if="user.banned" label="Banned" color="error" variant="subtle" />
                  </div>
                </td>
              </tr>
              <tr v-if="!users?.length">
                <td colspan="2" class="px-4 py-8 text-center text-muted">No users found.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
