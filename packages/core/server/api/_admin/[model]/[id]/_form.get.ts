import { and, asc, eq } from 'drizzle-orm'
import { notDeletedWhere } from '../../../../lib/models'
import type { AdminFormContext, AdminRow } from '../../../../../shared/admin'

/** Change-form extras: "View on site" URL, available object actions, inline rows and M2M selections. */
export default defineEventHandler(async (event): Promise<AdminFormContext> => {
  const { model, info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  const db = useAdminDB()

  const [row] = (await db.select().from(model.table).where(and(eq(info.primaryColumn, id), await adminScope(event, model.table))).limit(1)) as AdminRow[]
  if (!row) throw createError({ statusCode: 404, statusMessage: `${info.meta.label} not found` })
  const access = (await adminRowAccess(event, model.table, info.meta.primaryKey, [row]))?.[String(id)]

  const { inlines, manyToMany } = info.related()

  const inlineRows: AdminFormContext['inlines'] = {}
  for (const inline of inlines) {
    inlineRows[inline.meta.name] = (await db
      .select(inline.info.columns)
      .from(inline.table)
      .where(and(eq(inline.fkColumn, id), notDeletedWhere(inline.table)))
      .orderBy(asc(inline.info.primaryColumn))) as AdminRow[]
  }

  const selections: AdminFormContext['manyToMany'] = {}
  for (const m2m of manyToMany) {
    const rows = await db.select({ value: m2m.targetColumn }).from(m2m.through).where(eq(m2m.sourceColumn, id))
    selections[m2m.meta.name] = rows.map(r => r.value as string | number)
  }

  return {
    siteUrl: model.config.viewOnSite?.(row) ?? null,
    objectActions: (model.config.objectActions ?? []).filter(a => !a.visible || a.visible(row)).map(a => a.name),
    inlines: inlineRows,
    manyToMany: selections,
    ...(access ? { access } : {}),
  }
})
