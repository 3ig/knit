import { planRelated, relatedPayloadSchema } from '../../../lib/admin/related'

/**
 * Validates inline rows before the parent is saved, so a bad child row never leaves a half-saved form.
 * Body: `AdminRelatedPayload`. Returns 204, or 422 with `inlines.<name>.<row>.<field>` issues.
 */
export default defineEventHandler(async (event): Promise<null> => {
  const { info } = resolveAdminModel(event)
  const body = relatedPayloadSchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Invalid related payload' })
  const { issues } = planRelated(info, body.data)
  if (issues.length) throw adminValidationError(issues)
  setResponseStatus(event, 204)
  return null
})
