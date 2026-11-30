import { inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminBulkDeleteResponse, AdminRow } from '../../../../shared/admin'

const bodySchema = z.object({
  ids: z.array(z.union([z.string(), z.number()])).min(1).max(500),
})

/** Bulk delete (Django: "Delete selected" action). Body: `{ ids: [...] }`. */
export default defineEventHandler(async (event): Promise<AdminBulkDeleteResponse> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'delete')

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Expected { ids: [...] }' })
  const ids = parseAdminIds(parsed.data.ids, info.primaryColumn)

  if (model.tableName === 'auth_user') {
    const session = await requireAdmin(event)
    if (ids.includes(session.user.id)) {
      throw createError({ statusCode: 400, statusMessage: 'You cannot delete your own account.' })
    }
  }

  let deleted: AdminRow[] = []
  try {
    deleted = (await useDB()
      .delete(model.table)
      .where(inArray(info.primaryColumn, ids))
      .returning(info.columns)) as AdminRow[]
  }
  catch (error) {
    translateDbError(error, info)
  }

  await adminLog(event, deleted.map(row => ({
    model: info.meta.slug,
    objectId: row[info.meta.primaryKey] as string | number,
    objectRepr: adminRowRepr(info, row, row[info.meta.primaryKey]),
    actionFlag: 'delete' as const,
  })))
  return { deleted: deleted.length }
})
