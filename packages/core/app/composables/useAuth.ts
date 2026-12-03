import { createAuthClient } from 'better-auth/vue'
import { adminClient, customSessionClient, organizationClient, twoFactorClient } from 'better-auth/client/plugins'
import { passkeyClient } from '@better-auth/passkey/client'
import {
  accessCanEnterAdmin,
  accessHasPerm,
  accessHasPerms,
  hasSessionCookie,
  NO_ACCESS,
  type AuthAccess,
  type KnitPermissionInput,
} from '#knit/auth-types'
import type { KnitAuth } from '../../server/lib/auth'
import { appendResponseHeader } from 'h3'
import { DEFAULT_SIGN_IN_OPTIONS, type SignInOptions } from '../../shared/sign-in'

function makeClient(baseURL: string, headers?: Record<string, string>) {
  return createAuthClient({
    baseURL,
    basePath: '/api/auth',
    plugins: [
      adminClient(),
      // `signIn()` handles the second step itself (see `twoFactorRequired`); no page reload here.
      twoFactorClient({ onTwoFactorRedirect: () => {} }),
      passkeyClient(),
      // Organizations: `useOrganization()` wraps it (the routes answer 404 while they are off).
      organizationClient(),
      customSessionClient<KnitAuth>(),
    ],
    fetchOptions: headers ? { headers } : undefined,
  })
}

/** Options for `useAuth().signIn()`. */
export interface KnitSignInOptions {
  /** Keep the session after the browser closes. Default: BetterAuth's (`true`). */
  rememberMe?: boolean
  /**
   * Where to go when the account uses two-factor authentication: `/accounts/two-factor` (the
   * default) with `?redirect=` set to `redirectTo`, or `false` to stay and show the code step yourself.
   */
  twoFactorPage?: string | false
  /** After the code step, `/accounts/two-factor` returns here. */
  redirectTo?: string
}

type AuthClient = ReturnType<typeof makeClient>
type SessionData = AuthClient['$Infer']['Session']

let _client: AuthClient | undefined

/**
 * Reactive BetterAuth state + actions. SSR-safe: the session is fetched with the
 * incoming request's cookies on the server and hydrated into `useState` on the client.
 *
 * Returns `user`, `loggedIn`, `isSuperuser`, `isStaff`, `canAccessAdmin`, `permissions`, `can()`,
 * the actions (`signIn`, `signUp`, `signOut`, `requestPasswordReset`, `resetPassword`,
 * `changePassword`, `sendVerificationEmail`, `verifyEmail`, `updateProfile`, `fetchSession`), the
 * sign-in options (`signInWith(provider)`, `signInWithPasskey()`, `verifyTotp`, `verifyBackupCode`,
 * `enableTwoFactor`, `disableTwoFactor`, `generateBackupCodes`) and `client`, the full BetterAuth
 * Vue client (passkeys: `client.passkey.*`; linked accounts: `client.listAccounts()`, `client.linkSocial()`;
 * organizations: `client.organization.*`, or `useOrganization()`).
 * `can()` is for the UI only; the server always enforces.
 * @example
 * ```ts
 * const { user, loggedIn, can, signIn, signOut } = useAuth()
 *
 * const result = await signIn('ada@example.com', password.value, { rememberMe: true })
 * if (result.error) toast.add({ title: result.error.message, color: 'error' })
 *
 * const mayPublish = computed(() => can('blog.publish_post'))
 * ```
 */
export function useAuth() {
  const url = useRequestURL()
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
  const client: AuthClient = import.meta.server
    ? makeClient(url.origin, headers)
    : (_client ??= makeClient(url.origin))
  // During SSR, read the session in-process (cookies forwarded) instead of an HTTP round trip
  // to our own server through BetterAuth's client.
  const requestFetch = import.meta.server ? useRequestFetch() : undefined
  const ssrEvent = import.meta.server ? useRequestEvent() : undefined
  const nuxtApp = useNuxtApp()

  const session = useState<SessionData['session'] | null>('knit:auth:session', () => null)
  const user = useState<SessionData['user'] | null>('knit:auth:user', () => null)
  const access = useState<AuthAccess>('knit:auth:access', () => NO_ACCESS)
  const ready = useState<boolean>('knit:auth:ready', () => false)

  const loggedIn = computed(() => !!user.value)
  /** Superuser (role `admin`). */
  const isAdmin = computed(() => access.value.isSuperuser)
  const isSuperuser = isAdmin
  /** Role `staff` or superuser. */
  const isStaff = computed(() => access.value.isStaff)
  /** May enter `/admin`: a superuser, or staff with at least one permission. */
  const canAccessAdmin = computed(() => accessCanEnterAdmin(access.value))
  /** Effective permissions (`<app>.<codename>`). */
  const permissions = computed(() => access.value.permissions)

  /**
   * True if the user holds the permission, or every permission of an array (for UI only; the
   * server enforces).
   * @example v-if="can('blog.publish_post')"
   */
  function can(perm: KnitPermissionInput | readonly KnitPermissionInput[]): boolean {
    return typeof perm === 'string' ? accessHasPerm(access.value, perm) : accessHasPerms(access.value, perm)
  }

  function clear(): void {
    session.value = null
    user.value = null
    access.value = NO_ACCESS
  }

  /** During SSR: nobody is signed in without a session cookie, so only a request with one asks. */
  async function serverSession(fetcher: NonNullable<typeof requestFetch>): Promise<SessionData | null> {
    if (!import.meta.server || !hasSessionCookie(headers?.cookie)) return null
    const response = await fetcher.raw<SessionData | null>('/api/auth/get-session').catch(() => null)
    // The renewed session cookies reach the browser with the page.
    if (response && ssrEvent && !ssrEvent.node.res.headersSent) {
      // Not twice: a server middleware of this request may have read the session and set them already.
      const sent = new Set([ssrEvent.node.res.getHeader('set-cookie') ?? []].flat().map(c => String(c).split('=')[0]))
      for (const cookie of response.headers.getSetCookie()) {
        if (!sent.has(cookie.split('=')[0])) appendResponseHeader(ssrEvent, 'set-cookie', cookie)
      }
    }
    return response?._data ?? null
  }

  async function fetchSession(): Promise<SessionData | null> {
    // While the page hydrates, the session the server rendered with is already here: a page's
    // `await fetchSession()` makes no second request in the browser.
    if (import.meta.client && ready.value && nuxtApp.isHydrating) {
      return (session.value && user.value ? { session: session.value, user: user.value, access: access.value } : null) as SessionData | null
    }
    const data = requestFetch ? await serverSession(requestFetch) : (await client.getSession()).data
    session.value = data?.session ?? null
    user.value = data?.user ?? null
    access.value = data?.access ?? NO_ACCESS
    ready.value = true
    return data
  }

  /**
   * Signs in with email and password. When the account uses two-factor authentication, the result
   * has `twoFactorRequired: true`, nobody is signed in yet, and (unless `twoFactorPage: false`) the
   * browser goes to `/accounts/two-factor` for the code.
   */
  async function signIn(email: string, password: string, options: KnitSignInOptions = {}) {
    const result = await client.signIn.email({ email, password, ...(options.rememberMe === undefined ? {} : { rememberMe: options.rememberMe }) })
    const twoFactorRequired = Boolean(result.data && 'twoFactorRedirect' in result.data && result.data.twoFactorRedirect)
    if (twoFactorRequired) {
      const page = options.twoFactorPage ?? '/accounts/two-factor'
      if (page) await navigateTo({ path: page, query: options.redirectTo ? { redirect: options.redirectTo } : {} })
    }
    else if (!result.error) await fetchSession()
    return { ...result, twoFactorRequired }
  }

  /**
   * Signs in (or up) with a provider: `github`, `google`, …, or `oidc`. The browser leaves for the
   * provider and comes back to `callbackURL`; errors land on `/accounts/login?error=…`.
   * @param provider A provider id from `useSignInOptions()`.
   * @param callbackURL Where to land after signing in. Default: `/`.
   */
  function signInWith(provider: string, callbackURL = '/') {
    return client.signIn.social({ provider, callbackURL, errorCallbackURL: '/accounts/login' })
  }

  /** Signs in with a passkey (the browser asks which one). */
  async function signInWithPasskey() {
    const result = await client.signIn.passkey()
    if (!result.error) await fetchSession()
    return result
  }

  /**
   * The second step of a two-factor sign-in, with a code from the authenticator app.
   * @param code The 6-digit code.
   * @param trustDevice Skip the code on this device for 30 days.
   */
  async function verifyTotp(code: string, trustDevice = false) {
    const result = await client.twoFactor.verifyTotp({ code, trustDevice })
    if (!result.error) await fetchSession()
    return result
  }

  /**
   * The second step of a two-factor sign-in, with one of the backup codes (each works once).
   * @param code A backup code.
   * @param trustDevice Skip the code on this device for 30 days.
   */
  async function verifyBackupCode(code: string, trustDevice = false) {
    const result = await client.twoFactor.verifyBackupCode({ code, trustDevice })
    if (!result.error) await fetchSession()
    return result
  }

  /**
   * Starts two-factor enrolment: returns the `totpURI` (show it as a QR code) and the backup codes.
   * Two-factor is on once `confirmTwoFactor()` accepts a code from the app.
   * @param password The current password; leave it out for accounts that have none (provider or passkey sign-in only).
   */
  function enableTwoFactor(password?: string) {
    return client.twoFactor.enable(password ? { password } : {})
  }

  /** Confirms enrolment with a code from the authenticator app, which turns two-factor on. */
  async function confirmTwoFactor(code: string) {
    const result = await client.twoFactor.verifyTotp({ code })
    if (!result.error) await fetchSession()
    return result
  }

  /** Turns two-factor authentication off. `password` is required for accounts that have one. */
  async function disableTwoFactor(password?: string) {
    const result = await client.twoFactor.disable(password ? { password } : {})
    if (!result.error) await fetchSession()
    return result
  }

  /** Replaces the backup codes with new ones (the old ones stop working). */
  function generateBackupCodes(password?: string) {
    return client.twoFactor.generateBackupCodes(password ? { password } : {})
  }

  /** Signs up; the verification email links back to `/accounts/verify-email`. */
  async function signUp(name: string, email: string, password: string) {
    const result = await client.signUp.email({
      name,
      email,
      password,
      callbackURL: '/accounts/verify-email?verified=1',
    })
    if (!result.error) await fetchSession()
    return result
  }

  async function signOut() {
    const result = await client.signOut()
    clear()
    return result
  }

  /** Emails a reset link that lands on `/accounts/password-reset/confirm?token=…`. */
  function requestPasswordReset(email: string) {
    return client.requestPasswordReset({ email, redirectTo: '/accounts/password-reset/confirm' })
  }

  function resetPassword(token: string, newPassword: string) {
    return client.resetPassword({ token, newPassword })
  }

  async function changePassword(currentPassword: string, newPassword: string, revokeOtherSessions = true) {
    const result = await client.changePassword({ currentPassword, newPassword, revokeOtherSessions })
    if (!result.error) await fetchSession()
    return result
  }

  function sendVerificationEmail(email: string) {
    return client.sendVerificationEmail({ email, callbackURL: '/accounts/verify-email?verified=1' })
  }

  async function verifyEmail(token: string) {
    const result = await client.verifyEmail({ query: { token } })
    if (!result.error) await fetchSession()
    return result
  }

  async function updateProfile(data: { name?: string, image?: string | null }) {
    const result = await client.updateUser(data)
    if (!result.error) await fetchSession()
    return result
  }

  return {
    client,
    session,
    user,
    access,
    permissions,
    ready,
    loggedIn,
    isAdmin,
    isSuperuser,
    isStaff,
    canAccessAdmin,
    can,
    fetchSession,
    signIn,
    signInWith,
    signInWithPasskey,
    verifyTotp,
    verifyBackupCode,
    enableTwoFactor,
    confirmTwoFactor,
    disableTwoFactor,
    generateBackupCodes,
    signUp,
    signOut,
    requestPasswordReset,
    resetPassword,
    changePassword,
    sendVerificationEmail,
    verifyEmail,
    updateProfile,
  }
}

/**
 * The sign-in methods this site offers, from `GET /api/_knit/auth/options`: enabled providers
 * (`providers`, `oidc`), the two-factor mode and whether passkeys are on. Awaitable like `useFetch`.
 * @example
 * ```ts
 * const { data: options } = await useSignInOptions()
 * const { signInWith } = useAuth()
 * // <UButton v-for="p in options.providers" :label="p.label" @click="signInWith(p.id)" />
 * ```
 */
export function useSignInOptions() {
  return useFetch<SignInOptions>('/api/_knit/auth/options', {
    key: 'knit:auth:sign-in-options',
    default: () => DEFAULT_SIGN_IN_OPTIONS,
  })
}
