import type { AdminRow } from '../../../../shared/admin'

/**
 * Create. Goes through `useModel`, so the model's validators, `clean()` and save signals run
 * exactly as they do for application code; `fields` keeps the admin's read-only rules.
 */
export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'create')

  const body = await readBody(event)
  // Acting as the signed-in user: the policy's `assignOwner` and `create` rule apply.
  const created = await (await adminObjects(event, model.table)).createFromInput(body, { fields: info.writableKeys })
  const row = adminRowView(info, created)

  const id = row[info.meta.primaryKey]
  await adminLog(event, [{
    model: info.meta.slug,
    objectId: String(id),
    objectRepr: adminRowRepr(info, row, id),
    actionFlag: 'add',
    changeMessage: { fields: Object.keys(body ?? {}).filter(k => info.writableKeys.includes(k)) },
  }])
  setResponseStatus(event, 201)
  return row
})
