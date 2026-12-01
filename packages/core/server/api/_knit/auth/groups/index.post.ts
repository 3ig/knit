import { z } from 'zod'
import { authGroup } from '../../../../database/schema'

const bodySchema = z.object({ name: z.string().trim().min(1, 'Name is required.').max(150) })

/** Creates a group. */
export default defineEventHandler(async (event) => {
  await requireAdminPermission(event, 'auth.add_group')
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({ statusCode: 422, statusMessage: parsed.error.issues[0]?.message ?? 'Validation failed' })
  }
  const [row] = await useDB()
    .insert(authGroup)
    .values({ name: parsed.data.name })
    .onConflictDoNothing()
    .returning({ id: authGroup.id, name: authGroup.name })
  if (!row) throw createError({ statusCode: 409, statusMessage: `A group named "${parsed.data.name}" already exists.` })
  setResponseStatus(event, 201)
  return row
})
