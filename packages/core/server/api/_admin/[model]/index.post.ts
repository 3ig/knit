import type { AdminRow } from '../../../../shared/admin'
import { adminSchemas, toIssues } from '../../../lib/admin/validation'

export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'create')

  const parsed = adminSchemas(model.table, info).insert.safeParse(await readBody(event))
  if (!parsed.success) throw adminValidationError(toIssues(parsed.error))

  let row: AdminRow | undefined
  try {
    ;[row] = (await useDB()
      .insert(model.table)
      .values(parsed.data as typeof model.table.$inferInsert)
      .returning(info.columns)) as AdminRow[]
  }
  catch (error) {
    translateDbError(error, info)
  }
  if (!row) throw createError({ statusCode: 500, statusMessage: 'Insert returned no row' })

  const id = row[info.meta.primaryKey]
  await adminLog(event, [{
    model: info.meta.slug,
    objectId: String(id),
    objectRepr: adminRowRepr(info, row, id),
    actionFlag: 'add',
    changeMessage: { fields: Object.keys(parsed.data) },
  }])
  setResponseStatus(event, 201)
  return row
})
