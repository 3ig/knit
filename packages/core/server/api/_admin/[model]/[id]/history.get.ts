import { eq } from 'drizzle-orm'
import type { AdminLogResponse, AdminRow } from '../../../../../shared/admin'
import { deletedRowHistoryHidden, mergeModelHistory, readAdminLog } from '../../../../lib/admin/log'
import { getModelMeta, readHistory, type ModelDatabase } from '../../../../lib/models'

/**
 * Change history of one object: the admin's entries, with the field-level changes of models that
 * record their history (`defineModelMeta(table, { history })`) merged in. Works for objects in the
 * trash and, where no row-level policy limits what the user sees, for deleted objects.
 */
export default defineEventHandler(async (event): Promise<AdminLogResponse> => {
  const { model, info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  // A row that still exists (in the trash too) but that the user may not see (row-level scope or
  // `view` rule) is a 404. Read by primary key, the trash included.
  const [row] = await useAdminDB().select(info.columns).from(model.table).where(eq(info.primaryColumn, id)).limit(1)
  if (row) {
    await assertAdminRowAllowed(event, model.table, info.meta.primaryKey, row as AdminRow, 'view', { deleted: 'include' })
  }
  // A deleted row can no longer be checked against the policy, and its history describes it: users
  // the policy limits to some rows don't get it. Without such a policy (and for superusers) it stays.
  else if (deletedRowHistoryHidden(model.table, await requestActor(event))) {
    throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
  }
  const entries = await readAdminLog(useAdminDB(), { model: info.meta.slug, objectId: id }, 200)
  if (!getModelMeta(model.table).history) return { entries }
  const history = await readHistory(useDB() as unknown as ModelDatabase, model.table, id, 200)
  const objectRepr = adminRowRepr(info, row as AdminRow | undefined, id)
  // Only the fields the admin shows for this model: `exclude`d ones stay out of the history too.
  return { entries: await mergeModelHistory(useAdminDB(), entries, history, { model: info.meta.slug, modelLabel: info.meta.label, objectRepr, fields: Object.keys(info.columns) }) }
})
