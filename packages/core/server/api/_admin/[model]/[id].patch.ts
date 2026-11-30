import { eq } from 'drizzle-orm'
import type { AdminRow } from '../../../../shared/admin'
import { adminSchemas, toIssues } from '../../../lib/admin/validation'

export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'update')
  const id = parseAdminId(event, info.primaryColumn)

  const parsed = adminSchemas(model.table, info).update.safeParse(await readBody(event))
  if (!parsed.success) throw adminValidationError(toIssues(parsed.error))
  if (Object.keys(parsed.data).length === 0) {
    throw adminValidationError([{ path: '', message: 'No editable fields were provided.' }])
  }

  try {
    const [row] = await useDB()
      .update(model.table)
      .set(parsed.data as Partial<typeof model.table.$inferInsert>)
      .where(eq(info.primaryColumn, id))
      .returning(info.columns)
    if (!row) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
    return row as AdminRow
  }
  catch (error) {
    translateDbError(error, info)
  }
})
