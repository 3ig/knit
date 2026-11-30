/**
 * Requires a signed-in user (Django: `@login_required`). Use with
 * `definePageMeta({ middleware: 'auth' })`; signed-out visitors go to `/accounts/login`.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const { fetchSession, ready, loggedIn } = useAuth()
  if (import.meta.server || !ready.value) await fetchSession()
  if (!loggedIn.value) {
    return navigateTo({ path: '/accounts/login', query: { redirect: to.fullPath } })
  }
})
