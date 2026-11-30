import { inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminBulkDeleteResponse } from '../../../../shared/admin'

const bodySchema = z.object({
  ids: z.array(z.union([z.string(), z.number()])).min(1).max(500),
})

/** Bulk delete (Django: "Delete selected" action). Body: `{ ids: [...] }`. */
export default defineEventHandler(async (event): Promise<AdminBulkDeleteResponse> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'delete')

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Expected { ids: [...] }' })

  const numeric = info.primaryColumn.dataType === 'number'
  const ids = parsed.data.ids.map(id => (numeric ? Number(id) : String(id)))
  if (numeric && ids.some(id => !Number.isInteger(id))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id in selection' })
  }

  if (model.tableName === 'auth_user') {
    const session = await requireAdmin(event)
    if (ids.includes(session.user.id)) {
      throw createError({ statusCode: 400, statusMessage: 'You cannot delete your own account.' })
    }
  }

  try {
    const deleted = await useDB()
      .delete(model.table)
      .where(inArray(info.primaryColumn, ids))
      .returning({ id: info.primaryColumn })
    return { deleted: deleted.length }
  }
  catch (error) {
    translateDbError(error, info)
  }
})
