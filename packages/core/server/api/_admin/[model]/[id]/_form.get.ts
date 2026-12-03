import { and, asc, eq } from 'drizzle-orm'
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

  // Inline rows are rows of the child model: its view permission, row-level scope and `view` rule
  // apply as on its own list. An inline the user may not view is left out (the form hides it).
  const inlineRows: AdminFormContext['inlines'] = {}
  for (const inline of inlines) {
    if (!(await adminInlineAccess(event, inline)).view) continue
    const rows = (await db
      .select(inline.info.columns)
      .from(inline.table)
      .where(and(eq(inline.fkColumn, id), await adminScope(event, inline.table)))
      .orderBy(asc(inline.info.primaryColumn))) as AdminRow[]
    inlineRows[inline.meta.name] = await adminViewableRows(event, inline.table, rows, { rowKey: inline.info.meta.primaryKey, column: inline.info.meta.primaryKey })
  }

  // Selections list only targets the user may see; a relation to a model they may not view is left
  // out. Links to rows they can't see stay untouched when the form is saved.
  const authAccess = await getAuthAccess(event)
  const selections: AdminFormContext['manyToMany'] = {}
  for (const m2m of manyToMany) {
    if (!adminModelEnabled(m2m.target) || !effectiveAdminPermissions(authAccess, m2m.target).view) continue
    const rows = await db.select({ value: m2m.targetColumn }).from(m2m.through).where(eq(m2m.sourceColumn, id))
    const visible = new Set((await adminVisibleTargets(event, m2m.target, rows.map(r => r.value))).map(r => String(r.value)))
    selections[m2m.meta.name] = rows.map(r => r.value as string | number).filter(value => visible.has(String(value)))
  }

  return {
    siteUrl: model.config.viewOnSite?.(row) ?? null,
    objectActions: (model.config.objectActions ?? []).filter(a => !a.visible || a.visible(row)).map(a => a.name),
    inlines: inlineRows,
    manyToMany: selections,
    ...(access ? { access } : {}),
  }
})
