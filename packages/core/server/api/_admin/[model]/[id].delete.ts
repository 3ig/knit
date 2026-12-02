/** Delete one row through the model service as the signed-in user (policy checked; delete signals run in the same transaction). */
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

  const deleted = adminRowView(info, await (await adminObjects(event, model.table)).delete(id))
  await adminLog(event, [{
    model: info.meta.slug,
    objectId: id,
    objectRepr: adminRowRepr(info, deleted, id),
    actionFlag: 'delete',
    ...(info.meta.softDelete ? { changeMessage: { trashed: true as const } } : {}),
  }])
  return { deleted: true }
})
