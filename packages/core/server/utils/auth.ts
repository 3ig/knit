import type { H3Event } from 'h3'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { ADMIN_ROLE, createAuth, hasRole, type AuthSession } from '../lib/auth'

type ServerAuth = ReturnType<typeof createAuth<Framework.Schema>>

let _auth: ServerAuth | undefined

const DEV_SECRET = 'framework-insecure-dev-secret-change-me-0123456789'

/** Singleton BetterAuth instance bound to `useDB()`. */
export function useServerAuth(): ServerAuth {
  if (!_auth) {
    const config = useRuntimeConfig()
    let secret = config.betterAuth.secret
    if (!secret) {
      if (!import.meta.dev) {
        throw new Error('[framework] NUXT_BETTER_AUTH_SECRET must be set in production.')
      }
      console.warn('[framework] NUXT_BETTER_AUTH_SECRET is not set; using an insecure development secret.')
      secret = DEV_SECRET
    }
    // `createAuth` is typed for PGlite, but BetterAuth's drizzle adapter only uses the pg-core
    // query API that both backends share (see FrameworkDatabase in lib/db.ts).
    const db = useDB() as unknown as PgliteDatabase<Framework.Schema>
    _auth = createAuth({ db, secret, baseURL: config.betterAuth.url })
  }
  return _auth
}

/** Returns the current session (or `null`), cached per request. */
export async function getAuthSession(event: H3Event): Promise<AuthSession | null> {
  if (event.context.authSession !== undefined) return event.context.authSession
  const result = await useServerAuth().api.getSession({ headers: event.headers })
  event.context.authSession = result ?? null
  return event.context.authSession
}

/** Throws 401 unless a user is signed in. */
export async function requireAuth(event: H3Event): Promise<AuthSession> {
  const session = await getAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  if (session.user.banned) throw createError({ statusCode: 403, statusMessage: 'Account is banned' })
  return session
}

/** Throws 401/403 unless the signed-in user has the `admin` role. */
export async function requireAdmin(event: H3Event): Promise<AuthSession> {
  const session = await requireAuth(event)
  if (!hasRole(session.user.role, ADMIN_ROLE)) {
    throw createError({ statusCode: 403, statusMessage: 'Admin role required' })
  }
  return session
}

declare module 'h3' {
  interface H3EventContext {
    authSession?: AuthSession | null
  }
}
