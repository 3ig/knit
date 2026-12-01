import type { AdminRow } from '../../../../shared/admin'

/** One row. Through the policy-aware model service: a row the user may not see is a 404. */
export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  const objects = await adminObjects(event, model.table)
  return adminRowView(info, await objects.get(id))
})
