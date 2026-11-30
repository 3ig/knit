import { asc, sql } from 'drizzle-orm'
import type { GroupSummary } from '../../../../../shared/auth'
import { authGroup } from '../../../../database/schema'

// Correlated subqueries use literal names: Drizzle renders columns unqualified inside `sql`.

/** Groups with member and permission counts. */
export default defineEventHandler(async (event): Promise<GroupSummary[]> => {
  await requireAdminPermission(event, 'auth.view_group')
  return useDB()
    .select({
      id: authGroup.id,
      name: authGroup.name,
      members: sql<number>`(select count(*)::int from "auth_user_groups" ug where ug."group_id" = "auth_group"."id")`,
      permissions: sql<number>`(select count(*)::int from "auth_group_permissions" gp where gp."group_id" = "auth_group"."id")`,
    })
    .from(authGroup)
    .orderBy(asc(authGroup.name))
})
