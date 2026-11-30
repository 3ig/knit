import type { AdminIndexModel, AdminIndexResponse } from '#framework/admin-types'

/** Admin branding from `app.config.ts` (`knit.admin`), with defaults. */
export function useAdminConfig() {
  const appConfig = useAppConfig()
  return computed(() => ({
    title: appConfig.knit?.admin?.title ?? 'Knit Admin',
    icon: appConfig.knit?.admin?.icon ?? 'i-lucide-layers',
    siteUrl: appConfig.knit?.admin?.siteUrl ?? '/',
  }))
}

/**
 * Registered models grouped by app, shared by the sidebar, dashboard and command palette.
 * `groups` and `models` carry translated labels; a model's `group` is the translated group
 * label and `groupName` the configured one.
 */
export async function useAdminIndex() {
  // Before the `await`: composables lose the Nuxt context after it on the server.
  const { localizeIndex } = useAdminI18n()
  const result = await useFetch<AdminIndexResponse>('/api/_admin', { key: 'framework-admin-index', dedupe: 'defer' })
  const groups = computed(() => localizeIndex(result.data.value))
  const models = computed<(AdminIndexModel & { group: string, groupName: string })[]>(() =>
    groups.value.flatMap(g => g.models.map(m => ({ ...m, group: g.label, groupName: g.name }))),
  )
  return { ...result, groups, models }
}

/** Re-fetch sidebar counts after a write. */
export function refreshAdminIndex(): Promise<void> {
  return refreshNuxtData('framework-admin-index')
}

/** Django's `slugify`: lowercase ASCII, hyphen-separated. */
export function adminSlugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Human error for a failed admin API call, by HTTP status, in the active language. */
export function adminErrorMessage(statusCode: number | undefined, notFound: string): string {
  const { t } = useNuxtApp().$i18n
  if (statusCode === 401) return t('knit.admin.errors.sessionExpired')
  if (statusCode === 403) return t('knit.admin.errors.forbidden')
  if (statusCode === 404) return notFound
  return t('knit.admin.errors.loadFailed')
}
