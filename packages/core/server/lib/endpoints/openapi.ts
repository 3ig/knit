/** OpenAPI operations for `defineEndpoint()` routes, merged into the resources' document. */
import { toJsonSchema, type JsonSchema } from '../resources/json-schema'
import type { EndpointObjectSchema, EndpointRoute, EndpointRule } from './types'

/** @internal Human description of an endpoint rule (`x-knit-permission`). */
export function describeEndpointRule(rule: EndpointRule): string {
  if (typeof rule === 'function') return 'custom'
  if (Array.isArray(rule)) return (rule as readonly EndpointRule[]).map(describeEndpointRule).join(' OR ')
  return rule as string
}

/** @internal `/api/blog/posts/:slug` → `/api/blog/posts/{slug}` (catch-alls and optional segments too). */
export function openApiPath(path: string): string {
  return path.replace(/:([A-Za-z_]\w*)[*?]?/g, '{$1}')
}

function pathParamNames(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z_]\w*)/g)].map(m => m[1]!)
}

/**
 * @internal
 * The OpenAPI method for a route. Files without a method suffix answer every method; they are
 * documented as `post` when they take a body, `get` otherwise.
 */
export function openApiMethod(route: EndpointRoute): string {
  if (route.method !== 'ANY') return route.method.toLowerCase()
  return route.definition.options.body ? 'post' : 'get'
}

function words(path: string): string[] {
  return path.split(/[^A-Za-z0-9]+/).filter(Boolean)
}

function defaultOperationId(method: string, path: string): string {
  const parts = words(path.replace(/^\/api(?=\/|$)/, '').replace(/:([A-Za-z_]\w*)[*?]?/g, 'by $1'))
  return method + parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('')
}

/** @internal The first path segment after `/api`, capitalised (`/api/blog/x` → `Blog`); `API` when there is none. */
export function defaultEndpointTag(path: string): string {
  const first = path.replace(/^\/api(?=\/|$)/, '').split('/').find(s => s && !s.startsWith(':'))
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : 'API'
}

function parameters(schema: EndpointObjectSchema | undefined, location: 'query' | 'path', names: readonly string[]): JsonSchema[] {
  const json = schema ? toJsonSchema(schema, 'input') : undefined
  const properties = (json?.['properties'] ?? {}) as Record<string, JsonSchema>
  const required = new Set((json?.['required'] ?? []) as string[])
  const keys = location === 'path' ? names : Object.keys(properties)
  return keys.map((name) => {
    const property = properties[name] ?? { type: 'string' }
    const { description, ...rest } = property
    return {
      name,
      in: location,
      required: location === 'path' || required.has(name),
      ...(typeof description === 'string' ? { description } : {}),
      schema: rest,
    }
  })
}

const jsonContent = (schema: JsonSchema): JsonSchema => ({ 'application/json': { schema } })
const errorRef = (code: '401' | '403' | '422'): JsonSchema =>
  ({ $ref: `#/components/responses/${code === '422' ? 'ValidationFailed' : `Error${code}`}` })

/** @internal Paths and tags for the endpoints, in the shape of the resources' document. */
export function endpointPaths(endpoints: readonly EndpointRoute[]): { paths: Record<string, Record<string, unknown>>, tags: string[] } {
  const paths: Record<string, Record<string, unknown>> = {}
  const tags: string[] = []
  for (const route of endpoints) {
    const { options } = route.definition
    const method = openApiMethod(route)
    const permission = describeEndpointRule(options.permission)
    const isPublic = permission === 'public'
    const operationTags = options.tags?.length ? [...options.tags] : [defaultEndpointTag(route.path)]
    for (const tag of operationTags) if (!tags.includes(tag)) tags.push(tag)

    const status = String(options.status ?? 200)
    const params = [
      ...parameters(options.params, 'path', pathParamNames(route.path)),
      ...parameters(options.query, 'query', []),
    ]
    const errors: Record<string, JsonSchema> = {}
    if (options.params || options.query) {
      errors['400'] = { description: 'Invalid query string or route parameters; `data.issues` says which.', content: jsonContent({ $ref: '#/components/schemas/ValidationError' }) }
    }
    if (!isPublic) {
      errors['401'] = errorRef('401')
      errors['403'] = errorRef('403')
    }
    if (options.body) errors['422'] = errorRef('422')

    const success: JsonSchema = status === '204'
      ? { description: 'Success.' }
      : { description: 'Success.', content: jsonContent(options.response ? toJsonSchema(options.response, 'output') : {}) }

    const path = openApiPath(route.path)
    paths[path] ??= {}
    paths[path][method] = {
      'tags': operationTags,
      'operationId': options.operationId ?? defaultOperationId(method, route.path),
      ...(options.summary ? { summary: options.summary } : {}),
      'description': [options.description, `Permission: \`${permission}\`.`].filter(Boolean).join('\n\n'),
      ...(options.deprecated ? { deprecated: true } : {}),
      'x-knit-permission': permission,
      'security': isPublic ? [{}, { cookieAuth: [] }] : [{ cookieAuth: [] }],
      ...(params.length ? { parameters: params } : {}),
      ...(options.body ? { requestBody: { required: true, content: jsonContent(toJsonSchema(options.body, 'input')) } } : {}),
      'responses': { [status]: success, ...errors },
    }
  }
  return { paths, tags }
}
