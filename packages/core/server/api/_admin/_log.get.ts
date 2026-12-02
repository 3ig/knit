import { z } from 'zod'
import type { AdminLogResponse } from '../../../shared/admin'
import { getAdminModel, getAdminModels } from '../../lib/admin'
import { introspectModel } from '../../lib/admin/introspect'
import { readAdminLog } from '../../lib/admin/log'
import { getModelMeta, policyApplies, useModel as createModelService, type WhereInput } from '../../lib/models'

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
  model: z.string().max(100).optional(),
})

/**
 * Recent admin actions (the dashboard's list). Staff see entries only for the models they may view:
 * an entry names the object it changed, so it must not reach someone who can't see that model, nor,
 * under a row-level policy, that row (rows deleted since keep their entries).
 */
export default defineEventHandler(async (event): Promise<AdminLogResponse> => {
  const query = await getValidatedQuery(event, querySchema.parse)
  const { access } = await requireAdminAccess(event)
  const models = access.isSuperuser
    ? undefined
    : getAdminModels().filter(model => effectiveAdminPermissions(access, model).view).map(model => model.slug)
  const filter = {
    ...(query.model !== undefined ? { model: query.model } : {}),
    ...(models ? { models } : {}),
  }
  if (access.isSuperuser) return { entries: await readAdminLog(useAdminDB(), filter, query.limit) }
  // Read extra entries so that hiding rows the user may not see still fills the page.
  const entries = await readAdminLog(useAdminDB(), filter, query.limit * 4)
  const actor = await requestActor(event)
  const hidden = new Set<number>()
  for (const slug of new Set(entries.map(entry => entry.model))) {
    const model = getAdminModel(slug)
    if (!model || !policyApplies(getModelMeta(model.table).policy, actor)) continue
    const primaryKey = introspectModel(model).meta.primaryKey
    const ofModel = entries.filter(entry => entry.model === slug)
    const ids = [...new Set(ofModel.map(entry => String(entry.objectId)))]
    const where = { [primaryKey]: ids } as WhereInput<typeof model.table>
    const pk = (row: unknown): string => String((row as Record<string, unknown>)[primaryKey])
    // Rows in the trash still exist: their entries follow the policy too.
    const existing = new Set((await createModelService(model.table, { db: useDB(), deleted: 'include' }).find({ where })).map(pk))
    const objects = createModelService(model.table, { db: useDB(), actor, deleted: 'include' })
    const visible = new Set<string>()
    for (const row of await objects.find({ where })) if (await objects.can('view', row)) visible.add(pk(row))
    for (const entry of ofModel) if (existing.has(String(entry.objectId)) && !visible.has(String(entry.objectId))) hidden.add(entry.id)
  }
  return { entries: entries.filter(entry => !hidden.has(entry.id)).slice(0, query.limit) }
})
