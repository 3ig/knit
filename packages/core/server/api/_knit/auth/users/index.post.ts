import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { ADMIN_ROLE, STAFF_ROLE } from '../../../../../shared/auth'
import { randomBytes } from 'node:crypto'
import { welcomeEmail } from '../../../../lib/mail/templates'
import { toOrigin } from '../../../../lib/security'
import { user } from '../../../../database/schema'

/** How long the set-password link of a user added without a password works. */
const WELCOME_LINK_DAYS = 7

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  name: z.string().trim().max(200).optional(),
  // Empty: the user gets an email with a link to choose their own password.
  password: z.string().min(8, 'The password must be at least 8 characters.').max(128).optional(),
  staff: z.boolean().optional(),
  superuser: z.boolean().optional(),
})

/**
 * Adds a user (the admin's "Add user", `addPage` of the users model). Works whatever the sign-up
 * settings say: BetterAuth's admin API creates the user, with a hashed password or, without one,
 * an email whose link lets them choose it. Needs `auth.add_user`; only superusers add superusers.
 * The address counts as verified: an admin vouches for it.
 */
export default defineEventHandler(async (event) => {
  const session = await requireAdminPermission(event, 'auth.add_user')
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({ statusCode: 422, statusMessage: parsed.error.issues[0]?.message ?? 'Validation failed', data: { issues: parsed.error.issues } })
  }
  const body = parsed.data
  if (body.superuser && !session.access.isSuperuser) {
    throw createError({ statusCode: 403, statusMessage: 'Only superusers can add superusers.' })
  }
  const db = useDB()
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, body.email))
  if (existing) throw createError({ statusCode: 409, statusMessage: 'A user with this email already exists.' })

  const auth = useServerAuth()
  const { user: created } = await auth.api.createUser({
    body: {
      email: body.email,
      name: body.name || body.email.split('@')[0]!,
      ...(body.password ? { password: body.password } : {}),
      role: body.superuser ? ADMIN_ROLE : 'user',
      data: { emailVerified: true },
    },
  })
  // BetterAuth knows only its own roles; staff is Knit's, set like the user page does.
  if (body.staff && !body.superuser) await db.update(user).set({ role: STAFF_ROLE }).where(eq(user.id, created.id))
  // Without a password: a set-password link in BetterAuth's own reset format (the reset page
  // consumes it and creates the password), valid longer than a reset link.
  if (!body.password) {
    const token = randomBytes(24).toString('base64url')
    const context = await auth.$context
    await context.internalAdapter.createVerificationValue({
      identifier: `reset-password:${token}`,
      value: created.id,
      expiresAt: new Date(Date.now() + WELCOME_LINK_DAYS * 86_400_000),
    })
    const config = useKnitConfig()
    const trustProxy = config.knit.security.trustProxy
    const origin = toOrigin(config.betterAuth.url) ?? getRequestURL(event, { xForwardedHost: trustProxy, xForwardedProto: trustProxy }).origin
    await welcomeEmail.queue(created.email, {
      name: created.name,
      url: `${origin}/accounts/password-reset/confirm?welcome=1&token=${encodeURIComponent(token)}`,
      siteName: config.betterAuth.appName || 'Knit',
    })
  }
  await adminLog(event, [{
    model: 'users',
    objectId: created.id,
    objectRepr: created.email,
    actionFlag: 'add',
    changeMessage: { fields: ['email', 'name', 'role', ...(body.password ? ['password'] : [])] },
  }])
  setResponseStatus(event, 201)
  return { id: created.id, email: created.email, invited: !body.password }
})
