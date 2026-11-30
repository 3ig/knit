<script setup lang="ts">
import type { CommandPaletteGroup, CommandPaletteItem, NavigationMenuItem } from '@nuxt/ui'

const { data: index, models } = await useAdminIndex()
const config = useAdminConfig()
const { isSuperuser, can } = useAuth()
// Group & permission management (Django admin's Groups + user permissions screens).
const canManagePermissions = computed(() => isSuperuser.value || can('auth.view_group'))
const permissionsLink = { label: 'Permissions', icon: 'i-lucide-key-round', to: '/admin/auth' }

useHead({ titleTemplate: t => (t ? `${t} · ${config.value.title}` : config.value.title) })

const navGroups = computed<NavigationMenuItem[][]>(() => [
  [{ label: 'Dashboard', icon: 'i-lucide-layout-dashboard', to: '/admin', exact: true }],
  ...(index.value?.groups ?? []).map(group => [
    { label: group.name, type: 'label' as const },
    ...group.models.map(m => ({
      label: m.labelPlural,
      icon: m.icon,
      to: `/admin/${m.slug}`,
      badge: { label: String(m.count), color: 'neutral' as const, variant: 'subtle' as const },
    })),
    ...(group.name === 'Authentication' && canManagePermissions.value ? [permissionsLink] : []),
  ]),
])

const footerLinks = computed<NavigationMenuItem[]>(() => [
  { label: 'View site', icon: 'i-lucide-external-link', to: config.value.siteUrl, target: '_blank' },
])

const searchGroups = computed<CommandPaletteGroup<CommandPaletteItem>[]>(() => [
  {
    id: 'models',
    label: 'Go to',
    items: [
      { label: 'Dashboard', icon: 'i-lucide-layout-dashboard', to: '/admin' },
      ...models.value.map(m => ({ label: m.labelPlural, suffix: m.group, icon: m.icon, to: `/admin/${m.slug}` })),
      ...(canManagePermissions.value ? [{ ...permissionsLink, suffix: 'Authentication' }] : []),
    ],
  },
  {
    id: 'create',
    label: 'Create',
    items: models.value
      .filter(m => m.permissions.create)
      .map(m => ({ label: `Add ${m.label.toLowerCase()}`, suffix: m.group, icon: 'i-lucide-plus', to: `/admin/${m.slug}/new` })),
  },
])
</script>

<template>
  <UDashboardGroup unit="rem" storage="local" storage-key="knit-admin">
    <UDashboardSidebar
      id="knit-admin"
      collapsible
      resizable
      :min-size="14"
      :default-size="16"
      :max-size="22"
      class="bg-elevated/25"
      :ui="{ footer: 'lg:border-t lg:border-default' }"
    >
      <template #header="{ collapsed }">
        <AdminLogo :collapsed="collapsed" />
      </template>

      <template #default="{ collapsed }">
        <UDashboardSearchButton :collapsed="collapsed" class="bg-transparent ring-default" />
        <UNavigationMenu
          v-for="(group, i) in navGroups"
          :key="i"
          :items="group"
          :collapsed="collapsed"
          orientation="vertical"
          tooltip
        />
        <UNavigationMenu :items="footerLinks" :collapsed="collapsed" orientation="vertical" tooltip class="mt-auto" />
      </template>

      <template #footer="{ collapsed }">
        <AdminUserMenu :collapsed="collapsed" />
      </template>
    </UDashboardSidebar>

    <UDashboardSearch :groups="searchGroups" placeholder="Search models, actions, theme…" />

    <slot />
  </UDashboardGroup>
</template>
