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

/** Registered models grouped by app, shared by the sidebar, dashboard and command palette. */
export async function useAdminIndex() {
  const result = await useFetch<AdminIndexResponse>('/api/_admin', { key: 'framework-admin-index', dedupe: 'defer' })
  const models = computed<(AdminIndexModel & { group: string })[]>(() =>
    (result.data.value?.groups ?? []).flatMap(g => g.models.map(m => ({ ...m, group: g.name }))),
  )
  return { ...result, models }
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

/** Human error for a failed admin API call, by HTTP status. */
export function adminErrorMessage(statusCode: number | undefined, notFound: string): string {
  if (statusCode === 401) return 'Your session has expired. Sign in again.'
  if (statusCode === 403) return 'You do not have permission to view this page.'
  if (statusCode === 404) return notFound
  return 'Something went wrong loading this page.'
}
