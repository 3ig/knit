import type { AdminRow } from '../../../../shared/admin'
/**
 * Partial update through the model service (validators, `clean()`, save signals, row lock), acting
 * as the signed-in user: the model's row-level policy is checked against the locked row (403).
 */
export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'update')
  const id = parseAdminId(event, info.primaryColumn)
  const body = await readBody(event)

  const objects = await adminObjects(event, model.table)
  const before = adminRowView(info, await objects.get(id))
  const row = adminRowView(info, await objects.updateFromInput(id, body, { fields: info.writableKeys }))

  const sent = Object.keys(body ?? {}).filter(k => info.writableKeys.includes(k))
  const changed = adminChangedFields(before, row, sent)
  if (changed.length) {
    await adminLog(event, [{
      model: info.meta.slug,
      objectId: id,
      objectRepr: adminRowRepr(info, row, id),
      actionFlag: 'change',
      changeMessage: { fields: changed },
    }])
  }
  return row
})
