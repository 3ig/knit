import { asc, ilike, or } from 'drizzle-orm'
import { z } from 'zod'
import type { UserSummary } from '../../../../../shared/auth'
import { user } from '../../../../database/schema'

const querySchema = z.object({ q: z.string().trim().max(200).optional() })

/** Users matching `?q=` (email or name), at most 50. */
export default defineEventHandler(async (event): Promise<UserSummary[]> => {
  await requireAdminPermission(event, 'auth.view_user')
  const { q } = await getValidatedQuery(event, querySchema.parse)
  const pattern = q ? `%${q.replace(/[\\%_]/g, c => `\\${c}`)}%` : undefined
  const rows = await useDB()
    .select({ id: user.id, name: user.name, email: user.email, role: user.role, banned: user.banned, twoFactor: user.twoFactorEnabled })
    .from(user)
    .where(pattern ? or(ilike(user.email, pattern), ilike(user.name, pattern)) : undefined)
    .orderBy(asc(user.email))
    .limit(50)
  return rows.map(r => ({ ...r, banned: Boolean(r.banned), twoFactor: Boolean(r.twoFactor) }))
})
