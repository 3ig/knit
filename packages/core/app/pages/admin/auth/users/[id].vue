<script setup lang="ts">
import {
  ADMIN_ROLE,
  STAFF_ROLE,
  hasRole,
  type GroupSummary,
  type PermissionInfo,
  type UserAccessDetail,
  type UserAccessUpdate,
} from '#knit/auth-types'
import type { AdminModelMeta } from '#knit/admin-types'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const toast = useToast()
const { t, n } = useI18n()
const { can, isSuperuser, user: me, fetchSession } = useAuth()
const id = computed(() => String(route.params['id']))

const [{ data: detail, error, refresh }, { data: permissions }, { data: groups }] = await Promise.all([
  useFetch<UserAccessDetail>(() => `/api/_knit/auth/users/${encodeURIComponent(id.value)}`),
  useFetch<PermissionInfo[]>('/api/_knit/auth/permissions'),
  useFetch<GroupSummary[]>('/api/_knit/auth/groups'),
])
useHead({ title: () => detail.value?.user.email ?? t('knit.auth.user.fallbackTitle') })

// "Reset two-factor" and "Remove passkeys" are object actions of the users admin (core admin.ts),
// so they run through the admin API and are recorded in the user's history.
const { localizeMeta } = useAdminI18n()
const { data: usersMeta } = await useFetch<AdminModelMeta>('/api/_admin/users/_meta')
const signInActions = computed(() => {
  const meta = usersMeta.value ? localizeMeta(usersMeta.value) : null
  const signIn = detail.value?.signIn
  return (meta?.objectActions ?? []).filter(a =>
    (a.name === 'reset-two-factor' && signIn?.twoFactor) || (a.name === 'remove-passkeys' && (signIn?.passkeys ?? 0) > 0))
})

const staff = ref(false)
const superuser = ref(false)
const groupIds = ref<number[]>([])
const permissionIds = ref<number[]>([])

function reset(d: UserAccessDetail | undefined): void {
  staff.value = hasRole(d?.user.role, STAFF_ROLE)
  superuser.value = hasRole(d?.user.role, ADMIN_ROLE)
  groupIds.value = [...(d?.groupIds ?? [])]
  permissionIds.value = [...(d?.permissionIds ?? [])]
}
reset(detail.value ?? undefined)
watch(detail, d => reset(d ?? undefined))

const canChange = computed(() => can('auth.change_user') && (isSuperuser.value || !hasRole(detail.value?.user.role, ADMIN_ROLE)))
const isSelf = computed(() => me.value?.id === detail.value?.user.id)

/** Effective permissions that come from groups (shown as inherited in the matrix). */
const directPerms = computed(() => {
  const ids = new Set(detail.value?.permissionIds ?? [])
  return new Set((permissions.value ?? []).filter(p => ids.has(p.id)).map(p => p.perm))
})
const inherited = computed(() => (detail.value?.access.permissions ?? []).filter(p => !directPerms.value.has(p)))

const saving = ref(false)

function sameSet(a: number[], b: number[]): boolean {
  const set = new Set(a)
  return a.length === b.length && b.every(x => set.has(x))
}

async function save(): Promise<void> {
  const d = detail.value
  if (!d) return
  const body: UserAccessUpdate = {}
  if (staff.value !== hasRole(d.user.role, STAFF_ROLE)) body.staff = staff.value
  if (superuser.value !== hasRole(d.user.role, ADMIN_ROLE)) body.superuser = superuser.value
  if (!sameSet(groupIds.value, d.groupIds)) body.groupIds = groupIds.value
  if (!sameSet(permissionIds.value, d.permissionIds)) body.permissionIds = permissionIds.value
  if (!Object.keys(body).length) return
  saving.value = true
  try {
    await $fetch(`/api/_knit/auth/users/${encodeURIComponent(id.value)}` as string, { method: 'PUT', body })
    toast.add({ title: t('knit.auth.user.saved'), color: 'success', icon: 'i-lucide-check' })
    await refresh()
    if (isSelf.value) await fetchSession()
  }
  catch (e) {
    const message = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? t('knit.auth.user.saveFailed')
    toast.add({ title: message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    saving.value = false
  }
}

/** A member role's label (`owner` → "Owner"); several comma-separated roles are joined. */
function membershipRole(role: string): string {
  return role.split(',').map(r => r.trim()).filter(Boolean).map(r => (['owner', 'admin', 'member'].includes(r) ? t(`knit.accounts.organizations.roles.${r}`) : r)).join(', ')
}

function toggleGroup(groupId: number, on: boolean | 'indeterminate'): void {
  const next = new Set(groupIds.value)
  if (on === true) next.add(groupId)
  else next.delete(groupId)
  groupIds.value = [...next]
}
</script>

<template>
  <UDashboardPanel id="admin-auth-user">
    <template #header>
      <AdminNavbar
        :breadcrumbs="[
          { label: t('knit.auth.title'), to: '/admin/auth' },
          { label: t('knit.auth.users'), to: '/admin/auth/users' },
          { label: detail?.user.email ?? '…' },
        ]"
      >
        <template #right>
          <UButton v-if="canChange" :label="t('knit.common.save')" icon="i-lucide-save" :loading="saving" @click="save" />
        </template>
      </AdminNavbar>
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-5xl space-y-8">
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="adminErrorMessage(error.statusCode, t('knit.auth.user.notFound'))" />
        <template v-else-if="detail">
          <div class="flex flex-wrap items-center gap-3">
            <UAvatar :alt="detail.user.name" icon="i-lucide-user" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="font-medium text-highlighted">{{ detail.user.name }}</p>
              <p class="text-sm text-muted">{{ detail.user.email }}</p>
            </div>
            <UBadge v-if="detail.user.banned" :label="t('knit.common.banned')" color="error" variant="subtle" />
            <UBadge
              :label="detail.user.emailVerified ? t('knit.auth.user.emailVerified') : t('knit.auth.user.emailNotVerified')"
              :color="detail.user.emailVerified ? 'success' : 'warning'"
              variant="subtle"
            />
          </div>

          <section class="space-y-3" data-testid="sign-in-methods">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.auth.user.signInMethods') }}</h2>
              <ULink :to="`/admin/users/${encodeURIComponent(detail.user.id)}`" class="text-sm text-primary">{{ t('knit.auth.user.editAccount') }}</ULink>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <UBadge v-if="detail.signIn.password" :label="t('knit.auth.user.methodPassword')" icon="i-lucide-lock-keyhole" color="neutral" variant="outline" />
              <UBadge v-for="provider in detail.signIn.providers" :key="provider" :label="provider" icon="i-lucide-link" color="neutral" variant="outline" />
              <UBadge
                :label="detail.signIn.twoFactor ? t('knit.auth.user.twoFactorOn') : t('knit.auth.user.twoFactorOff')"
                icon="i-lucide-shield-check"
                :color="detail.signIn.twoFactor ? 'success' : 'neutral'"
                variant="subtle"
              />
              <UBadge
                :label="t('knit.auth.user.passkeys', { count: n(detail.signIn.passkeys) }, detail.signIn.passkeys)"
                icon="i-lucide-fingerprint"
                color="neutral"
                variant="subtle"
              />
            </div>
            <AdminObjectActions v-if="signInActions.length" :actions="signInActions" inline slug="users" :id="detail.user.id" @done="refresh" />
          </section>

          <section v-if="detail.memberships.length" class="space-y-3" data-testid="memberships">
            <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.auth.user.memberships') }}</h2>
            <div class="flex flex-wrap gap-1.5">
              <UButton
                v-for="membership in detail.memberships"
                :key="membership.id"
                :to="`/admin/organizations/${encodeURIComponent(membership.organizationId)}`"
                :label="membership.organizationName"
                icon="i-lucide-building-2"
                color="neutral"
                variant="outline"
                size="xs"
              >
                <template #trailing>
                  <UBadge :label="membershipRole(membership.role)" color="neutral" variant="subtle" size="sm" />
                </template>
              </UButton>
            </div>
          </section>

          <section class="grid gap-4 sm:grid-cols-2">
            <UCard :ui="{ body: 'sm:p-4' }">
              <USwitch
                v-model="staff"
                :disabled="!canChange || (isSelf && staff)"
                :label="t('knit.auth.user.staff')"
                :description="t('knit.auth.user.staffDescription')"
              />
            </UCard>
            <UCard :ui="{ body: 'sm:p-4' }">
              <USwitch
                v-model="superuser"
                :disabled="!canChange || !isSuperuser || (isSelf && superuser)"
                :label="t('knit.auth.user.superuser')"
                :description="t('knit.auth.user.superuserDescription')"
              />
            </UCard>
          </section>

          <section class="space-y-3">
            <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.auth.groups') }}</h2>
            <div v-if="groups?.length" class="flex flex-wrap gap-x-6 gap-y-2">
              <UCheckbox
                v-for="group in groups"
                :key="group.id"
                :model-value="groupIds.includes(group.id)"
                :disabled="!canChange"
                :label="group.name"
                :description="t('knit.auth.user.groupPermissions', { count: n(group.permissions) }, group.permissions)"
                @update:model-value="v => toggleGroup(group.id, v)"
              />
            </div>
            <p v-else class="text-sm text-muted">
              {{ t('knit.auth.user.noGroups') }} <ULink to="/admin/auth/groups" class="text-primary">{{ t('knit.auth.user.createOne') }}</ULink>
            </p>
          </section>

          <section class="space-y-3">
            <div>
              <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.auth.user.userPermissions') }}</h2>
              <p class="text-sm text-muted">{{ t('knit.auth.user.userPermissionsDescription') }}</p>
            </div>
            <AuthPermissionMatrix v-model="permissionIds" :permissions="permissions ?? []" :inherited="inherited" :disabled="!canChange" />
          </section>

          <section class="space-y-2">
            <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.auth.user.effective') }}</h2>
            <p v-if="detail.access.isSuperuser" class="text-sm text-muted">{{ t('knit.auth.user.effectiveSuperuser') }}</p>
            <div v-else-if="detail.access.permissions.length" class="flex flex-wrap gap-1.5">
              <UBadge v-for="perm in detail.access.permissions" :key="perm" :label="perm" color="neutral" variant="outline" class="font-mono" />
            </div>
            <p v-else class="text-sm text-muted">{{ t('knit.auth.user.none') }}</p>
            <p v-if="!detail.access.isStaff && detail.access.permissions.length" class="text-xs text-warning">
              {{ t('knit.auth.user.notStaff') }}
            </p>
          </section>
        </template>
      </div>
    </template>
  </UDashboardPanel>
</template>
