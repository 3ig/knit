/** Protects every `/admin/**` page (except login and first-run setup) with the `admin` role. */
export default defineNuxtRouteMiddleware(async (to) => {
  // Public admin pages: sign-in, and the first-run wizard (guarded by admin-setup.global).
  if (!to.path.startsWith('/admin') || to.path === '/admin/login' || to.path === '/admin/setup') return

  const { fetchSession, ready, loggedIn, isAdmin } = useAuth()
  if (import.meta.server || !ready.value) await fetchSession()

  if (!loggedIn.value) {
    return navigateTo({ path: '/admin/login', query: { redirect: to.fullPath } })
  }
  if (!isAdmin.value) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Admin role required' }))
  }
})
