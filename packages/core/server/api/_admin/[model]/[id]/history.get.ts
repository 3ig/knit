import { eq } from 'drizzle-orm'
import type { AdminLogResponse, AdminRow } from '../../../../../shared/admin'
import { readAdminLog } from '../../../../lib/admin/log'

/** Change history of one object. Works for deleted objects too. */
export default defineEventHandler(async (event): Promise<AdminLogResponse> => {
  const { model, info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  // A row that still exists but that the user may not see (row-level scope or `view` rule) is a 404;
  // deleted rows keep their history.
  const [row] = await useAdminDB().select(info.columns).from(model.table).where(eq(info.primaryColumn, id)).limit(1)
  if (row) await assertAdminRowAllowed(event, model.table, info.meta.primaryKey, row as AdminRow, 'view')
  return { entries: await readAdminLog(useAdminDB(), { model: info.meta.slug, objectId: id }, 200) }
})
