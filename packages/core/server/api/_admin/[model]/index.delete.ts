import { z } from 'zod'
import type { AdminBulkDeleteResponse } from '../../../../shared/admin'
// Explicit: Vue also exports a global `useModel` (v-model helper) that shadows the auto-import.
import { useModel } from '../../../utils/models'

const bodySchema = z.object({
  ids: z.array(z.union([z.string(), z.number()])).min(1).max(500),
})

/** Bulk delete (Django: "Delete selected" action). Body: `{ ids: [...] }`. Signals run per row. */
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

  const objects = useModel(model.table)
  const rows = (await objects.find({ where: { [info.meta.primaryKey]: ids } })).map(r => adminRowView(info, r))
  const count = await objects.bulkDelete(ids)

  await adminLog(event, rows.map(row => ({
    model: info.meta.slug,
    objectId: row[info.meta.primaryKey] as string | number,
    objectRepr: adminRowRepr(info, row, row[info.meta.primaryKey]),
    actionFlag: 'delete' as const,
  })))
  return { deleted: count }
})
