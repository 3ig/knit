<script setup lang="ts">
import type { CommandPaletteGroup, CommandPaletteItem, NavigationMenuItem } from '@nuxt/ui'

const { groups, models } = await useAdminIndex()
const config = useAdminConfig()
const { isSuperuser, can } = useAuth()
const { t } = useI18n()
const { groupLabel, modelParams } = useAdminI18n()
// Group & permission management (Django admin's Groups + user permissions screens).
const canManagePermissions = computed(() => isSuperuser.value || can('auth.view_group'))
const permissionsLink = computed(() => ({ label: t('knit.admin.nav.permissions'), icon: 'i-lucide-key-round', to: '/admin/auth' }))

useHead({ titleTemplate: title => (title ? `${title} · ${config.value.title}` : config.value.title) })

const navGroups = computed<NavigationMenuItem[][]>(() => [
  [{ label: t('knit.admin.nav.dashboard'), icon: 'i-lucide-layout-dashboard', to: '/admin', exact: true }],
  ...groups.value.map(group => [
    { label: group.label, type: 'label' as const },
    ...group.models.map(m => ({
      label: m.labelPlural,
      icon: m.icon,
      to: `/admin/${m.slug}`,
      badge: { label: String(m.count), color: 'neutral' as const, variant: 'subtle' as const },
    })),
    ...(group.name === 'Authentication' && canManagePermissions.value ? [permissionsLink.value] : []),
  ]),
])

const footerLinks = computed<NavigationMenuItem[]>(() => [
  { label: t('knit.admin.nav.viewSite'), icon: 'i-lucide-external-link', to: config.value.siteUrl, target: '_blank' },
])

const searchGroups = computed<CommandPaletteGroup<CommandPaletteItem>[]>(() => [
  {
    id: 'models',
    label: t('knit.admin.nav.goTo'),
    items: [
      { label: t('knit.admin.nav.dashboard'), icon: 'i-lucide-layout-dashboard', to: '/admin' },
      ...models.value.map(m => ({ label: m.labelPlural, suffix: m.group, icon: m.icon, to: `/admin/${m.slug}` })),
      ...(canManagePermissions.value ? [{ ...permissionsLink.value, suffix: groupLabel('Authentication') }] : []),
    ],
  },
  {
    id: 'create',
    label: t('knit.admin.nav.create'),
    items: models.value
      .filter(m => m.permissions.create)
      .map(m => ({ label: t('knit.admin.nav.add', modelParams(m)), suffix: m.group, icon: 'i-lucide-plus', to: `/admin/${m.slug}/new` })),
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

    <UDashboardSearch :groups="searchGroups" :placeholder="t('knit.admin.nav.searchPlaceholder')" />

    <slot />
  </UDashboardGroup>
</template>
