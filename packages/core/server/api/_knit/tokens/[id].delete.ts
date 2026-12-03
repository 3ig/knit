import { revokeApiToken } from '../../../lib/api-tokens'

/** Revokes one of the signed-in user's API tokens. */
export default defineEventHandler(async (event) => {
  const session = await requireApiTokenUser(event)
  const id = getRouterParam(event, 'id') ?? ''
  const revoked = await revokeApiToken(useDB() as unknown as Parameters<typeof revokeApiToken>[0], id, session.user.id)
  if (!revoked) throw createError({ statusCode: 404, statusMessage: 'No such token' })
  setResponseStatus(event, 204)
  return null
})
