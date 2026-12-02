<script setup lang="ts">
import type { AvatarProps, DropdownMenuItem } from '@nuxt/ui'

const props = defineProps<{ collapsed?: boolean }>()

const { user, signOut } = useAuth()
const colorMode = useColorMode()
const config = useAdminConfig()
const { t } = useI18n()
const { localeItems, currentLocale, switchLocale } = useKnitLocale()
const toast = useToast()

// Organization switcher, while organizations are on (NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED).
const { data: signInOptions } = useSignInOptions()
const { organizations, activeOrganizationId, refresh: loadOrganizations, setActive } = useOrganization()
onMounted(() => {
  watch(() => signInOptions.value.organizations, (on) => {
    if (on) loadOrganizations().catch(() => undefined)
  }, { immediate: true })
})

async function switchOrganization(id: string, name: string): Promise<void> {
  const { error } = await setActive(id)
  if (error) toast.add({ title: error.message || t('knit.accounts.organizations.switchFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
  else toast.add({ title: t('knit.accounts.organizations.switched', { name }), color: 'success', icon: 'i-lucide-check' })
}

const organizationItems = computed<DropdownMenuItem[]>(() => {
  if (!signInOptions.value.organizations) return []
  const active = organizations.value.find(o => o.id === activeOrganizationId.value)
  return [{
    label: active?.name ?? t('knit.accounts.organizations.none'),
    icon: 'i-lucide-building-2',
    children: [
      organizations.value.map(org => ({
        label: org.name,
        type: 'checkbox' as const,
        checked: org.id === activeOrganizationId.value,
        onSelect(e: Event) {
          e.preventDefault()
          if (org.id !== activeOrganizationId.value) void switchOrganization(org.id, org.name)
        },
      })),
      [{ label: t('knit.accounts.organizations.all'), icon: 'i-lucide-settings', to: '/accounts/organizations' }],
    ],
  }]
})

const modes = [
  { value: 'light', icon: 'i-lucide-sun' },
  { value: 'dark', icon: 'i-lucide-moon' },
  { value: 'system', icon: 'i-lucide-monitor' },
] as const

const avatar = computed<AvatarProps>(() => {
  const name = user.value?.name
  return { ...(name !== undefined ? { alt: name } : {}), icon: 'i-lucide-user' }
})

// Expanded: the user's name and a chevron; collapsed: the avatar alone.
const triggerText = computed<{ label?: string, trailingIcon?: string }>(() => {
  if (props.collapsed) return {}
  const name = user.value?.name
  return { ...(name !== undefined ? { label: name } : {}), trailingIcon: 'i-lucide-chevrons-up-down' }
})

const items = computed<DropdownMenuItem[][]>(() => [
  [{
    type: 'label',
    label: user.value?.name ?? '',
    ...(user.value?.email !== undefined ? { description: user.value.email } : {}),
    avatar: avatar.value,
  }],
  ...(organizationItems.value.length ? [organizationItems.value] : []),
  [
    { label: t('knit.admin.nav.viewSite'), icon: 'i-lucide-external-link', to: config.value.siteUrl, target: '_blank' },
    {
      label: t('knit.common.appearance'),
      icon: 'i-lucide-sun-moon',
      children: modes.map(mode => ({
        label: t(`knit.common.colorModes.${mode.value}`),
        icon: mode.icon,
        type: 'checkbox' as const,
        checked: colorMode.preference === mode.value,
        onSelect(e: Event) {
          e.preventDefault()
          colorMode.preference = mode.value
        },
      })),
    },
    {
      label: t('knit.common.language'),
      icon: 'i-lucide-languages',
      children: localeItems.value.map(item => ({
        label: item.name,
        type: 'checkbox' as const,
        checked: currentLocale.value === item.code,
        onSelect(e: Event) {
          e.preventDefault()
          void switchLocale(item.code)
        },
      })),
    },
  ],
  [{ label: t('knit.admin.userMenu.signOut'), icon: 'i-lucide-log-out', color: 'error' as const, onSelect: logout }],
])

async function logout(): Promise<void> {
  await signOut()
  await navigateTo('/admin/login')
}
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'center', collisionPadding: 12 }" :ui="{ content: collapsed ? 'w-48' : 'w-(--reka-dropdown-menu-trigger-width)' }">
    <UButton
      :avatar="avatar"
      v-bind="triggerText"
      color="neutral"
      variant="ghost"
      block
      :square="collapsed"
      class="data-[state=open]:bg-elevated"
      :ui="{ trailingIcon: 'text-dimmed' }"
    />
  </UDropdownMenu>
</template>
