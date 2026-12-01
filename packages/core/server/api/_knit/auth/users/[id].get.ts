import { eq } from 'drizzle-orm'
import type { UserAccessDetail } from '../../../../../shared/auth'
import { account, authUserGroups, authUserPermissions, passkey, user } from '../../../../database/schema'
import { resolveAccess } from '../../../../lib/permissions'

/** A user's groups, direct permissions, effective access and sign-in methods. */
export default defineEventHandler(async (event): Promise<UserAccessDetail> => {
  await requireAdminPermission(event, 'auth.view_user')
  const id = decodeURIComponent(getRouterParam(event, 'id') ?? '')
  const db = useDB()
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(user)
    .where(eq(user.id, id))
  if (!row) throw createError({ statusCode: 404, statusMessage: 'User not found' })
  const groups = await db.select({ id: authUserGroups.groupId }).from(authUserGroups).where(eq(authUserGroups.userId, id))
  const perms = await db
    .select({ id: authUserPermissions.permissionId })
    .from(authUserPermissions)
    .where(eq(authUserPermissions.userId, id))
  const providers = await db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, id))
  const passkeys = await db.select({ id: passkey.id }).from(passkey).where(eq(passkey.userId, id))
  const { twoFactorEnabled, ...summary } = row
  return {
    user: { ...summary, banned: Boolean(row.banned) },
    groupIds: groups.map(g => g.id),
    permissionIds: perms.map(p => p.id),
    access: await resolveAccess(db, row),
    signIn: {
      password: providers.some(p => p.providerId === 'credential'),
      providers: providers.map(p => p.providerId).filter(p => p !== 'credential'),
      twoFactor: Boolean(twoFactorEnabled),
      passkeys: passkeys.length,
    },
  }
})
