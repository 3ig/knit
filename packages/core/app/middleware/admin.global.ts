import { needsTwoFactorEnrolment, type SignInOptions } from '../../shared/sign-in'

/**
 * Protects every `/admin/**` page (except login and first-run setup): superusers, and staff with
 * at least one permission, may enter. Per-model permissions are enforced by the API. With
 * `NUXT_KNIT_AUTH_TWO_FACTOR=staff`, staff without two-factor authentication are sent to set it up
 * first (the API refuses them too).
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
})
