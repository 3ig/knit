<script setup lang="ts">
import type { GroupDetail, PermissionInfo } from '#framework/auth-types'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const toast = useToast()
const { can, fetchSession } = useAuth()
const id = computed(() => String(route.params.id))

const [{ data: group, error, refresh }, { data: permissions }] = await Promise.all([
  useFetch<GroupDetail>(() => `/api/_framework/auth/groups/${id.value}`),
  useFetch<PermissionInfo[]>('/api/_framework/auth/permissions'),
])
useHead({ title: () => group.value?.name ?? 'Group' })

const name = ref(group.value?.name ?? '')
const selected = ref<number[]>(group.value?.permissionIds ?? [])
watch(group, (g) => {
  name.value = g?.name ?? ''
  selected.value = g?.permissionIds ?? []
})

const canChange = computed(() => can('auth.change_group'))
const dirty = computed(() => {
  const g = group.value
  if (!g) return false
  const before = new Set(g.permissionIds)
  return name.value.trim() !== g.name || selected.value.length !== before.size || selected.value.some(p => !before.has(p))
})
const saving = ref(false)

async function save(): Promise<void> {
  saving.value = true
  try {
    await $fetch(`/api/_framework/auth/groups/${id.value}` as string, {
      method: 'PUT',
      body: { name: name.value.trim(), permissionIds: selected.value },
    })
    toast.add({ title: 'Group saved', color: 'success', icon: 'i-lucide-check' })
    await refresh()
    await fetchSession() // your own permissions may have changed
  }
  catch (e) {
    const message = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Could not save the group.'
    toast.add({ title: message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="admin-auth-group">
    <template #header>
      <AdminNavbar
        :breadcrumbs="[
          { label: 'Groups & permissions', to: '/admin/auth' },
          { label: 'Groups', to: '/admin/auth/groups' },
          { label: group?.name ?? '…' },
        ]"
      >
        <template #right>
          <UButton v-if="canChange" label="Save" icon="i-lucide-save" :loading="saving" :disabled="!dirty" @click="save" />
        </template>
      </AdminNavbar>
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-5xl space-y-8">
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="adminErrorMessage(error.statusCode, 'Group not found')" />
        <template v-else-if="group">
          <UFormField label="Name" name="name" class="max-w-md">
            <UInput v-model="name" :disabled="!canChange" class="w-full" />
          </UFormField>

          <section class="space-y-3">
            <div>
              <h2 class="text-sm font-semibold text-highlighted">Permissions</h2>
              <p class="text-sm text-muted">{{ selected.length }} selected. Members get every permission of the group.</p>
            </div>
            <AuthPermissionMatrix v-model="selected" :permissions="permissions ?? []" :disabled="!canChange" />
          </section>

          <section class="space-y-3">
            <h2 class="text-sm font-semibold text-highlighted">Members ({{ group.members.length }})</h2>
            <div v-if="group.members.length" class="flex flex-wrap gap-2">
              <UButton
                v-for="member in group.members"
                :key="member.id"
                :to="`/admin/auth/users/${encodeURIComponent(member.id)}`"
                :label="member.email"
                icon="i-lucide-user"
                color="neutral"
                variant="subtle"
                size="sm"
              />
            </div>
            <p v-else class="text-sm text-muted">No members. Add users to this group from their user page.</p>
          </section>
        </template>
      </div>
    </template>
  </UDashboardPanel>
</template>
