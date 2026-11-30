import { eq } from 'drizzle-orm'
import type { AdminRow } from '../../../../../shared/admin'
import { applyRelated, planRelated, relatedPayloadSchema } from '../../../../lib/admin/related'

/**
 * Saves inline child rows and many-to-many selections for one parent row, after the parent itself.
 * Body: `AdminRelatedPayload`. Validation errors are 422 with paths like `inlines.<name>.<row>.<field>`.
 */
export default defineEventHandler(async (event): Promise<{ saved: true }> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'update')
  const id = parseAdminId(event, info.primaryColumn)

  const body = relatedPayloadSchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Invalid related payload' })

  const db = useAdminDB()
  const [parent] = (await db.select(info.columns).from(model.table).where(eq(info.primaryColumn, id)).limit(1)) as AdminRow[]
  if (!parent) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })

  const { issues, plan } = planRelated(info, body.data)
  if (issues.length) throw adminValidationError(issues)

  let changeMessage
  try {
    changeMessage = await applyRelated(db, id, plan)
  }
  catch (error) {
    const child = plan.inlines[0]?.inline.info
    translateDbError(error, child ?? info)
  }

  if (changeMessage) {
    await adminLog(event, [{
      model: info.meta.slug,
      objectId: id,
      objectRepr: adminRowRepr(info, parent, id),
      actionFlag: 'change',
      changeMessage,
    }])
  }
  return { saved: true }
})
