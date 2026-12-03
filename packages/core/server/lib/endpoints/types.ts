/** Types for `defineEndpoint()`: validated, permission-checked custom API routes. */
import type { z } from 'zod'
import type { AuthAccess } from '../../../shared/auth'
import type { KnitPermissionInput, KnitPermissionRule } from '../../../shared/knit-types'
import type { ResourceLevel } from '../../../shared/resources'
import type { AuthSession } from '../auth'
import type { ActorOrganization, ModelActor, ModelDatabase } from '../models'
import type { RateLimitOption } from '../rate-limit'
import type { ResourceEvent, ResourceUser } from '../resources/types'

type MaybePromise<T> = T | Promise<T>

/** A zod object schema, as `query` and `params` take. */
export type EndpointObjectSchema = z.ZodObject<z.ZodRawShape>

/** What a permission rule gets: the request and who makes it (before the input is read). */
export interface EndpointAuthContext {
  /** The request event. Inside Nitro this is the full h3 `H3Event`. */
  event: ResourceEvent
  /** The current session, or `null` when signed out (or banned). */
  session: AuthSession | null
  /** `null` when signed out (or banned). */
  user: ResourceUser | null
  /** The user's roles and permissions (empty when signed out). */
  access: AuthAccess
  /** True if the user holds the permission; superusers hold every permission. */
  can: (perm: KnitPermissionInput) => boolean
  /** The session's active organization and the user's role there, or `null` (see docs/organizations.md). */
  organization: ActorOrganization | null
  /** The user as the model service sees it: `useModel(table).as(ctx.actor)` applies row-level policies. */
  actor: ModelActor
  /** The request's database (`useDB()`). */
  db: ModelDatabase
}

/** What the handler gets: the auth context plus the validated input. */
export interface EndpointContext<Body, Query, Params> extends EndpointAuthContext {
  /** The JSON body, parsed by the `body` schema (`undefined` without one: the body is not read). */
  body: Body
  /** The query string, parsed by the `query` schema (the raw values without one). */
  query: Query
  /** Route parameters (`[id]` in the file name), parsed by the `params` schema (raw strings without one). */
  params: Params
}

/**
 * Who may call the endpoint:
 * - `'public'`: anyone; `'authenticated'`: any signed-in user; `'staff'` / `'superuser'`: by role
 * - `'<app>.<codename>'`: a permission (`blog.add_comment`)
 * - a function `(ctx) => boolean`, which sees the session but not the input
 * - an array: allowed if **any** entry allows
 */
export type EndpointRule
  = | ResourceLevel
    | KnitPermissionRule
    | ((ctx: EndpointAuthContext) => MaybePromise<boolean>)
    | readonly EndpointRule[]

/** The output type of an optional schema, or `Fallback` without one. */
export type SchemaOutput<S, Fallback> = S extends z.ZodType ? z.output<S> : Fallback

/** Options for `defineEndpoint()`. */
export interface EndpointOptions<
  Body extends z.ZodType | undefined,
  Query extends EndpointObjectSchema | undefined,
  Params extends EndpointObjectSchema | undefined,
  Response extends z.ZodType | undefined,
  Result,
> {
  /** Who may call it. Required: there is no default, so every endpoint states its rule. */
  permission: EndpointRule
  /** One line for the OpenAPI document. */
  summary?: string
  /** Longer description for the OpenAPI document (Markdown). */
  description?: string
  /** OpenAPI tags. Default: the first path segment after `/api` (`blog` → `Blog`). */
  tags?: readonly string[]
  /** OpenAPI `operationId`. Default: from the method and path (`postBlogWordCount`). */
  operationId?: string
  /** Marks the operation as deprecated in the OpenAPI document. */
  deprecated?: boolean
  /**
   * Status of a successful response.
   * @default 200
   */
  status?: number
  /**
   * How often one caller (a token, a signed-in user, else an address) may call this endpoint.
   * `false` is no limit. Over the limit is a 429 with `Retry-After`.
   * @default the `knit.rateLimit.reads` (GET) / `knit.rateLimit.writes` settings, shared with every other route
   * @experimental
   * @example
   * rateLimit: { max: 5, window: 3600 }
   */
  rateLimit?: RateLimitOption
  /** Schema for the JSON body. Failures are a 422 with `data.issues`, like model validation. */
  body?: Body
  /** Schema for the query string. Values arrive as strings: use `z.coerce.number()` and friends. Failures are a 400. */
  query?: Query
  /** Schema for the route parameters. Values arrive as strings. Failures are a 400. */
  params?: Params
  /**
   * Schema for the response. The handler's result is parsed with it (unknown keys of objects are
   * dropped, so nothing leaks by accident) and it types the response for the OpenAPI document.
   */
  response?: Response
  /** Does the work. Return the response body (JSON), or throw an h3 error / `ValidationError`. */
  handler: (
    ctx: EndpointContext<SchemaOutput<Body, undefined>, SchemaOutput<Query, Record<string, unknown>>, SchemaOutput<Params, Record<string, string>>>,
  ) => MaybePromise<Response extends z.ZodType ? z.input<Response> : Result>
}

/** A registered endpoint, as the OpenAPI builder and the request runner see it. */
export interface EndpointDefinition {
  /** Marks the object as an endpoint definition. */
  kind: 'knit-endpoint'
  /** The options given to `defineEndpoint()`. */
  options: EndpointOptions<z.ZodType | undefined, EndpointObjectSchema | undefined, EndpointObjectSchema | undefined, z.ZodType | undefined, unknown>
}

/** What `defineEndpoint()` returns: a Nitro event handler carrying its definition. */
export type EndpointHandler<Output> = ((event: ResourceEvent) => Promise<Output>) & {
  /** Marks the function as an event handler for the server. */
  readonly __is_handler__: true
  /** The endpoint's options, read by the OpenAPI document. */
  readonly knitEndpoint: EndpointDefinition
}

/** An endpoint with the route it is served at, as discovered from its file name. */
export interface EndpointRoute {
  /** HTTP method from the file name (`.post.ts`), or `ANY` without one. */
  method: string
  /** Route path, with `:param` placeholders (`/api/blog/posts/:slug`). */
  path: string
  /** The file, relative to the project (for messages). */
  file?: string
  /** The endpoint's options. */
  definition: EndpointDefinition
}
