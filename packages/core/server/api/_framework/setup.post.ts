import { z } from 'zod'
import { SETUP_MIN_PASSWORD } from '../../../shared/setup'
import { computeSetupState } from '../../lib/setup'

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(120),
  email: z.email('Enter a valid email address.').trim().toLowerCase(),
  password: z.string().min(SETUP_MIN_PASSWORD, `At least ${SETUP_MIN_PASSWORD} characters.`).max(128),
})

/**
 * Creates the first admin account. Only works while no admin exists and the wizard is allowed
 * (`NUXT_FRAMEWORK_ALLOW_SETUP`, default: dev only). Afterwards the endpoint is permanently inert.
 */
export default defineEventHandler(async (event) => {
  const { framework } = useRuntimeConfig()
  const state = await computeSetupState(useDB(), frameworkToggle(framework.allowSetup))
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

  const { user } = await useServerAuth().api.createUser({ body: { ...parsed.data, role: 'admin', data: { emailVerified: true } } })
  setResponseStatus(event, 201)
  return { id: user.id, email: user.email }
})
