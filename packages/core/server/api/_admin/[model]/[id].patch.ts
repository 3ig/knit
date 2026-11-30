import type { AdminRow } from '../../../../shared/admin'
// Explicit: Vue also exports a global `useModel` (v-model helper) that shadows the auto-import.
import { useModel } from '../../../utils/models'

/** Partial update through `useModel` (validators, `clean()`, save signals, row lock). */
export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'update')
  const id = parseAdminId(event, info.primaryColumn)
  const body = await readBody(event)

  const objects = useModel(model.table)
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
