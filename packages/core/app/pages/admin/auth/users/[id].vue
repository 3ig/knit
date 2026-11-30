<script setup lang="ts">
import {
  ADMIN_ROLE,
  STAFF_ROLE,
  hasRole,
  type GroupSummary,
  type PermissionInfo,
  type UserAccessDetail,
  type UserAccessUpdate,
} from '#framework/auth-types'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const toast = useToast()
const { can, isSuperuser, user: me, fetchSession } = useAuth()
const id = computed(() => String(route.params.id))

const [{ data: detail, error, refresh }, { data: permissions }, { data: groups }] = await Promise.all([
  useFetch<UserAccessDetail>(() => `/api/_framework/auth/users/${encodeURIComponent(id.value)}`),
  useFetch<PermissionInfo[]>('/api/_framework/auth/permissions'),
  useFetch<GroupSummary[]>('/api/_framework/auth/groups'),
])
useHead({ title: () => detail.value?.user.email ?? 'User' })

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
    await $fetch(`/api/_framework/auth/users/${encodeURIComponent(id.value)}` as string, { method: 'PUT', body })
    toast.add({ title: 'User saved', color: 'success', icon: 'i-lucide-check' })
    await refresh()
    if (isSelf.value) await fetchSession()
  }
  catch (e) {
    const message = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Could not save the user.'
    toast.add({ title: message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    saving.value = false
  }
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
          { label: 'Groups & permissions', to: '/admin/auth' },
          { label: 'Users', to: '/admin/auth/users' },
          { label: detail?.user.email ?? '…' },
        ]"
      >
        <template #right>
          <UButton v-if="canChange" label="Save" icon="i-lucide-save" :loading="saving" @click="save" />
        </template>
      </AdminNavbar>
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-5xl space-y-8">
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="adminErrorMessage(error.statusCode, 'User not found')" />
        <template v-else-if="detail">
          <div class="flex flex-wrap items-center gap-3">
            <UAvatar :alt="detail.user.name" icon="i-lucide-user" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="font-medium text-highlighted">{{ detail.user.name }}</p>
              <p class="text-sm text-muted">{{ detail.user.email }}</p>
            </div>
            <UBadge v-if="detail.user.banned" label="Banned" color="error" variant="subtle" />
            <UBadge
              :label="detail.user.emailVerified ? 'Email verified' : 'Email not verified'"
              :color="detail.user.emailVerified ? 'success' : 'warning'"
              variant="subtle"
            />
          </div>

          <section class="grid gap-4 sm:grid-cols-2">
            <UCard :ui="{ body: 'sm:p-4' }">
              <USwitch
                v-model="staff"
                :disabled="!canChange || (isSelf && staff)"
                label="Staff status"
                description="May sign in to this admin, limited to the permissions below."
              />
            </UCard>
            <UCard :ui="{ body: 'sm:p-4' }">
              <USwitch
                v-model="superuser"
                :disabled="!canChange || !isSuperuser || (isSelf && superuser)"
                label="Superuser status"
                description="Holds every permission without assigning them explicitly."
              />
            </UCard>
          </section>

          <section class="space-y-3">
            <h2 class="text-sm font-semibold text-highlighted">Groups</h2>
            <div v-if="groups?.length" class="flex flex-wrap gap-x-6 gap-y-2">
              <UCheckbox
                v-for="group in groups"
                :key="group.id"
                :model-value="groupIds.includes(group.id)"
                :disabled="!canChange"
                :label="group.name"
                :description="`${group.permissions} permissions`"
                @update:model-value="v => toggleGroup(group.id, v)"
              />
            </div>
            <p v-else class="text-sm text-muted">
              No groups yet. <ULink to="/admin/auth/groups" class="text-primary">Create one</ULink>.
            </p>
          </section>

          <section class="space-y-3">
            <div>
              <h2 class="text-sm font-semibold text-highlighted">User permissions</h2>
              <p class="text-sm text-muted">Granted to this user directly, in addition to their groups.</p>
            </div>
            <AuthPermissionMatrix v-model="permissionIds" :permissions="permissions ?? []" :inherited="inherited" :disabled="!canChange" />
          </section>

          <section class="space-y-2">
            <h2 class="text-sm font-semibold text-highlighted">Effective permissions</h2>
            <p v-if="detail.access.isSuperuser" class="text-sm text-muted">Superuser: every permission.</p>
            <div v-else-if="detail.access.permissions.length" class="flex flex-wrap gap-1.5">
              <UBadge v-for="perm in detail.access.permissions" :key="perm" :label="perm" color="neutral" variant="outline" class="font-mono" />
            </div>
            <p v-else class="text-sm text-muted">None.</p>
            <p v-if="!detail.access.isStaff && detail.access.permissions.length" class="text-xs text-warning">
              Not staff: these permissions apply on the site, but this user cannot enter the admin.
            </p>
          </section>
        </template>
      </div>
    </template>
  </UDashboardPanel>
</template>
