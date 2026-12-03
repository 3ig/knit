/**
 * OpenAPI 3.1 document for every registered resource. Body schemas come from drizzle-zod (the
 * same schemas `useModel` validates with) through zod 4's `toJSONSchema`, restricted to each
 * resource's visible / writable fields.
 */
import { createSchemaFactory } from 'drizzle-zod'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { z } from 'zod'
import { toJsonSchema, type JsonSchema } from './json-schema'
import type { AdminFieldMeta } from '../../../shared/admin'
import { RESOURCE_ACTIONS, resourceUrl, type ResourceAction } from '../../../shared/resources'
import { modelSchemas } from '../models'
import { resourceInfo, type ResourceInfo } from './introspect'
import { ruleFor } from './permissions'
import { findResourceForTable } from './registry'
import { relationTargetKey } from '../admin/introspect'
import type { ResourceDefinition, ResourceRule } from './types'
import { endpointPaths } from '../endpoints/openapi'
import type { EndpointRoute } from '../endpoints/types'

export type { JsonSchema } from './json-schema'

/** The OpenAPI 3.1 document served at `<prefix>/openapi.json`. */
export interface OpenApiDocument {
  /** OpenAPI version. */
  openapi: '3.1.0'
  /** API title, version and description. */
  info: { title: string, version: string, description?: string }
  /** Base URL of the API, when `serverUrl` was given. */
  servers?: { url: string }[]
  /** One tag per resource, then the endpoints' tags. */
  tags: { name: string, description?: string }[]
  /** Operations by path and HTTP method. */
  paths: Record<string, Record<string, unknown>>
  /** Shared schemas (`<Label>`, `<Label>Create`, `<Label>Update`, `<Label>Page`), security schemes and error responses. */
  components: {
    schemas: Record<string, JsonSchema>
    securitySchemes: Record<string, JsonSchema>
    responses: Record<string, JsonSchema>
  }
}

/** Options for `buildOpenApiDocument()`. */
export interface OpenApiOptions {
  /** URL prefix of the resource endpoints, e.g. `/api/r`. */
  prefix: string
  /**
   * `info.title` of the document.
   * @default 'Knit resources'
   */
  title?: string
  /**
   * `info.version` of the document.
   * @default '1.0.0'
   */
  version?: string
  /** `info.description` of the document. */
  description?: string
  /** Absolute base URL for `servers` (omitted when empty: paths are then relative to the host). */
  serverUrl?: string
  /** Custom routes declared with `defineEndpoint()`, documented next to the resources. */
  endpoints?: readonly EndpointRoute[]
  /** API tokens are on (`knit.auth.apiTokens.enabled`): documents the bearer scheme on every operation that takes a session. */
  apiTokens?: boolean
  /** Rate limiting is on (`knit.rateLimit.enabled`): documents the 429 on every operation. Default: true. */
  rateLimit?: boolean
}

const { createSelectSchema } = createSchemaFactory({ coerce: { date: true } })

type AnyObjectSchema = z.ZodObject<Record<string, z.ZodType>>

const toJson = toJsonSchema

function pick(schema: AnyObjectSchema, keys: readonly string[]): AnyObjectSchema {
  const mask = Object.fromEntries(keys.filter(k => k in schema.shape).map(k => [k, true] as const)) as Record<string, true> & Record<number, never>
  return schema.pick(mask)
}

/** File fields hold a `StoredFile` object (or null). */
function withFileRefs(schema: JsonSchema, fields: readonly AdminFieldMeta[]): JsonSchema {
  const properties = schema['properties'] as Record<string, JsonSchema> | undefined
  if (!properties) return schema
  for (const field of fields) {
    if (field.widget !== 'file' || !(field.key in properties)) continue
    const ref = { $ref: '#/components/schemas/StoredFile' }
    properties[field.key] = field.nullable ? { anyOf: [ref, { type: 'null' }] } : ref
  }
  return schema
}

/** @internal Human description of a permission rule for docs (`x-knit-permission`). */
export function describeRule(rule: ResourceRule | null): string {
  if (rule === null) return 'denied'
  if (typeof rule === 'function') return 'custom (may depend on the row)'
  if (Array.isArray(rule)) return (rule as readonly ResourceRule[]).map(describeRule).join(' OR ')
  return rule as string
}

function pascal(value: string): string {
  return value.replace(/(^|[^a-z0-9]+)([a-z0-9])/gi, (_m, _sep: string, c: string) => c.toUpperCase())
}

function camel(value: string): string {
  const p = pascal(value)
  return p.charAt(0).toLowerCase() + p.slice(1)
}

function paramSchema(field: AdminFieldMeta): JsonSchema {
  if (field.widget === 'boolean') return { type: 'boolean' }
  if (field.widget === 'number' || ((field.widget === 'relation' || field.widget === 'rawId') && field.relation?.numeric)) return { type: 'integer' }
  if (field.enumValues?.length) return { type: 'string', enum: field.enumValues }
  return { type: 'string' }
}

const ref = (name: string): JsonSchema => ({ $ref: `#/components/schemas/${name}` })
const jsonContent = (schema: JsonSchema): JsonSchema => ({ 'application/json': { schema } })
const errorRefs = (...codes: ('400' | '401' | '403' | '404' | '422')[]): Record<string, JsonSchema> =>
  Object.fromEntries(codes.map(code => [code, { $ref: `#/components/responses/${code === '422' ? 'ValidationFailed' : `Error${code}`}` }]))

function security(rule: ResourceRule | null): JsonSchema[] {
  return describeRule(rule) === 'public' ? [{}, { cookieAuth: [] }] : [{ cookieAuth: [] }]
}

function schemaNames(resources: readonly ResourceDefinition[]): Map<ResourceDefinition, string> {
  const names = new Map<ResourceDefinition, string>()
  const used = new Set<string>()
  for (const resource of resources) {
    let name = pascal(resourceInfo(resource).label) || pascal(resource.slug)
    if (used.has(name)) name = pascal(resource.slug)
    used.add(name)
    names.set(resource, name)
  }
  return names
}

function operation(
  resource: ResourceDefinition,
  info: ResourceInfo,
  action: ResourceAction,
  spec: JsonSchema,
): JsonSchema {
  const rule = ruleFor({ resource }, action)
  const permission = describeRule(rule)
  return {
    'tags': [info.labelPlural],
    'x-knit-permission': permission,
    'security': security(rule),
    ...spec,
    'description': [spec['description'], `Permission: \`${permission}\`.`].filter(Boolean).join('\n\n'),
  }
}

/** Builds the OpenAPI 3.1 document (served at `<prefix>/openapi.json`). */
export function buildOpenApiDocument(resources: readonly ResourceDefinition[], options: OpenApiOptions): OpenApiDocument {
  const schemas: Record<string, JsonSchema> = {
    StoredFile: {
      type: 'object',
      description: 'An uploaded file (POST /api/_knit/files, signed in), stored by a file field.',
      properties: { key: { type: 'string' }, name: { type: 'string' }, size: { type: 'integer' }, type: { type: 'string' } },
      required: ['key', 'name', 'size', 'type'],
    },
    ValidationIssue: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Field key, or "" for errors not tied to a field.' }, message: { type: 'string' } },
      required: ['path', 'message'],
    },
    Error: {
      type: 'object',
      properties: { statusCode: { type: 'integer' }, statusMessage: { type: 'string' }, message: { type: 'string' } },
      required: ['statusCode', 'statusMessage'],
    },
    ValidationError: {
      allOf: [
        ref('Error'),
        { type: 'object', properties: { data: { type: 'object', properties: { issues: { type: 'array', items: ref('ValidationIssue') } }, required: ['issues'] } }, required: ['data'] },
      ],
    },
    Choice: {
      type: 'object',
      properties: { value: { type: ['string', 'integer'] }, label: { type: 'string' } },
      required: ['value', 'label'],
    },
    ResourceSchema: {
      type: 'object',
      description: 'Form metadata: fields with admin widgets, the current user\'s permissions, search/filter/sort options.',
      properties: {
        slug: { type: 'string' },
        label: { type: 'string' },
        labelPlural: { type: 'string' },
        primaryKey: { type: 'string' },
        fields: { type: 'array', items: { type: 'object' } },
        permissions: { type: 'object', properties: Object.fromEntries(RESOURCE_ACTIONS.map(a => [a, { type: 'boolean' }])) },
      },
      required: ['slug', 'fields', 'permissions'],
    },
  }
  const paths: OpenApiDocument['paths'] = {}
  const tags: OpenApiDocument['tags'] = []
  const names = schemaNames(resources)

  for (const resource of resources) {
    const info = resourceInfo(resource)
    const name = names.get(resource)!
    const table: PgTable = resource.table
    const select = createSelectSchema(table) as unknown as AnyObjectSchema
    const { insert, update } = modelSchemas(table, info.writableKeys)

    const output = withFileRefs(toJson(pick(select, info.visibleKeys), 'output'), info.fields)
    if (resource.options.serialize) {
      output['additionalProperties'] = true
      output['description'] = 'Shaped by the resource\'s serialize(); the listed fields are the defaults.'
      delete output['required']
    }
    schemas[name] = output
    schemas[`${name}Create`] = withFileRefs(toJson(insert, 'input'), info.fields)
    schemas[`${name}Update`] = withFileRefs(toJson(update, 'input'), info.fields)
    schemas[`${name}Page`] = {
      type: 'object',
      properties: {
        items: { type: 'array', items: ref(name) },
        total: { type: 'integer' },
        page: { type: 'integer' },
        perPage: { type: 'integer' },
        pages: { type: 'integer' },
      },
      required: ['items', 'total', 'page', 'perPage', 'pages'],
    }
    schemas[`${name}CursorPage`] = {
      type: 'object',
      properties: {
        items: { type: 'array', items: ref(name) },
        next: { type: ['string', 'null'], description: 'The cursor of the next page, or null on the last one.' },
        perPage: { type: 'integer' },
      },
      required: ['items', 'next', 'perPage'],
    }
    tags.push({ name: info.labelPlural })

    const base = resourceUrl(options.prefix, resource.slug)
    const fieldByKey = new Map(info.fields.map(f => [f.key, f]))
    const idParam = {
      name: 'id',
      in: 'path',
      required: true,
      schema: info.primaryColumn.dataType === 'number' ? { type: 'integer' } : { type: 'string' },
    }
    const op = camel(resource.slug)

    const listParams: JsonSchema[] = [
      ...(info.pagination === 'cursor' ? [] : [{ name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } }]),
      { name: 'cursor', in: 'query', description: `Page by cursor instead of by number: send it empty for the first page, then the \`next\` of each page for the one after. Nothing is counted, so the response has no total.${info.pagination === 'cursor' ? ' This list is paged by cursor only.' : ''}`, schema: { type: 'string' } },
      { name: 'perPage', in: 'query', schema: { type: 'integer', minimum: 1, maximum: info.maxPerPage, default: info.perPage } },
      { name: 'sort', in: 'query', description: `Comma-separated; prefix with "-" for descending. Allowed: ${info.orderingFields.join(', ')}. Default: ${info.ordering.join(',')}.`, schema: { type: 'string' } },
    ]
    if (info.searchFields.length) {
      listParams.push({ name: 'q', in: 'query', description: `Case-insensitive search in: ${info.searchFields.join(', ')}.`, schema: { type: 'string' } })
    }
    for (const key of info.filterFields) {
      const field = fieldByKey.get(key)!
      listParams.push({ name: key, in: 'query', description: `Exact match. Lookups: \`${key}__gte\`, \`${key}__lte\` (dates), \`${key}__year|month|day\`.`, schema: paramSchema(field) })
    }

    paths[base] = {
      get: operation(resource, info, 'list', {
        operationId: `${op}List`,
        summary: `List ${info.labelPlural.toLowerCase()}`,
        parameters: listParams,
        responses: { 200: { description: 'One page of rows: numbered, or by cursor for a request with `cursor`.', content: jsonContent(info.pagination === 'cursor' ? ref(`${name}CursorPage`) : { oneOf: [ref(`${name}Page`), ref(`${name}CursorPage`)] }) }, ...errorRefs('400', '401', '403') },
      }),
      post: operation(resource, info, 'create', {
        operationId: `${op}Create`,
        summary: `Create a ${info.label.toLowerCase()}`,
        requestBody: { required: true, content: jsonContent(ref(`${name}Create`)) },
        responses: { 201: { description: 'Created.', content: jsonContent(ref(name)) }, ...errorRefs('400', '401', '403', '422') },
      }),
    }
    paths[`${base}/{id}`] = {
      parameters: [idParam],
      get: operation(resource, info, 'retrieve', {
        operationId: `${op}Retrieve`,
        summary: `Get one ${info.label.toLowerCase()}`,
        responses: { 200: { description: 'The row.', content: jsonContent(ref(name)) }, ...errorRefs('401', '403', '404') },
      }),
      patch: operation(resource, info, 'update', {
        operationId: `${op}Update`,
        summary: `Update a ${info.label.toLowerCase()} (partial)`,
        requestBody: { required: true, content: jsonContent(ref(`${name}Update`)) },
        responses: { 200: { description: 'Updated.', content: jsonContent(ref(name)) }, ...errorRefs('400', '401', '403', '404', '422') },
      }),
      delete: operation(resource, info, 'delete', {
        operationId: `${op}Delete`,
        summary: `Delete a ${info.label.toLowerCase()}`,
        responses: { 204: { description: 'Deleted.' }, ...errorRefs('401', '403', '404') },
      }),
    }
    paths[`${base}/_schema`] = {
      get: {
        tags: [info.labelPlural],
        operationId: `${op}Schema`,
        summary: `Form metadata for ${info.labelPlural.toLowerCase()}`,
        security: [{}, { cookieAuth: [] }],
        responses: { 200: { description: 'Fields, widgets and permissions.', content: jsonContent(ref('ResourceSchema')) }, ...errorRefs('401', '403') },
      },
    }

    const relationFields = info.fields
      .filter(f => f.relation)
      .filter((f) => {
        const target = relationTargetKey(table, f.key)
        return Boolean(target && findResourceForTable(target.table))
      })
      .map(f => f.key)
    if (relationFields.length) {
      paths[`${base}/_choices/{field}`] = {
        get: {
          tags: [info.labelPlural],
          operationId: `${op}Choices`,
          summary: 'Options for a foreign key',
          description: 'Rows of the resource that exposes the target table; its `list` permission and scope apply.',
          security: [{}, { cookieAuth: [] }],
          parameters: [
            { name: 'field', in: 'path', required: true, schema: { type: 'string', enum: relationFields } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'ids', in: 'query', description: 'Comma-separated values to resolve.', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
          ],
          responses: { 200: { description: 'Options.', content: jsonContent({ type: 'array', items: ref('Choice') }) }, ...errorRefs('401', '403', '404') },
        },
      }
    }
  }

  if (options.endpoints?.length) {
    const endpoints = endpointPaths(options.endpoints)
    for (const [path, operations] of Object.entries(endpoints.paths)) paths[path] = { ...paths[path], ...operations }
    for (const name of endpoints.tags) if (!tags.some(t => t.name === name)) tags.push({ name })
  }

  // What applies to every operation: a token works wherever the session cookie does, and any
  // call can be refused for coming too often.
  for (const operations of Object.values(paths)) {
    for (const operation of Object.values(operations as Record<string, JsonSchema>)) {
      if (!operation || typeof operation !== 'object' || !('responses' in operation)) continue
      const op = operation as { security?: Record<string, unknown>[], responses: Record<string, JsonSchema> }
      if (options.apiTokens && op.security?.some(s => 'cookieAuth' in s)) op.security = [...op.security, { bearerAuth: [] }]
      if (options.rateLimit !== false) op.responses['429'] = { $ref: '#/components/responses/Error429' }
    }
  }

  const errorResponse = (description: string): JsonSchema => ({ description, content: jsonContent(ref('Error')) })
  return {
    openapi: '3.1.0',
    info: {
      title: options.title ?? 'Knit resources',
      version: options.version ?? '1.0.0',
      description: options.description ?? 'Generated from defineResource() and defineEndpoint() declarations. State-changing requests that carry the session cookie must be same-origin (CSRF guard).',
    },
    ...(options.serverUrl ? { servers: [{ url: options.serverUrl }] } : {}),
    tags,
    paths,
    components: {
      schemas,
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'better-auth.session_token', description: 'BetterAuth session cookie (sign in with POST /api/auth/sign-in/email).' },
        ...(options.apiTokens ? { bearerAuth: { type: 'http', scheme: 'bearer', description: 'An API token (`knit_…`), created on the account\'s Security page or with `pnpm manage createtoken`. The request acts as the token\'s user; its cookies are ignored.' } } : {}),
      },
      responses: {
        Error400: errorResponse('Malformed request (bad page, sort, body, query string or route parameters).'),
        Error401: errorResponse('Authentication required.'),
        Error403: errorResponse('Permission denied (or cross-site request rejected by the CSRF guard).'),
        Error404: errorResponse('Not found, or outside the resource\'s scope for this user.'),
        ...(options.rateLimit !== false ? { Error429: { ...errorResponse('Too many requests; `data.retryAfter` and the `Retry-After` header say how many seconds to wait.'), headers: { 'Retry-After': { schema: { type: 'integer' }, description: 'Seconds until the limit starts over.' } } } } : {}),
        ValidationFailed: { description: 'Validation failed; `data.issues` lists field errors.', content: jsonContent(ref('ValidationError')) },
      },
    },
  }
}
