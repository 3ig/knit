import type { AdminRow } from '../../../../shared/admin'
import { adminSchemas, toIssues } from '../../../lib/admin/validation'

export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'create')

  const parsed = adminSchemas(model.table, info).insert.safeParse(await readBody(event))
  if (!parsed.success) throw adminValidationError(toIssues(parsed.error))

  try {
    const [row] = await useDB()
      .insert(model.table)
      .values(parsed.data as typeof model.table.$inferInsert)
      .returning(info.columns)
    setResponseStatus(event, 201)
    return row as AdminRow
  }
  catch (error) {
    translateDbError(error, info)
  }
})
