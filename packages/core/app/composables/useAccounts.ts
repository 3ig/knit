/** Site account settings from `app.config.ts` (`knit.accounts`), with defaults. */
export function useAccountsConfig() {
  const appConfig = useAppConfig()
  return computed(() => ({
    enabled: appConfig.knit?.accounts?.enabled ?? true,
    loginRedirect: appConfig.knit?.accounts?.loginRedirect ?? '/accounts/profile',
    logoutRedirect: appConfig.knit?.accounts?.logoutRedirect ?? '/',
    allowSignup: appConfig.knit?.accounts?.allowSignup ?? true,
  }))
}

/** A same-site `?redirect=` target, or the fallback (prevents open redirects). */
export function accountsSafeRedirect(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : fallback
}
