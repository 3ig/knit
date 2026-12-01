import { createAuthClient } from 'better-auth/vue'
import { adminClient, customSessionClient } from 'better-auth/client/plugins'
import {
  accessCanEnterAdmin,
  accessHasPerm,
  accessHasPerms,
  NO_ACCESS,
  type AuthAccess,
  type KnitPermissionInput,
} from '#knit/auth-types'
import type { KnitAuth } from '../../server/lib/auth'

function makeClient(baseURL: string, headers?: Record<string, string>) {
  return createAuthClient({
    baseURL,
    basePath: '/api/auth',
    plugins: [adminClient(), customSessionClient<KnitAuth>()],
    fetchOptions: headers ? { headers } : undefined,
  })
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
 * `changePassword`, `sendVerificationEmail`, `verifyEmail`, `updateProfile`, `fetchSession`) and
 * `client`, the full BetterAuth Vue client. `can()` is for the UI only; the server always enforces.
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

  async function fetchSession(): Promise<SessionData | null> {
    const data = requestFetch
      ? await requestFetch<SessionData | null>('/api/auth/get-session').catch(() => null)
      : (await client.getSession()).data
    session.value = data?.session ?? null
    user.value = data?.user ?? null
    access.value = data?.access ?? NO_ACCESS
    ready.value = true
    return data
  }

  async function signIn(email: string, password: string, options: { rememberMe?: boolean } = {}) {
    const result = await client.signIn.email({ email, password, rememberMe: options.rememberMe })
    if (!result.error) await fetchSession()
    return result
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
