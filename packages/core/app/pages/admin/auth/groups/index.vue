<script setup lang="ts">
import type { GroupSummary } from '#framework/auth-types'

definePageMeta({ layout: 'admin' })
useHead({ title: 'Groups' })

const toast = useToast()
const { can } = useAuth()
const { data: groups, refresh, error } = await useFetch<GroupSummary[]>('/api/_framework/auth/groups')

const newName = ref('')
const creating = ref(false)

async function create(): Promise<void> {
  const name = newName.value.trim()
  if (!name) return
  creating.value = true
  try {
    const group = await $fetch<{ id: number, name: string }>('/api/_framework/auth/groups', { method: 'POST', body: { name } })
    newName.value = ''
    await navigateTo(`/admin/auth/groups/${group.id}`)
  }
  catch (e) {
    const message = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Could not create the group.'
    toast.add({ title: message, color: 'error', icon: 'i-lucide-circle-alert' })
    await refresh()
  }
  finally {
    creating.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="admin-auth-groups">
    <template #header>
      <AdminNavbar :breadcrumbs="[{ label: 'Groups & permissions', to: '/admin/auth' }, { label: 'Groups' }]" />
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-4xl space-y-6">
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="adminErrorMessage(error.statusCode, 'Not found')" />

        <UForm v-if="can('auth.add_group')" :state="{ newName }" class="flex gap-2" @submit="create">
          <UInput v-model="newName" placeholder="New group name, e.g. Editors" class="flex-1" aria-label="New group name" />
          <UButton type="submit" icon="i-lucide-plus" label="Add group" :loading="creating" :disabled="!newName.trim()" />
        </UForm>

        <div class="overflow-hidden rounded-lg border border-default">
          <table class="w-full text-sm">
            <thead class="bg-elevated/50 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th class="px-4 py-2 font-medium">Name</th>
                <th class="px-4 py-2 text-right font-medium">Members</th>
                <th class="px-4 py-2 text-right font-medium">Permissions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-default">
              <tr v-for="group in groups ?? []" :key="group.id" class="hover:bg-elevated/40">
                <td class="px-4 py-2.5">
                  <NuxtLink :to="`/admin/auth/groups/${group.id}`" class="font-medium text-highlighted hover:text-primary">{{ group.name }}</NuxtLink>
                </td>
                <td class="px-4 py-2.5 text-right tabular-nums text-muted">{{ group.members }}</td>
                <td class="px-4 py-2.5 text-right tabular-nums text-muted">{{ group.permissions }}</td>
              </tr>
              <tr v-if="!groups?.length">
                <td colspan="3" class="px-4 py-8 text-center text-muted">No groups yet.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
