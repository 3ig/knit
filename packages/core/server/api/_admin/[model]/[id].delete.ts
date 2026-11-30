// Explicit: Vue also exports a global `useModel` (v-model helper) that shadows the auto-import.
import { useModel } from '../../../utils/models'
/** Delete one row through `useModel` (delete signals run in the same transaction). */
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

  const deleted = adminRowView(info, await useModel(model.table).delete(id))
  await adminLog(event, [{
    model: info.meta.slug,
    objectId: id,
    objectRepr: adminRowRepr(info, deleted, id),
    actionFlag: 'delete',
  }])
  return { deleted: true }
})
