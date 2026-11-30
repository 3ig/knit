import { createAuthClient } from 'better-auth/vue'
import { adminClient } from 'better-auth/client/plugins'

function makeClient(baseURL: string, headers?: Record<string, string>) {
  return createAuthClient({
    baseURL,
    basePath: '/api/auth',
    plugins: [adminClient()],
    fetchOptions: headers ? { headers } : undefined,
  })
}

type AuthClient = ReturnType<typeof makeClient>
type SessionData = AuthClient['$Infer']['Session']

let _client: AuthClient | undefined

/**
 * Reactive BetterAuth state + actions. SSR-safe: the session is fetched with the
 * incoming request's cookies on the server and hydrated into `useState` on the client.
 */
export function useAuth() {
  const url = useRequestURL()
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
  const client: AuthClient = import.meta.server
    ? makeClient(url.origin, headers)
    : (_client ??= makeClient(url.origin))

  const session = useState<SessionData['session'] | null>('framework:auth:session', () => null)
  const user = useState<SessionData['user'] | null>('framework:auth:user', () => null)
  const ready = useState<boolean>('framework:auth:ready', () => false)

  const loggedIn = computed(() => !!user.value)
  const isAdmin = computed(() =>
    (user.value?.role ?? '').split(',').map(r => r.trim()).includes('admin'),
  )

  async function fetchSession(): Promise<SessionData | null> {
    const { data } = await client.getSession()
    session.value = data?.session ?? null
    user.value = data?.user ?? null
    ready.value = true
    return data
  }

  async function signIn(email: string, password: string) {
    const result = await client.signIn.email({ email, password })
    if (!result.error) await fetchSession()
    return result
  }

  async function signUp(name: string, email: string, password: string) {
    const result = await client.signUp.email({ name, email, password })
    if (!result.error) await fetchSession()
    return result
  }

  async function signOut() {
    const result = await client.signOut()
    session.value = null
    user.value = null
    return result
  }

  return { client, session, user, ready, loggedIn, isAdmin, fetchSession, signIn, signUp, signOut }
}
