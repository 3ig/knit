import type { H3Event } from 'h3'
import type { AuthSession } from '../lib/auth'

/** @internal The `knit.auth.apiTokens.*` settings. */
export function useApiTokenSettings(): { enabled: boolean, create: 'authenticated' | 'staff', maxLifetime: number } {
  return useKnitConfig().knit.auth.apiTokens
}

/**
 * @internal
 * The signed-in user managing their own tokens: 404 while the feature is off, 401 signed out.
 * A request authenticated by a token never gets here (tokens are refused on this path).
 */
export async function requireApiTokenUser(event: H3Event): Promise<AuthSession> {
  if (!useApiTokenSettings().enabled) throw createError({ statusCode: 404, statusMessage: 'API tokens are turned off' })
  return requireAuth(event)
}

/** @internal Whether a session may create tokens for itself. */
export function canCreateApiTokens(session: AuthSession): boolean {
  return useApiTokenSettings().create === 'authenticated' || session.access.isStaff
}
