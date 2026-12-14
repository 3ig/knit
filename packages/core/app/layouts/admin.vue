<script setup lang="ts">
import type { CommandPaletteGroup, CommandPaletteItem, NavigationMenuItem } from '@nuxt/ui'

const { groups, models, pages } = await useAdminIndex()
const config = useAdminConfig()
const { t } = useI18n()
const { modelParams } = useAdminI18n()

useHead({ titleTemplate: title => (title ? `${title} · ${config.value.title}` : config.value.title) })

// Theme (`app.config.ts` knit.admin.colors / density), applied only while the admin layout is shown.
// Colors: Nuxt UI builds its color variables from `appConfig.ui.colors`, so the admin swaps them in
// and puts the site's back when it is left (on the server, app config is per request).
const appConfig = useAppConfig()
const siteColors = { ...appConfig.ui.colors }
watch(() => config.value.colors, (colors) => {
  Object.assign(appConfig.ui.colors, siteColors, colors)
}, { immediate: true, deep: true })
onBeforeUnmount(() => {
  Object.assign(appConfig.ui.colors, siteColors)
})
// Density: smaller controls everywhere in the admin (UTheme sets the components' default props).
const themeProps = computed(() => {
  if (config.value.density !== 'compact') return {}
  const sm = { size: 'sm' as const }
  return { button: sm, input: sm, inputNumber: sm, select: sm, selectMenu: sm, textarea: sm, switch: sm, checkbox: sm, badge: sm }
})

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
    // Custom pages (`registerAdminPage`), e.g. core's Permissions under Authentication.
    ...group.pages.map(p => ({ label: p.label, icon: p.icon, to: p.to })),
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
      ...pages.value.map(p => ({ label: p.label, suffix: p.group, icon: p.icon, to: p.to })),
    ],
  },
  {
    id: 'create',
    label: t('knit.admin.nav.create'),
    items: models.value
      .filter(m => m.permissions.create)
      .map(m => ({ label: t('knit.admin.nav.add', modelParams(m)), suffix: m.group, icon: 'i-lucide-plus', to: m.addPage ?? `/admin/${m.slug}/new` })),
  },
])
</script>

<template>
  <UTheme :props="themeProps">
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
  </UTheme>
</template>
