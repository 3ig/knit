<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

defineProps<{ collapsed?: boolean }>()

const { user, signOut } = useAuth()
const colorMode = useColorMode()
const config = useAdminConfig()

const modes = [
  { value: 'light', label: 'Light', icon: 'i-lucide-sun' },
  { value: 'dark', label: 'Dark', icon: 'i-lucide-moon' },
  { value: 'system', label: 'System', icon: 'i-lucide-monitor' },
] as const

const items = computed<DropdownMenuItem[][]>(() => [
  [{ type: 'label', label: user.value?.name ?? '', description: user.value?.email, avatar: { alt: user.value?.name, icon: 'i-lucide-user' } }],
  [
    { label: 'View site', icon: 'i-lucide-external-link', to: config.value.siteUrl, target: '_blank' },
    {
      label: 'Appearance',
      icon: 'i-lucide-sun-moon',
      children: modes.map(mode => ({
        label: mode.label,
        icon: mode.icon,
        type: 'checkbox' as const,
        checked: colorMode.preference === mode.value,
        onSelect(e: Event) {
          e.preventDefault()
          colorMode.preference = mode.value
        },
      })),
    },
  ],
  [{ label: 'Sign out', icon: 'i-lucide-log-out', color: 'error' as const, onSelect: logout }],
])

async function logout(): Promise<void> {
  await signOut()
  await navigateTo('/admin/login')
}
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'center', collisionPadding: 12 }" :ui="{ content: collapsed ? 'w-48' : 'w-(--reka-dropdown-menu-trigger-width)' }">
    <UButton
      :avatar="{ alt: user?.name, icon: 'i-lucide-user' }"
      :label="collapsed ? undefined : user?.name"
      :trailing-icon="collapsed ? undefined : 'i-lucide-chevrons-up-down'"
      color="neutral"
      variant="ghost"
      block
      :square="collapsed"
      class="data-[state=open]:bg-elevated"
      :ui="{ trailingIcon: 'text-dimmed' }"
    />
  </UDropdownMenu>
</template>
