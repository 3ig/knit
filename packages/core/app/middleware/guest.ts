/**
 * Only for signed-out visitors (login, sign-up, password reset). Signed-in users are sent to
 * `?redirect=` or the configured `knit.accounts.loginRedirect`.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const { fetchSession, ready, loggedIn } = useAuth()
  if (import.meta.server || !ready.value) await fetchSession()
  if (loggedIn.value) {
    return navigateTo(accountsSafeRedirect(to.query['redirect'], useAccountsConfig().value.loginRedirect))
  }
})
