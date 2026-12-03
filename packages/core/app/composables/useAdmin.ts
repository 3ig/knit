import type { BreadcrumbItem } from '@nuxt/ui'
import type { AdminIndexCard, AdminIndexModel, AdminIndexPage, AdminIndexResponse } from '#knit/admin-types'

/** The admin's branding and theme (`app.config.ts` `knit.admin`), with defaults filled in. */
export interface AdminThemeConfig {
  /** Shown in the sidebar, login page and browser title. */
  title: string
  /** Iconify icon of the logo, when there is no `logo` image. */
  icon: string
  /** Where "View site" links to. */
  siteUrl: string
  /** Logo image URLs for light and dark mode, or `null` for the icon. */
  logo: { light: string, dark: string } | null
  /** Nuxt UI colors used inside the admin only (`primary`, `neutral`); empty to keep the app's. */
  colors: { primary?: string, neutral?: string }
  /** `compact` uses smaller controls and tighter table rows. */
  density: 'comfortable' | 'compact'
}

/** Admin branding and theme from `app.config.ts` (`knit.admin`), with defaults. */
export function useAdminConfig() {
  const appConfig = useAppConfig()
  return computed<AdminThemeConfig>(() => {
    const admin = appConfig.knit?.admin
    const logo = admin?.logo
    const colors = admin?.colors ?? {}
    return {
      title: admin?.title ?? 'Knit Admin',
      icon: admin?.icon ?? 'i-lucide-spool',
      siteUrl: admin?.siteUrl ?? '/',
      logo: !logo ? null : typeof logo === 'string' ? { light: logo, dark: logo } : { light: logo.light, dark: logo.dark },
      colors: {
        ...(colors.primary ? { primary: colors.primary } : {}),
        ...(colors.neutral ? { neutral: colors.neutral } : {}),
      },
      density: admin?.density === 'compact' ? 'compact' : 'comfortable',
    }
  })
}

/**
 * Registered models and custom pages grouped by app, and the dashboard cards, shared by the
 * sidebar, dashboard and command palette. `groups`, `models`, `pages` and `cards` carry translated
 * labels; a model's or page's `group` is the translated group label and `groupName` the configured one.
 */
export async function useAdminIndex() {
  // Before the `await`: composables lose the Nuxt context after it on the server.
  const { localizeIndex, localizeCards } = useAdminI18n()
  const result = await useFetch<AdminIndexResponse>('/api/_admin', { key: 'knit-admin-index', dedupe: 'defer' })
  const groups = computed(() => localizeIndex(result.data.value))
  const models = computed<(AdminIndexModel & { group: string, groupName: string })[]>(() =>
    groups.value.flatMap(g => g.models.map(m => ({ ...m, group: g.label, groupName: g.name }))),
  )
  const pages = computed<(AdminIndexPage & { group: string, groupName: string })[]>(() =>
    groups.value.flatMap(g => g.pages.map(p => ({ ...p, group: g.label, groupName: g.name }))),
  )
  const cards = computed<AdminIndexCard[]>(() => localizeCards(result.data.value?.cards))
  return { ...result, groups, models, pages, cards }
}

/**
 * For a custom admin page (`registerAdminPage`): sets the browser title and returns the page's
 * entry and breadcrumbs (Admin › group › page) from the admin index. `title` overrides the
 * registered label, e.g. with a record's name.
 * @example
 * ```vue
 * <script setup lang="ts">
 * definePageMeta({ layout: 'admin' })
 * const { title, breadcrumbs } = useAdminPage()
 * </script>
 * <template>
 *   <UDashboardPanel id="blog-insights">
 *     <template #header><AdminNavbar :breadcrumbs="breadcrumbs" /></template>
 *     <template #body>…</template>
 *   </UDashboardPanel>
 * </template>
 * ```
 * @experimental
 */
export function useAdminPage(options: { title?: MaybeRefOrGetter<string | undefined> } = {}) {
  const route = useRoute()
  const { t } = useI18n()
  const { localizeIndex } = useAdminI18n()
  // The layout has loaded the index under this key already.
  const index = useNuxtData<AdminIndexResponse>('knit-admin-index')
  const match = computed(() => {
    let best: { page: AdminIndexPage, group: string } | undefined
    for (const group of localizeIndex(index.data.value)) {
      for (const page of group.pages) {
        const hit = route.path === page.to || route.path.startsWith(`${page.to}/`)
        if (hit && (!best || page.to.length > best.page.to.length)) best = { page, group: group.label }
      }
    }
    return best
  })
  const page = computed(() => match.value?.page)
  const title = computed(() => toValue(options.title) ?? match.value?.page.label ?? '')
  const breadcrumbs = computed<BreadcrumbItem[]>(() => [
    { label: t('knit.admin.breadcrumb'), to: '/admin' },
    ...(match.value ? [{ label: match.value.group }] : []),
    { label: title.value },
  ])
  useHead({ title })
  return { page, title, breadcrumbs }
}

/** @internal Re-fetch sidebar counts after a write. */
export function refreshAdminIndex(): Promise<void> {
  return refreshNuxtData('knit-admin-index')
}

/** @internal Slugifies a string: lowercase ASCII, hyphen-separated. */
export function adminSlugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** @internal Human error for a failed admin API call, by HTTP status, in the active language. */
export function adminErrorMessage(statusCode: number | undefined, notFound: string): string {
  const { t } = useNuxtApp().$i18n
  if (statusCode === 401) return t('knit.admin.errors.sessionExpired')
  if (statusCode === 403) return t('knit.admin.errors.forbidden')
  if (statusCode === 404) return notFound
  return t('knit.admin.errors.loadFailed')
}
