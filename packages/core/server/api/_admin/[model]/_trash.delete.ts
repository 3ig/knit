import { z } from 'zod'
import type { AdminBulkDeleteResponse } from '../../../../shared/admin'
import { atomic, type ModelDatabase, type WhereInput } from '../../../lib/models'

const bodySchema = z.object({
  ids: z.array(z.union([z.string(), z.number()])).min(1).max(500),
})

/**
 * Deletes rows in the trash of a soft-delete model for good (`DELETE /api/_admin/:model/_trash`, the
 * trash's "Delete permanently"). Body:
 * `{ ids: [...] }`. Needs the delete permission and `<app>.hard_delete_<model>` (superusers have
 * both); the policy's `delete` rule applies to each row. All or nothing.
 */
export default defineEventHandler(async (event): Promise<AdminBulkDeleteResponse> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'delete')
  if (!info.meta.softDelete) throw createError({ statusCode: 404, statusMessage: `${info.meta.labelPlural} have no trash` })

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Expected { ids: [...] }' })
  const ids = [...new Set(parseAdminIds(parsed.data.ids, info.primaryColumn))]

  let removed: Record<string, unknown>[]
  try {
    removed = await atomic(useDB() as unknown as ModelDatabase, async (tx) => {
      // Only rows in the trash: a live row is deleted (moved to the trash) first.
      const objects = await adminObjects(event, model.table, tx)
      const inTrash = await objects.onlyDeleted().count({ [info.meta.primaryKey]: ids } as WhereInput<typeof model.table>)
      if (inTrash !== ids.length) throw createError({ statusCode: 404, statusMessage: `Some of the selected ${info.meta.labelPlural.toLowerCase()} are not in the trash` })
      const rows: Record<string, unknown>[] = []
      for (const id of ids) rows.push(await objects.hardDelete(id) as Record<string, unknown>)
      return rows
    })
  }
  catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    translateDbError(error, info)
  }

  await adminLog(event, removed.map(row => ({
    model: info.meta.slug,
    objectId: row[info.meta.primaryKey] as string | number,
    objectRepr: adminRowRepr(info, row, row[info.meta.primaryKey]),
    actionFlag: 'delete' as const,
    changeMessage: { permanent: true as const },
  })))
  return { deleted: removed.length }
})
