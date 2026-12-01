/**
 * Row-level permissions, declared once per model (`defineModelMeta(table, { policy })`) and
 * respected by the admin, resources and realtime broadcasts: "editors can change their own posts".
 *
 * A policy only narrows what model permissions already allow (`blog.change_post` still decides
 * whether someone may change posts at all); superusers bypass it. It is enforced by
 * `useModel(table).as(actor)`; plain `useModel(table)` stays unrestricted, for tasks, commands and seeds.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { accessHasPerm, type AuthAccess, type KnitPermissionInput } from '../../../shared/auth'
import type { MaybePromise, NewRow, Row, WhereInput } from './types'

/** Who is acting: the signed-in user (or `null`) and what they may do. */
export interface ModelActor {
  /** The signed-in user, or `null` for an anonymous request. */
  user: { id: string, [key: string]: unknown } | null
  /** Their effective access (superuser, staff, permissions). */
  access: AuthAccess
}

/** What a policy rule receives. */
export interface PolicyContext<T extends PgTable> {
  /** The signed-in user, or `null`. */
  user: ModelActor['user']
  /** Their effective access. */
  access: AuthAccess
  /** True when the actor holds `permission` (superusers hold all). */
  can: (permission: KnitPermissionInput) => boolean
  /** The row the rule is about (view, change, delete). */
  row?: Row<T>
  /** The values about to be inserted (create). */
  values?: Partial<NewRow<T>>
}

/**
 * A row rule: `'authenticated'`, a permission (`'blog.change_any_post'`), a function of the
 * context, or a list (any one of them allows).
 */
export type PolicyRule<T extends PgTable> =
  | 'authenticated'
  | KnitPermissionInput
  | ((ctx: PolicyContext<T>) => MaybePromise<boolean>)
  | readonly PolicyRule<T>[]

/** Row-level permissions for one model. */
export interface ModelPolicy<T extends PgTable> {
  /**
   * The rows the actor may see at all, as a filter (`{ authorId: ctx.user?.id }`); `undefined`
   * means every row. Applied to every read; a row outside it is "not found" (404).
   */
  scope?: (ctx: PolicyContext<T>) => MaybePromise<WhereInput<T> | undefined>
  /** May the actor see this row (beyond `scope`)? Failing it is "not found" (404). */
  view?: PolicyRule<T>
  /** May the actor change this row? Checked against the stored row; failing it is a 403. */
  change?: PolicyRule<T>
  /** May the actor delete this row? Failing it is a 403. */
  delete?: PolicyRule<T>
  /** May the actor create a row with these values (`ctx.values`)? Failing it is a 403. */
  create?: PolicyRule<T>
  /**
   * On create by a signed-in actor (superusers included), set this field to their user id when it
   * is empty: the author of a post, the owner of a document.
   */
  assignOwner?: keyof Row<T> & string
}

/** The policy context for `actor`, about `row` or `values`. */
export function policyContext<T extends PgTable>(actor: ModelActor, extra: { row?: Row<T>, values?: Partial<NewRow<T>> } = {}): PolicyContext<T> {
  return {
    user: actor.user,
    access: actor.access,
    can: permission => accessHasPerm(actor.access, permission),
    ...extra,
  }
}

/** Evaluates a rule; no rule allows. */
export async function checkPolicyRule<T extends PgTable>(rule: PolicyRule<T> | undefined, ctx: PolicyContext<T>): Promise<boolean> {
  if (rule === undefined) return true
  if (Array.isArray(rule)) {
    for (const item of rule as readonly PolicyRule<T>[]) {
      if (await checkPolicyRule(item, ctx)) return true
    }
    return false
  }
  if (typeof rule === 'function') return Boolean(await rule(ctx))
  if (rule === 'authenticated') return ctx.user !== null
  return ctx.can(rule as KnitPermissionInput)
}

/** True when the policy applies to `actor` (anyone but a superuser). */
export function policyApplies(policy: ModelPolicy<PgTable> | undefined, actor: ModelActor | undefined): policy is ModelPolicy<PgTable> {
  return Boolean(policy && actor && !actor.access.isSuperuser)
}

/**
 * Row rule: the row's `field` holds the actor's user id.
 * @example
 * ```ts
 * defineModelMeta(posts, { policy: { change: isRowOwner('authorId') } })
 * ```
 */
export function isRowOwner<T extends PgTable>(field: keyof Row<T> & string): (ctx: PolicyContext<T>) => boolean {
  return ctx => Boolean(ctx.user && ((ctx.row ?? ctx.values) as Record<string, unknown> | undefined)?.[field] === ctx.user.id)
}

/** Row rule: every rule allows. */
export function allRules<T extends PgTable>(...rules: PolicyRule<T>[]): (ctx: PolicyContext<T>) => Promise<boolean> {
  return async (ctx) => {
    for (const rule of rules) {
      if (!(await checkPolicyRule(rule, ctx))) return false
    }
    return true
  }
}
