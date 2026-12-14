<script setup lang="ts">
import { ADMIN_ROLE, STAFF_ROLE, hasRole, type UserSummary } from '#knit/auth-types'

definePageMeta({ layout: 'admin' })

const { t } = useI18n()
const { can } = useAuth()
useHead({ title: () => t('knit.auth.userList.title') })

const q = ref('')
const query = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
watch(q, (value) => {
  clearTimeout(timer)
  timer = setTimeout(() => (query.value = value), 250)
})
const { data: users, error } = await useFetch<UserSummary[]>('/api/_knit/auth/users', { query: { q: query } })
const { data: signInOptions } = await useSignInOptions()

/** With two-factor required for staff, flag the staff who have not set it up (the admin sends them to set it up). */
function missingTwoFactor(user: UserSummary): boolean {
  return signInOptions.value.twoFactor === 'staff' && !user.twoFactor && (hasRole(user.role, ADMIN_ROLE) || hasRole(user.role, STAFF_ROLE))
}

function roleBadge(user: UserSummary): { label: string, color: 'primary' | 'info' | 'neutral' } {
  if (hasRole(user.role, ADMIN_ROLE)) return { label: t('knit.common.superuser'), color: 'primary' }
  if (hasRole(user.role, STAFF_ROLE)) return { label: t('knit.common.staff'), color: 'info' }
  return { label: t('knit.common.member'), color: 'neutral' }
}
</script>

<template>
  <UDashboardPanel id="admin-auth-users">
    <template #header>
      <AdminNavbar :breadcrumbs="[{ label: t('knit.auth.title'), to: '/admin/auth' }, { label: t('knit.auth.users') }]">
        <template #right>
          <UButton v-if="can('auth.add_user')" to="/admin/auth/users/new" icon="i-lucide-user-plus" :label="t('knit.auth.add.title')" />
        </template>
      </AdminNavbar>
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-4xl space-y-6">
        <UInput v-model="q" icon="i-lucide-search" :placeholder="t('knit.auth.userList.search')" class="w-full sm:w-80" />
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="adminErrorMessage(error.statusCode, t('knit.admin.errors.notFound'))" />
        <div class="overflow-hidden rounded-lg border border-default">
          <table class="w-full text-sm">
            <thead class="bg-elevated/50 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th class="px-4 py-2 font-medium">{{ t('knit.auth.userList.user') }}</th>
                <th class="px-4 py-2 font-medium">{{ t('knit.auth.userList.status') }}</th>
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
                    <UBadge v-if="user.banned" :label="t('knit.common.banned')" color="error" variant="subtle" />
                    <UBadge v-if="missingTwoFactor(user)" :label="t('knit.auth.user.twoFactorOff')" icon="i-lucide-shield-alert" color="warning" variant="subtle" />
                  </div>
                </td>
              </tr>
              <tr v-if="!users?.length">
                <td colspan="2" class="px-4 py-8 text-center text-muted">{{ t('knit.auth.userList.empty') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
