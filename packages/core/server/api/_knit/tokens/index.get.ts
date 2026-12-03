import type { ApiTokenList } from '../../../../shared/api-tokens'
import { apiTokenInfo, listApiTokens } from '../../../lib/api-tokens'

/** The signed-in user's API tokens (never the tokens themselves), and what a new one may be. */
export default defineEventHandler(async (event): Promise<ApiTokenList> => {
  const session = await requireApiTokenUser(event)
  const rows = await listApiTokens(useDB() as unknown as Parameters<typeof listApiTokens>[0], session.user.id)
  return {
    tokens: rows.map(apiTokenInfo),
    canCreate: canCreateApiTokens(session),
    permissions: session.access.permissions,
    maxLifetime: useApiTokenSettings().maxLifetime,
  }
})
