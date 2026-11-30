/** `/accounts/**` exists only while `knit.accounts.enabled` is true (the default). */
export default defineNuxtRouteMiddleware((to) => {
  if (to.path !== '/accounts' && !to.path.startsWith('/accounts/')) return
  if (!useAccountsConfig().value.enabled) {
    return abortNavigation(createError({ statusCode: 404, statusMessage: useNuxtApp().$i18n.t('knit.accounts.pageNotFound') }))
  }
})
