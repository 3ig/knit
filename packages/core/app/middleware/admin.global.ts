/**
 * Protects every `/admin/**` page (except login and first-run setup): superusers, and staff with
 * at least one permission, may enter. Per-model permissions are enforced by the API.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  // Public admin pages: sign-in, and the first-run wizard (guarded by admin-setup.global).
  if (!to.path.startsWith('/admin') || to.path === '/admin/login' || to.path === '/admin/setup') return

  const { fetchSession, ready, loggedIn, canAccessAdmin } = useAuth()
  if (import.meta.server || !ready.value) await fetchSession()

  if (!loggedIn.value) {
    return navigateTo({ path: '/admin/login', query: { redirect: to.fullPath } })
  }
  if (!canAccessAdmin.value) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: useNuxtApp().$i18n.t('knit.admin.errors.accessRequired') }))
  }
})
