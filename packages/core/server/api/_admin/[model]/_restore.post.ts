import { z } from 'zod'
import type { AdminBulkRestoreResponse } from '../../../../shared/admin'
import { atomic, type ModelDatabase } from '../../../lib/models'

const bodySchema = z.object({
  ids: z.array(z.union([z.string(), z.number()])).min(1).max(500),
})

/**
 * Takes rows of a soft-delete model out of the trash. Body: `{ ids: [...] }`. As the signed-in user
 * (the policy's `change` rule applies to each row), all or nothing.
 */
export default defineEventHandler(async (event): Promise<AdminBulkRestoreResponse> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'update')
  if (!info.meta.softDelete) throw createError({ statusCode: 404, statusMessage: `${info.meta.labelPlural} have no trash` })

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Expected { ids: [...] }' })
  const ids = [...new Set(parseAdminIds(parsed.data.ids, info.primaryColumn))]

  let restored: Record<string, unknown>[]
  try {
    restored = await atomic(useDB() as unknown as ModelDatabase, async (tx) => {
      const objects = await adminObjects(event, model.table, tx)
      const rows: Record<string, unknown>[] = []
      for (const id of ids) rows.push(await objects.restore(id) as Record<string, unknown>)
      return rows
    })
  }
  catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    translateDbError(error, info)
  }

  await adminLog(event, restored.map(row => ({
    model: info.meta.slug,
    objectId: row[info.meta.primaryKey] as string | number,
    objectRepr: adminRowRepr(info, row, row[info.meta.primaryKey]),
    actionFlag: 'change' as const,
    changeMessage: { restored: true as const },
  })))
  return { restored: restored.length }
})
