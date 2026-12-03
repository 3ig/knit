import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminRow } from '../../../../shared/admin'
import { planRelated, relatedPayloadSchema } from '../../../lib/admin/related'

const querySchema = z.object({ id: z.string().min(1).max(200).optional() })

/**
 * Checks inline rows and many-to-many selections before the parent is saved, so a refused related
 * save never leaves a half-saved form: field validation, the child models' permissions, and that
 * every newly selected target is one the user may see (as `PUT …/:id/_related` checks them).
 * `?id=<parent id>` for an existing parent; without it every selected id counts as new.
 * Body: `AdminRelatedPayload`. Returns 204, 403, or 422 with `inlines.<name>.<row>.<field>` /
 * `manyToMany.<name>` issues.
 */
export default defineEventHandler(async (event): Promise<null> => {
  const { model, info } = resolveAdminModel(event)
  const query = await getValidatedQuery(event, querySchema.parse)
  const body = relatedPayloadSchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Invalid related payload' })
  const { issues, plan } = planRelated(info, body.data)
  if (issues.length) throw adminValidationError(issues)

  let parentId: string | number | undefined
  if (query.id !== undefined) {
    parentId = parseAdminIds([query.id], info.primaryColumn)[0]!
    const [parent] = (await useAdminDB().select(info.columns).from(model.table).where(and(eq(info.primaryColumn, parentId), await adminScope(event, model.table))).limit(1)) as AdminRow[]
    if (!parent) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
  }
  await assertAdminRelatedAllowed(event, plan, parentId)
  setResponseStatus(event, 204)
  return null
})
