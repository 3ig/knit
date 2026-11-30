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

  const db = useDB()
  const [before] = (await db.select(info.columns).from(model.table).where(eq(info.primaryColumn, id)).limit(1)) as AdminRow[]
  if (!before) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })

  let row: AdminRow | undefined
  try {
    ;[row] = (await db
      .update(model.table)
      .set(parsed.data as Partial<typeof model.table.$inferInsert>)
      .where(eq(info.primaryColumn, id))
      .returning(info.columns)) as AdminRow[]
  }
  catch (error) {
    translateDbError(error, info)
  }
  if (!row) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })

  const changed = adminChangedFields(before, row, Object.keys(parsed.data))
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
