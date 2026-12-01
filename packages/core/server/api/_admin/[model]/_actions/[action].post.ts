import { and, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminActionResponse, AdminRow } from '../../../../../shared/admin'
import { AdminActionError } from '../../../../lib/admin'

const bodySchema = z.object({
  ids: z.array(z.union([z.string(), z.number()])).min(1).max(1000),
})

/** Runs a `ModelAdmin.actions` entry on the selected rows. Body: `{ ids: [...] }`. */
export default defineEventHandler(async (event): Promise<AdminActionResponse> => {
  const { model, info } = resolveAdminModel(event)
  const name = getRouterParam(event, 'action') ?? ''
  const action = model.config.actions?.find(a => a.name === name)
  if (!action) throw createError({ statusCode: 404, statusMessage: `Unknown action "${name}"` })

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Expected { ids: [...] }' })
  const ids = parseAdminIds(parsed.data.ids, info.primaryColumn)

  const db = useAdminDB()
  // Read labels first: the action may delete or rename the rows.
  // Only rows in the user's row-level scope, and each must pass the policy's `change` rule.
  const rows = (await db.select(info.columns).from(model.table).where(and(inArray(info.primaryColumn, ids), await adminScope(event, model.table)))) as AdminRow[]
  if (!rows.length) throw createError({ statusCode: 404, statusMessage: `No matching ${info.meta.labelPlural.toLowerCase()}` })
  const access = await adminRowAccess(event, model.table, info.meta.primaryKey, rows)
  if (access && rows.some(row => !access[String(row[info.meta.primaryKey])]?.change)) {
    throw createError({ statusCode: 403, statusMessage: `You may not change some of the selected ${info.meta.labelPlural.toLowerCase()}` })
  }
  const existingIds = rows.map(r => r[info.meta.primaryKey] as string | number)

  let result: Awaited<ReturnType<typeof action.handler>>
  try {
    result = await action.handler({ ids: existingIds, db, user: await adminActor(event) })
  }
  catch (error) {
    if (error instanceof AdminActionError) throw createError({ statusCode: 400, statusMessage: error.message })
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    translateDbError(error, info)
  }

  const count = existingIds.length
  const message = result?.message
    ?? `${action.label}: ${count} ${(count === 1 ? info.meta.label : info.meta.labelPlural).toLowerCase()}`

  await adminLog(event, rows.map(row => ({
    model: info.meta.slug,
    objectId: row[info.meta.primaryKey] as string | number,
    objectRepr: adminRowRepr(info, row, row[info.meta.primaryKey]),
    actionFlag: 'action' as const,
    changeMessage: { action: action.label, ...(result?.message !== undefined ? { note: result.message } : {}) },
  })))

  return { message, params: { count, ...result?.params }, ...(result?.key !== undefined ? { key: result.key } : {}) }
})
