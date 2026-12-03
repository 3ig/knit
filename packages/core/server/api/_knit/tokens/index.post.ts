import { z } from 'zod'
import type { ApiTokenCreated } from '../../../../shared/api-tokens'
import { apiTokenInfo, createApiToken } from '../../../lib/api-tokens'
import { ValidationError } from '../../../lib/models'

const input = z.object({
  name: z.string().trim().min(1, 'Give the token a name.').max(100),
  permissions: z.array(z.string().min(1)).max(500).nullish(),
  expiresInDays: z.number().int().min(1).max(3650).nullish(),
})

/**
 * Creates an API token for the signed-in user and returns it once. A token can only be narrowed
 * to permissions its user holds.
 */
export default defineEventHandler(async (event): Promise<ApiTokenCreated> => {
  const session = await requireApiTokenUser(event)
  if (!canCreateApiTokens(session)) throw createError({ statusCode: 403, statusMessage: 'You may not create API tokens' })
  await limitRequest(event, 'api-tokens', { max: 20, window: 3600 }, 'writes')

  const parsed = input.safeParse(await readBody(event))
  if (!parsed.success) throw new ValidationError(parsed.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })))
  const { name, permissions, expiresInDays } = parsed.data
  const unknown = (permissions ?? []).filter(p => !session.access.permissions.includes(p))
  if (unknown.length) throw new ValidationError({ permissions: `You don't have: ${unknown.join(', ')}` })

  const { token, row } = await createApiToken(useDB() as unknown as Parameters<typeof createApiToken>[0], {
    userId: session.user.id,
    name,
    permissions: permissions ?? null,
    expiresAt: expiresInDays ? new Date(Date.now() + expiresInDays * 86_400_000) : null,
    maxLifetimeDays: useApiTokenSettings().maxLifetime,
  })
  setResponseStatus(event, 201)
  return { ...apiTokenInfo(row), token }
})
