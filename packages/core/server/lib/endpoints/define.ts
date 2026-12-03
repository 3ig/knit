import type { z } from 'zod'
import { accessHasPerm, NO_ACCESS } from '../../../shared/auth'
import { knitError } from '../../../shared/errors'
import type { AuthSession } from '../auth'
import { ModelError, ValidationError, zodIssues, type ActorOrganization, type FieldIssue, type ModelActor, type ModelDatabase } from '../models'
import { levelAllows } from '../resources/permissions'
import type { ResourceEvent } from '../resources/types'
import type {
  EndpointAuthContext,
  EndpointDefinition,
  EndpointHandler,
  EndpointObjectSchema,
  EndpointOptions,
  EndpointRule,
} from './types'

type MaybePromise<T> = T | Promise<T>

/** 401 / 403 from an endpoint (an h3 error by duck typing, like the model errors). */
export class EndpointPermissionError extends ModelError {
  readonly statusCode: 401 | 403
  readonly statusMessage: string

  constructor(signedIn: boolean) {
    super(signedIn ? 'You do not have permission to do this.' : 'Authentication required')
    this.name = 'EndpointPermissionError'
    this.statusCode = signedIn ? 403 : 401
    this.statusMessage = this.message
  }
}

/** 400 from an endpoint whose query string or route parameters fail their schema; `data.issues` says why. */
export class EndpointRequestError extends ModelError {
  readonly statusCode = 400
  readonly statusMessage: string
  declare data: { issues: FieldIssue[] }

  constructor(part: 'query' | 'params', issues: FieldIssue[]) {
    super(`Invalid ${part === 'query' ? 'query string' : 'route parameters'}: ${issues.map(i => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ')}`)
    this.name = 'EndpointRequestError'
    this.statusMessage = this.message
    this.data = { issues }
  }
}

/** @internal Serves an endpoint inside the server: reads the request, calls `runEndpoint()`, sets the status. */
export type EndpointRunner = (definition: EndpointDefinition, event: ResourceEvent) => Promise<unknown>

let runner: EndpointRunner | undefined

/** @internal Installs the request runner. The server does this at startup (`server/plugins/knit-endpoints.ts`). */
export function setEndpointRunner(next: EndpointRunner | undefined): void {
  runner = next
}

/**
 * A validated, permission-checked API route, with its schemas in the OpenAPI document.
 * Export it as the default of a file under a layer's `server/api/` (or `server/routes/`); the file
 * name sets the method and path as usual (`server/api/blog/word-count.post.ts` →
 * `POST /api/blog/word-count`), and the route is added to `<prefix>/openapi.json` with its
 * permission, input and response schemas.
 *
 * In order, a request: checks `permission` (401 signed out, 403 otherwise), parses `params` and
 * `query` (400 with `data.issues`), reads and parses the JSON `body` (422 with `data.issues`, the
 * same shape as model validation), runs `handler`, then parses its result with `response`.
 *
 * Throws `KNIT_E1504` when `permission` is missing. A result that `response` rejects is a 500 (`KNIT_E1506`).
 *
 * @param options Permission, schemas, OpenAPI text and the handler; see `EndpointOptions`.
 * @signature function defineEndpoint(options: EndpointOptions): EndpointHandler
 * @example
 * ```ts
 * // layers/blog/server/api/blog/posts/[id]/publish.post.ts
 * import { z } from 'zod'
 *
 * export default defineEndpoint({
 *   summary: 'Publish a post',
 *   permission: 'blog.change_post',
 *   params: z.object({ id: z.coerce.number().int().positive() }),
 *   body: z.object({ at: z.coerce.date().optional() }),
 *   response: z.object({ id: z.number(), publishedAt: z.date() }),
 *   handler: async ({ params, body, actor }) => {
 *     const post = await useModel(tables.post).as(actor).update(params.id, { published: true, publishedAt: body.at ?? new Date() })
 *     return { id: post.id, publishedAt: post.publishedAt! }
 *   },
 * })
 * ```
 */
export function defineEndpoint<
  Body extends z.ZodType | undefined = undefined,
  Query extends EndpointObjectSchema | undefined = undefined,
  Params extends EndpointObjectSchema | undefined = undefined,
  Response extends z.ZodType | undefined = undefined,
  Result = unknown,
>(
  options: EndpointOptions<Body, Query, Params, Response, Result>,
): EndpointHandler<Response extends z.ZodType ? z.output<Response> : Awaited<Result>> {
  if (!options || (options as { permission?: unknown }).permission === undefined) {
    throw knitError('KNIT_E1504', '[knit:endpoints] defineEndpoint() needs a `permission` (\'public\', \'authenticated\', \'staff\', \'superuser\', a permission such as \'blog.change_post\', or a function).')
  }
  const definition: EndpointDefinition = { kind: 'knit-endpoint', options: options as unknown as EndpointDefinition['options'] }
  const handler = async (event: ResourceEvent): Promise<unknown> => {
    if (!runner) {
      throw knitError('KNIT_E1505', '[knit:endpoints] An endpoint ran outside the server. Call it over HTTP (createTestClient in tests), or test its logic with runEndpoint().')
    }
    return runner(definition, event)
  }
  return Object.assign(handler, { __is_handler__: true as const, knitEndpoint: definition }) as unknown as EndpointHandler<Response extends z.ZodType ? z.output<Response> : Awaited<Result>>
}

/** @internal The endpoint definition carried by a module export, or `undefined` for anything else. */
export function endpointOf(value: unknown): EndpointDefinition | undefined {
  if (typeof value !== 'function') return undefined
  const definition = (value as { knitEndpoint?: unknown }).knitEndpoint
  return definition && typeof definition === 'object' && (definition as { kind?: unknown }).kind === 'knit-endpoint'
    ? definition as EndpointDefinition
    : undefined
}

/** @internal Evaluates an endpoint rule. Arrays are "any of". Unknown strings without a dot deny. */
export async function checkEndpointRule(rule: EndpointRule, ctx: EndpointAuthContext): Promise<boolean> {
  if (typeof rule === 'function') return Boolean(await rule(ctx))
  if (Array.isArray(rule)) {
    for (const entry of rule as readonly EndpointRule[]) {
      if (await checkEndpointRule(entry, ctx)) return true
    }
    return false
  }
  return levelAllows(rule as string, ctx)
}

/** A request as `runEndpoint()` needs it, already read from the event. */
export interface EndpointRequest {
  /** The request event (in tests, `{ path, headers }` is enough). */
  event: ResourceEvent
  /** The session (banned users are treated as signed out). */
  session: AuthSession | null
  /** The session's active organization and the user's role there. Default: none. */
  organization?: ActorOrganization | null
  /** The database the handler gets as `ctx.db`. */
  db: ModelDatabase
  /** Route parameters, decoded. */
  params?: Record<string, string>
  /** The parsed query string. */
  query?: Record<string, unknown>
  /** Reads the body; called only when the endpoint has a `body` schema. */
  body?: () => MaybePromise<unknown>
}

/**
 * Runs an endpoint for a request that is already read: permission, input validation, handler,
 * response parsing. The server calls it for every request; tests can call it directly.
 * @example
 * ```ts
 * import { runEndpoint } from '@knit-framework/core/endpoints'
 * import wordCount from '../server/api/blog/word-count.post'
 *
 * await expect(runEndpoint(wordCount, { event, session: null, db, body: () => ({ postId: 1 }) }))
 *   .rejects.toMatchObject({ statusCode: 401 })
 * ```
 */
export async function runEndpoint(endpoint: EndpointDefinition | EndpointHandler<unknown>, request: EndpointRequest): Promise<unknown> {
  const definition = typeof endpoint === 'function' ? endpoint.knitEndpoint : endpoint
  const { options } = definition
  const active = request.session && !request.session.user.banned ? request.session : null
  const access = active?.access ?? NO_ACCESS
  const organization = active ? request.organization ?? null : null
  const auth: EndpointAuthContext = {
    event: request.event,
    session: active,
    user: active?.user ?? null,
    access,
    can: perm => Boolean(active) && accessHasPerm(access, perm),
    organization,
    actor: { user: (active?.user ?? null) as ModelActor['user'], access, organization },
    db: request.db,
  }
  if (!(await checkEndpointRule(options.permission, auth))) throw new EndpointPermissionError(Boolean(active))

  const params = parsePart(options.params, request.params ?? {}, 'params')
  const query = parsePart(options.query, request.query ?? {}, 'query')
  let body: unknown
  if (options.body) {
    const raw = request.body ? await request.body() : undefined
    const parsed = options.body.safeParse(raw)
    if (!parsed.success) throw new ValidationError(zodIssues(parsed.error))
    body = parsed.data
  }

  const result = await options.handler({ ...auth, params, query, body } as Parameters<typeof options.handler>[0])
  if (!options.response) return result
  const parsed = options.response.safeParse(result)
  if (!parsed.success) {
    // A server bug, not the caller's: logged, and answered with a 500.
    throw knitError('KNIT_E1506', `[knit:endpoints] The handler's result does not match its \`response\` schema: ${zodIssues(parsed.error).map(i => `${i.path || '(root)'}: ${i.message}`).join('; ')}`)
  }
  return parsed.data
}

function parsePart(schema: EndpointObjectSchema | undefined, raw: Record<string, unknown>, part: 'query' | 'params'): unknown {
  if (!schema) return raw
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new EndpointRequestError(part, zodIssues(parsed.error))
  return parsed.data
}
