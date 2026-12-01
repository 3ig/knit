import { z } from 'zod'
import { SETUP_MIN_PASSWORD } from '../../../shared/setup'
import { computeSetupState, createFirstAdmin } from '../../lib/setup'

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(120),
  email: z.email('Enter a valid email address.').trim().toLowerCase(),
  password: z.string().min(SETUP_MIN_PASSWORD, `At least ${SETUP_MIN_PASSWORD} characters.`).max(128),
})

/**
 * Creates the first admin account. Only works while no admin exists and the wizard is allowed
 * (`NUXT_KNIT_ALLOW_SETUP`, default: dev only). Afterwards the endpoint is permanently inert.
 */
export default defineEventHandler(async (event) => {
  const { knit } = useKnitConfig()
  const state = await computeSetupState(useDB(), knitToggle(knit.allowSetup))
  if (state !== 'needs-admin') {
    throw createError({ statusCode: 403, statusMessage: `Setup is not available (${state}).` })
  }

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Validation failed',
      data: { issues: parsed.error.issues.map(i => ({ path: i.path.map(String).join('.'), message: i.message })) },
    })
  }

  // Serialised and re-checked under a lock: concurrent requests create one admin between them.
  const created = await createFirstAdmin(useDB(), () => useServerAuth().api.createUser({ body: { ...parsed.data, role: 'admin', data: { emailVerified: true } } }))
  if (!created) throw createError({ statusCode: 403, statusMessage: 'Setup is not available (ready).' })
  const { user } = created
  setResponseStatus(event, 201)
  return { id: user.id, email: user.email }
})
