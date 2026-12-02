import { and, eq } from 'drizzle-orm'
import { notDeletedWhere } from '../../../../../lib/models'
import { z } from 'zod'
import type { AdminActionInput, AdminActionResponse, AdminRow } from '../../../../../../shared/admin'
import { AdminActionError } from '../../../../../lib/admin'

const bodySchema = z.object({ input: z.record(z.string(), z.unknown()).default({}) })

function inputSchema(input: AdminActionInput): z.ZodType {
  switch (input.type) {
    case 'boolean':
      return z.boolean().default(false)
    case 'number':
      return input.required ? z.coerce.number() : z.coerce.number().optional()
    case 'datetime': {
      const date = z.coerce.date()
      return input.required ? date : z.union([z.literal('').transform(() => undefined), date]).optional()
    }
    default: {
      let text = z.string().trim()
      if (input.required) text = text.min(Math.max(1, input.minLength ?? 1), input.minLength ? `At least ${input.minLength} characters.` : 'This field is required.')
      else if (input.minLength) return z.union([z.literal(''), text.min(input.minLength, `At least ${input.minLength} characters.`)]).optional()
      return input.required ? text : text.optional()
    }
  }
}

/** Runs one of the model's `objectActions` on a single row. Body: `{ input }` from the action's inputs. */
export default defineEventHandler(async (event): Promise<AdminActionResponse> => {
  const { model, info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  const name = getRouterParam(event, 'action') ?? ''
  const action = model.config.objectActions?.find(a => a.name === name)
  if (!action) throw createError({ statusCode: 404, statusMessage: `Unknown action "${name}"` })

  const db = useAdminDB()
  // Not in the trash; the policy's scope and rules are checked next.
  const [row] = (await db.select().from(model.table).where(and(eq(info.primaryColumn, id), notDeletedWhere(model.table))).limit(1)) as AdminRow[]
  if (!row) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
  await assertAdminRowAllowed(event, model.table, info.meta.primaryKey, row, 'change')
  if (action.visible && !action.visible(row)) {
    throw createError({ statusCode: 400, statusMessage: `“${action.label}” isn’t available for this ${info.meta.label.toLowerCase()}` })
  }

  const body = bodySchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Expected { input: {...} }' })
  const shape = Object.fromEntries((action.inputs ?? []).map(i => [i.key, inputSchema(i)]))
  const parsedInput = z.object(shape).safeParse(body.data.input)
  if (!parsedInput.success) {
    throw adminValidationError(parsedInput.error.issues.map(i => ({ path: i.path.map(String).join('.'), message: i.message })))
  }

  const responseHeaders = new Headers()
  let result: Awaited<ReturnType<typeof action.handler>>
  try {
    result = await action.handler({
      id,
      row,
      db,
      user: await adminActor(event),
      input: parsedInput.data,
      auth: useServerAuth() as unknown as Parameters<typeof action.handler>[0]['auth'],
      headers: event.headers,
      responseHeaders,
    })
  }
  catch (error) {
    if (error instanceof AdminActionError) throw createError({ statusCode: 400, statusMessage: error.message })
    // BetterAuth APIError: { status, body: { message } }
    const apiError = error as { statusCode?: number, status?: string | number, body?: { message?: string }, message?: string }
    if (apiError.body?.message) throw createError({ statusCode: 400, statusMessage: apiError.body.message })
    if (apiError.statusCode) throw error
    translateDbError(error, info)
  }

  for (const cookie of responseHeaders.getSetCookie()) appendResponseHeader(event, 'set-cookie', cookie)

  const message = result?.message ?? `${action.label}: done`
  await adminLog(event, [{
    model: info.meta.slug,
    objectId: id,
    objectRepr: adminRowRepr(info, row, id),
    actionFlag: 'action',
    changeMessage: { action: action.label, ...(result?.message !== undefined ? { note: result.message } : {}) },
  }])

  const redirect = result?.redirect && result.redirect.startsWith('/') && !result.redirect.startsWith('//') ? result.redirect : undefined
  return {
    message,
    ...(result?.params !== undefined ? { params: result.params } : {}),
    ...(result?.key !== undefined ? { key: result.key } : {}),
    ...(redirect !== undefined ? { redirect } : {}),
  }
})
