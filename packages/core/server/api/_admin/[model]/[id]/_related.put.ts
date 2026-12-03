import { and, eq } from 'drizzle-orm'
import { notDeletedWhere } from '../../../../lib/models'
import type { AdminRow } from '../../../../../shared/admin'
import { applyRelated, planRelated, relatedPayloadSchema } from '../../../../lib/admin/related'

/**
 * Saves inline child rows and many-to-many selections for one parent row, after the parent itself.
 * Body: `AdminRelatedPayload`. Validation errors are 422 with paths like `inlines.<name>.<row>.<field>`.
 * The form checks the same payload with `POST …/_validate_related` before it saves the parent, so a
 * refusal here (a race, or a caller that skipped the check) means the parent is saved and its
 * related rows are not: nothing of the payload is applied (one transaction).
 */
export default defineEventHandler(async (event): Promise<{ saved: true }> => {
  const { model, info } = resolveAdminModel(event)
  assertAdminPermission(info, 'update')
  const id = parseAdminId(event, info.primaryColumn)

  const body = relatedPayloadSchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Invalid related payload' })

  const db = useAdminDB()
  const [parent] = (await db.select(info.columns).from(model.table).where(and(eq(info.primaryColumn, id), notDeletedWhere(model.table))).limit(1)) as AdminRow[]
  if (!parent) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
  // Inline rows and selections belong to the parent: changing them needs the policy's `change` on it.
  await assertAdminRowAllowed(event, model.table, info.meta.primaryKey, parent, 'change')

  const { issues, plan } = planRelated(info, body.data)
  if (issues.length) throw adminValidationError(issues)
  // Each inline child is a row of its own model: its permissions apply here, its row-level policy in the writes.
  // Selections: only newly added targets must be visible; links the user can't see are kept.
  await assertAdminRelatedAllowed(event, plan, id)

  let changeMessage
  try {
    changeMessage = await applyRelated(db, id, plan, await requestActor(event))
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
