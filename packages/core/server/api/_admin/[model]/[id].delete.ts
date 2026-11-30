import { eq } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'delete')
  const id = parseAdminId(event, info.primaryColumn)

  if (model.tableName === 'auth_user') {
    const session = await requireAdmin(event)
    if (session.user.id === id) {
      throw createError({ statusCode: 400, statusMessage: 'You cannot delete your own account.' })
    }
  }

  try {
    const deleted = await useDB()
      .delete(model.table)
      .where(eq(info.primaryColumn, id))
      .returning({ id: info.primaryColumn })
    if (!deleted.length) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
    return { deleted: true }
  }
  catch (error) {
    translateDbError(error, info)
  }
})
