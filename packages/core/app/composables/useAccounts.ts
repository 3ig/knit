import type { ButtonProps } from '@nuxt/ui'
import { safeRedirectPath, signUpAllowed, type SignInOptions } from '../../shared/sign-in'

/** Site account settings from `app.config.ts` (`knit.accounts`), with defaults. */
export function useAccountsConfig() {
  const appConfig = useAppConfig()
  return computed(() => ({
    enabled: appConfig.knit?.accounts?.enabled ?? true,
    loginRedirect: appConfig.knit?.accounts?.loginRedirect ?? '/accounts/profile',
    logoutRedirect: appConfig.knit?.accounts?.logoutRedirect ?? '/',
    /** The same rule the server applies (`signUpAllowed`): account pages on and `allowSignup: true`. */
    allowSignup: signUpAllowed(appConfig.knit?.accounts),
  }))
}

/** A same-site `?redirect=` target, or the fallback (prevents open redirects; a target with a backslash is refused too). */
export function accountsSafeRedirect(value: unknown, fallback: string): string {
  return safeRedirectPath(value, fallback)
}

/**
 * Buttons for the enabled sign-in providers (and a passkey button when `onPasskey` is given), for
 * `<UAuthForm :providers>` or your own sign-in page. Pass the options from `useSignInOptions()`.
 * @param options The site's sign-in options.
 * @param callbackURL Where a provider sign-in lands afterwards.
 * @param onPasskey Called by the passkey button; leave it out to hide the button.
 * @example
 * ```ts
 * const { data: options } = await useSignInOptions()
 * const providers = useSignInButtons(options, () => '/dashboard')
 * // <UAuthForm :providers="providers" … />
 * ```
 */
export function useSignInButtons(options: Ref<SignInOptions>, callbackURL: MaybeRefOrGetter<string>, onPasskey?: () => void | Promise<void>) {
  const { t } = useI18n()
  const { signInWith } = useAuth()
  return computed<ButtonProps[]>(() => [
    ...options.value.providers.map(p => ({
      label: t('knit.accounts.providers.continueWith', { provider: p.label }),
      icon: p.icon,
      onClick: () => void signInWith(p.id, toValue(callbackURL)),
    })),
    ...(options.value.oidc
      ? [{ label: t('knit.accounts.providers.continueWith', { provider: options.value.oidc.label }), icon: 'i-lucide-key-round', onClick: () => void signInWith('oidc', toValue(callbackURL)) }]
      : []),
    ...(options.value.passkeys && onPasskey
      ? [{ label: t('knit.accounts.passkey.signIn'), icon: 'i-lucide-fingerprint', onClick: () => void onPasskey() }]
      : []),
  ])
}
