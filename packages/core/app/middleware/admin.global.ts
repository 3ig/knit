import type { AdminIndexResponse } from '../../shared/admin'
import { needsTwoFactorEnrolment, type SignInOptions } from '../../shared/sign-in'

/**
 * True when `path` is a registered admin page the user lacks the permission for: the longest
 * registered path that covers it (`reports` covers `/admin/reports/2024`) is one of the denied ones.
 */
function isDeniedAdminPage(path: string, index: AdminIndexResponse | null | undefined): boolean {
  const covers = (page: string): boolean => path === `/admin/${page}` || path.startsWith(`/admin/${page}/`)
  const longest = (pages: readonly string[]): number => Math.max(-1, ...pages.filter(covers).map(page => page.length))
  const denied = longest(index?.deniedPages ?? [])
  return denied >= 0 && denied > longest((index?.groups ?? []).flatMap(group => group.pages.map(page => page.path)))
}

/**
 * Protects every `/admin/**` page (except login and first-run setup): superusers, and staff with
 * at least one permission, may enter. Per-model permissions are enforced by the API. With
 * `NUXT_KNIT_AUTH_TWO_FACTOR=staff`, staff without two-factor authentication are sent to set it up
 * first (the API refuses them too). A custom page registered with a permission
 * (`registerAdminPage({ permission })`) is refused with a 403 to users who lack it; pages that
 * aren't registered are left alone.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  // Public admin pages: sign-in, and the first-run wizard (guarded by admin-setup.global).
  if (!to.path.startsWith('/admin') || to.path === '/admin/login' || to.path === '/admin/setup') return

  const { fetchSession, ready, loggedIn, canAccessAdmin, user, isStaff } = useAuth()
  if (import.meta.server || !ready.value) await fetchSession()

  if (!loggedIn.value) {
    return navigateTo({ path: '/admin/login', query: { redirect: to.fullPath } })
  }
  if (!canAccessAdmin.value) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: useNuxtApp().$i18n.t('knit.admin.errors.accessRequired') }))
  }
  if (isStaff.value && !user.value?.twoFactorEnabled) {
    const options = await useRequestFetch()<SignInOptions>('/api/_knit/auth/options').catch(() => null)
    if (options && needsTwoFactorEnrolment(options.twoFactor, user.value, isStaff.value)) {
      return navigateTo({ path: '/accounts/security', query: { enrol: '1', redirect: to.fullPath } })
    }
  }

  // Registered custom pages: the model pages (`/admin`, `/admin/<model>/…`) are never one, and the
  // API checks those. The index is already loaded on navigations inside the admin.
  const routeName = String(to.name ?? '')
  if (routeName === 'admin' || routeName.startsWith('admin-model')) return
  const index = useNuxtData<AdminIndexResponse>('knit-admin-index').data.value ?? (await useAdminIndex()).data.value
  if (isDeniedAdminPage(to.path, index)) {
    // `fatal`: a navigation in the browser shows the error page too, instead of silently staying put.
    return abortNavigation(createError({ statusCode: 403, statusMessage: useNuxtApp().$i18n.t('knit.admin.errors.forbidden'), fatal: true }))
  }
})
