import { eq } from 'drizzle-orm'
import type { AdminRow } from '../../../../shared/admin'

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

  let deleted: AdminRow[] = []
  try {
    deleted = (await useDB()
      .delete(model.table)
      .where(eq(info.primaryColumn, id))
      .returning(info.columns)) as AdminRow[]
  }
  catch (error) {
    translateDbError(error, info)
  }
  if (!deleted.length) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })

  await adminLog(event, [{
    model: info.meta.slug,
    objectId: id,
    objectRepr: adminRowRepr(info, deleted[0], id),
    actionFlag: 'delete',
  }])
  return { deleted: true }
})
