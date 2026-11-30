import { eq } from 'drizzle-orm'
import type { AdminRow } from '../../../../shared/admin'

export default defineEventHandler(async (event): Promise<AdminRow> => {
  const { model, info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  const [row] = await useDB().select(info.columns).from(model.table).where(eq(info.primaryColumn, id)).limit(1)
  if (!row) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
  return row as AdminRow
})
