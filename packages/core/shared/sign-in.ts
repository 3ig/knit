/**
 * Sign-in options shared by the server, the pages and the CLI: the built-in social providers Knit
 * configures from settings, and the shape of `GET /api/_knit/auth/options`.
 *
 * No imports: `shared/config-schema.ts` (loaded by nuxt.config and the CLI) and the browser use it.
 */

/** The social providers Knit configures from `NUXT_KNIT_AUTH_PROVIDERS_<ID>_CLIENT_ID` / `_CLIENT_SECRET`. */
export const SOCIAL_PROVIDERS = ['github', 'google', 'microsoft', 'discord', 'gitlab', 'apple'] as const

/** One of `SOCIAL_PROVIDERS`. */
export type SocialProviderId = typeof SOCIAL_PROVIDERS[number]

/** Provider id of the generic OpenID Connect provider (`NUXT_KNIT_AUTH_OIDC_*`). */
export const OIDC_PROVIDER_ID = 'oidc'

/** Who must use two-factor authentication: nobody (`off`), whoever wants to (`optional`), or staff and superusers (`staff`). */
export type TwoFactorMode = 'off' | 'optional' | 'staff'

/** How each built-in provider is shown, and the hosts its profile pictures come from (added to the CSP `img-src`). */
export const SOCIAL_PROVIDER_INFO: Readonly<Record<SocialProviderId, { label: string, icon: string, avatarHosts: readonly string[] }>> = {
  github: { label: 'GitHub', icon: 'i-lucide-github', avatarHosts: ['https://avatars.githubusercontent.com'] },
  google: { label: 'Google', icon: 'i-lucide-chrome', avatarHosts: ['https://lh3.googleusercontent.com'] },
  // Microsoft's profile picture arrives as a data: URL, which img-src already allows.
  microsoft: { label: 'Microsoft', icon: 'i-lucide-grid-2x2', avatarHosts: [] },
  discord: { label: 'Discord', icon: 'i-lucide-message-circle', avatarHosts: ['https://cdn.discordapp.com'] },
  gitlab: { label: 'GitLab', icon: 'i-lucide-gitlab', avatarHosts: ['https://gitlab.com', 'https://secure.gravatar.com'] },
  apple: { label: 'Apple', icon: 'i-lucide-apple', avatarHosts: [] },
}

/** One sign-in provider button: `id` is what `signIn.social({ provider })` takes. */
export interface SignInProvider {
  /** Provider id (`github`, …, or `oidc`). */
  id: string
  /** Button label. */
  label: string
  /** Icon name for the button. */
  icon: string
}

/** What `GET /api/_knit/auth/options` returns: the sign-in methods this site offers (no secrets). */
export interface SignInOptions {
  /** Enabled social providers, in `SOCIAL_PROVIDERS` order. */
  providers: SignInProvider[]
  /** The generic OpenID Connect provider (id `oidc`), when configured. */
  oidc: { label: string } | null
  /** Two-factor mode (`knit.auth.twoFactor`). */
  twoFactor: TwoFactorMode
  /** Passkeys may be used (`knit.auth.passkeys`). */
  passkeys: boolean
  /** Organizations are on (`knit.auth.organizations.enabled`): the pages and the account menu's switcher show. */
  organizations: boolean
  /** API tokens: `false` when off, else who may create them on the account page (`knit.auth.apiTokens.*`). */
  apiTokens: false | 'authenticated' | 'staff'
}

/** Sign-in options when nothing is known yet (before the endpoint answers). */
export const DEFAULT_SIGN_IN_OPTIONS: SignInOptions = { providers: [], oidc: null, twoFactor: 'off', passkeys: false, organizations: false, apiTokens: false }

/** True for `staff`/`superuser` users when `mode` is `staff` and they have not enrolled in two-factor authentication. */
export function needsTwoFactorEnrolment(mode: TwoFactorMode, user: { twoFactorEnabled?: boolean | null | undefined } | null | undefined, isStaff: boolean): boolean {
  return mode === 'staff' && isStaff && !user?.twoFactorEnabled
}

/**
 * The account settings that decide sign-up (`app.config.ts` → `knit.accounts`).
 * @experimental
 */
export interface SignUpSettings {
  /** The account pages under `/accounts`. Default: `true`. */
  enabled?: boolean | undefined
  /** Visitors may create their own account. Default: `false`. */
  allowSignup?: boolean | undefined
}

/**
 * Whether visitors may create their own account: only with the account pages on
 * (`knit.accounts.enabled`) and `knit.accounts.allowSignup: true`. The same rule closes
 * `/accounts/signup`, BetterAuth's `POST /api/auth/sign-up/email` and sign-up through social and
 * OpenID Connect providers (they then sign in existing users only). The admin's Add user, the
 * setup wizard and `pnpm manage createsuperuser` are not affected.
 * @param accounts `knit.accounts` from the app config.
 * @example signUpAllowed(useAppConfig().knit?.accounts) // false unless both are on
 * @experimental
 */
export function signUpAllowed(accounts: SignUpSettings | undefined): boolean {
  return (accounts?.enabled ?? true) && (accounts?.allowSignup ?? false)
}

/**
 * A same-site redirect target, or the fallback (prevents open redirects). A target must start with
 * one `/` and contain no backslash: browsers read `\\` as `/`, so `/\\evil.example` leaves the site.
 * @param value The requested target, e.g. a `?redirect=` query value.
 * @param fallback Where to go when the target is not a path on this site.
 */
export function safeRedirectPath(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : fallback
}
