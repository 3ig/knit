import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { authGroup, authGroupPermissions } from '../../../../database/schema'
import { setGroupPermissions } from '../../../../lib/permissions'

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(150).optional(),
  permissionIds: z.array(z.number().int().positive()).max(5000).optional(),
})

/** Renames a group and/or replaces its permissions. */
export default defineEventHandler(async (event) => {
  const session = await requireAdminPermission(event, 'auth.change_group')
  const id = parseGroupId(getRouterParam(event, 'id'))
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({ statusCode: 422, statusMessage: parsed.error.issues[0]?.message ?? 'Validation failed' })
  }
  const db = useDB()
  const [group] = await db.select({ id: authGroup.id }).from(authGroup).where(eq(authGroup.id, id))
  if (!group) throw createError({ statusCode: 404, statusMessage: 'Group not found' })

  if (parsed.data.permissionIds) {
    const current = await db
      .select({ id: authGroupPermissions.permissionId })
      .from(authGroupPermissions)
      .where(eq(authGroupPermissions.groupId, id))
    const currentIds = new Set(current.map(c => c.id))
    await assertCanGrantPermissions(session.access, parsed.data.permissionIds.filter(p => !currentIds.has(p)))
    try {
      await setGroupPermissions(db, id, parsed.data.permissionIds)
    }
    catch {
      throw createError({ statusCode: 422, statusMessage: 'One or more permissions do not exist.' })
    }
  }
  if (parsed.data.name) {
    try {
      await db.update(authGroup).set({ name: parsed.data.name }).where(eq(authGroup.id, id))
    }
    catch {
      throw createError({ statusCode: 409, statusMessage: `A group named "${parsed.data.name}" already exists.` })
    }
  }
  return { ok: true }
})
