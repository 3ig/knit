/**
 * Permission resolution for resources. Pure: everything comes from
 * the context, so it is unit-tested without a server.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { accessHasPerm, type AuthAccess } from '../../../shared/auth'
import type { ResourceAction } from '../../../shared/resources'
import { ModelError } from '../models'
import type { RateLimitOption } from '../rate-limit'
import type { ResourceContext, ResourceDefinition, ResourceRule } from './types'

const WRITE_ACTIONS = new Set<ResourceAction>(['create', 'update', 'delete'])
const ROW_ACTIONS = new Set<ResourceAction>(['retrieve', 'update', 'delete'])

/** @internal Reads are public unless configured; writes are denied unless configured. */
export function defaultRule(action: ResourceAction): ResourceRule | null {
  return WRITE_ACTIONS.has(action) ? null : 'public'
}

/**
 * @internal What a resource leaves to the defaults that is worth saying out loud: reads that are
 * public because no rule was written, and every column exposed because neither `fields` nor
 * `exclude` was. `pnpm manage check` reports them as warnings.
 */
export function resourceDefaultProblems(resource: Pick<ResourceDefinition, 'slug' | 'options'>): { message: string, hint: string }[] {
  const { permissions, fields, exclude } = resource.options
  const problems: { message: string, hint: string }[] = []
  const implicit = (['list', 'retrieve'] as const).filter(action => permissions?.[action] === undefined)
  if (implicit.length) {
    problems.push({
      message: `Resource "${resource.slug}" is readable by everyone because it sets no rule for ${implicit.join(' and ')}`,
      hint: `Say so in permissions: { ${implicit.map(a => `${a}: 'public'`).join(', ')} }, or write the rule you mean ('authenticated', a permission name).`,
    })
  }
  const anyoneReads = (['list', 'retrieve'] as const).some(action => (permissions?.[action] ?? 'public') === 'public')
  if (anyoneReads && fields === undefined && exclude === undefined) {
    problems.push({
      message: `Resource "${resource.slug}" shows every column to everyone, including columns added later`,
      hint: 'List what it should expose: fields: [\'id\', …] (or exclude: […]).',
    })
  }
  return problems
}

/** @internal The configured rule for `action`, or its default (`null` = always denied). */
export function ruleFor<T extends PgTable>(ctx: Pick<ResourceContext<T>, 'resource'>, action: ResourceAction): ResourceRule<T> | null {
  const configured = ctx.resource.options.permissions?.[action] as ResourceRule<T> | undefined
  return configured ?? (defaultRule(action) as ResourceRule<T> | null)
}

/** @internal True if the rule (or any rule nested in it) is a function, i.e. may depend on `ctx.row`. */
export function ruleIsDynamic<T extends PgTable>(rule: ResourceRule<T> | null): boolean {
  if (rule === null) return false
  if (typeof rule === 'function') return true
  if (Array.isArray(rule)) return (rule as readonly ResourceRule<T>[]).some(r => ruleIsDynamic(r))
  return false
}

/** Evaluates one rule. Arrays are "any of". Unknown strings without a dot deny. */
export async function checkRule<T extends PgTable>(rule: ResourceRule<T> | null, ctx: ResourceContext<T>): Promise<boolean> {
  if (rule === null) return false
  if (typeof rule === 'function') return Boolean(await rule(ctx))
  if (Array.isArray(rule)) {
    for (const entry of rule as readonly ResourceRule<T>[]) {
      if (await checkRule(entry, ctx)) return true
    }
    return false
  }
  return levelAllows(rule as string, ctx)
}

/**
 * @internal
 * Evaluates a string rule (`'public'`, `'authenticated'`, `'staff'`, `'superuser'` or a
 * permission) for a user. Unknown strings without a dot deny. Shared with `defineEndpoint()`.
 */
export function levelAllows(rule: string, who: { user: unknown, access: AuthAccess }): boolean {
  const signedIn = Boolean(who.user)
  switch (rule) {
    case 'public':
      return true
    case 'authenticated':
      return signedIn
    case 'staff':
      return signedIn && who.access.isStaff
    case 'superuser':
      return signedIn && who.access.isSuperuser
    default:
      return signedIn && rule.includes('.') && accessHasPerm(who.access, rule)
  }
}

/**
 * Allowed only if every rule allows.
 * @example
 * ```ts
 * permissions: {
 *   // the author may edit, but only while they still hold the permission
 *   update: allOf(isOwner('authorId'), 'blog.change_comment'),
 * }
 * ```
 */
export function allOf<T extends PgTable>(...rules: ResourceRule<T>[]): (ctx: ResourceContext<T>) => Promise<boolean> {
  return async (ctx) => {
    for (const rule of rules) {
      if (!(await checkRule(rule, ctx))) return false
    }
    return true
  }
}

/**
 * Allowed if any rule allows (the same as passing an array).
 * @example
 * ```ts
 * permissions: {
 *   delete: anyOf(isOwner('authorId'), 'staff'),
 * }
 * ```
 */
export function anyOf<T extends PgTable>(...rules: ResourceRule<T>[]): ResourceRule<T> {
  return rules
}

/**
 * Row-level rule: the signed-in user owns the row (`row[field] === user.id`).
 * Without a row (create, list, `_schema`) it is false.
 * @param field The column holding the owner's user id.
 * @example
 * ```ts
 * permissions: {
 *   update: isOwner('authorId'),
 *   delete: [isOwner('authorId'), 'blog.delete_comment'],
 * }
 * ```
 */
export function isOwner<T extends PgTable>(field: Extract<keyof T['$inferSelect'], string>): (ctx: ResourceContext<T>) => boolean {
  return (ctx) => {
    if (!ctx.user || !ctx.row) return false
    return (ctx.row as Record<string, unknown>)[field] === ctx.user.id
  }
}

/** 401 / 403 from a resource endpoint (an h3 error by duck typing, like the model errors). */
export class ResourcePermissionError extends ModelError {
  readonly statusCode: 401 | 403
  readonly statusMessage: string

  constructor(signedIn: boolean, action: ResourceAction, label: string) {
    super(signedIn ? `You do not have permission to ${action} ${label}.` : 'Authentication required')
    this.name = 'ResourcePermissionError'
    this.statusCode = signedIn ? 403 : 401
    this.statusMessage = this.message
  }
}

/** 400 / 404 / 405 from a resource endpoint. */
export class ResourceRequestError extends ModelError {
  readonly statusMessage: string

  constructor(readonly statusCode: 400 | 404 | 405, message: string) {
    super(message)
    this.name = 'ResourceRequestError'
    this.statusMessage = message
  }
}

/** Throws 401 (signed out) / 403 unless `ctx.action` is allowed for this context (and `ctx.row`). */
export async function authorize(ctx: ResourceContext, label: string): Promise<void> {
  if (!(await checkRule(ruleFor(ctx, ctx.action), ctx))) {
    throw new ResourcePermissionError(Boolean(ctx.user), ctx.action, label)
  }
}

/**
 * @internal
 * The current user's permissions for every action, evaluated without a row (for `_schema`).
 * A signed-in user gets `true` for retrieve/update/delete when a row-level rule might allow it.
 */
export async function describePermissions(
  ctx: ResourceContext,
): Promise<Record<ResourceAction, boolean>> {
  const actions: ResourceAction[] = ['list', 'retrieve', 'create', 'update', 'delete']
  const entries = await Promise.all(actions.map(async (action) => {
    try {
      const rule = ruleFor(ctx, action)
      const allowed = await checkRule(rule, { ...ctx, action })
      const maybe = !allowed && Boolean(ctx.user) && ROW_ACTIONS.has(action) && ruleIsDynamic(rule)
      return [action, allowed || maybe] as const
    }
    catch {
      return [action, false] as const
    }
  }))
  return Object.fromEntries(entries) as Record<ResourceAction, boolean>
}

/**
 * @internal
 * A resource's `rateLimit` option for reads or writes: its one rule, or the one for that kind.
 */
export function resourceRateLimit(option: RateLimitOption | { read?: RateLimitOption, write?: RateLimitOption } | undefined, kind: 'read' | 'write'): RateLimitOption | undefined {
  if (option === undefined || option === false) return option
  if ('max' in option) return option
  return (option as { read?: RateLimitOption, write?: RateLimitOption })[kind]
}
