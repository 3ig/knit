/**
 * The one handler behind `<prefix>/**` (default `/api/r`), mounted by `kernel/resources-module.ts`.
 * It routes to the framework-agnostic operations in `lib/resources`.
 *
 *   GET    <prefix>                          index
 *   GET    <prefix>/openapi.json             OpenAPI 3.1 (resources and defineEndpoint() routes)
 *   GET    <prefix>/docs                     HTML reference
 *   GET    <prefix>/<slug>                   list (?page, ?perPage, ?q, ?sort, ?<field>[__lookup])
 *   POST   <prefix>/<slug>                   create
 *   GET    <prefix>/<slug>/_schema           form metadata
 *   GET    <prefix>/<slug>/_choices/<field>  foreign-key options
 *   GET    <prefix>/<slug>/<id>              retrieve
 *   PATCH  <prefix>/<slug>/<id>              partial update
 *   DELETE <prefix>/<slug>/<id>              delete
 */
import type { H3Event } from 'h3'
import { endpointModules } from '#knit/endpoints'
import { resourceUrl, type ResourceAction, type ResourceIndex } from '../../shared/resources'
import {
  buildOpenApiDocument,
  createResource,
  deleteResource,
  listResource,
  renderResourceDocs,
  resourceChoices,
  resourceInfo,
  resourceRateLimit,
  resourceSchema,
  ResourceRequestError,
  retrieveResource,
  updateResource,
  type OpenApiDocument,
  type ResourceDefinition,
} from '../lib/resources'
import { getEndpoints, registerEndpointModules, type EndpointModule } from '../lib/endpoints'

let endpointsLoaded = false
let openapi: { prefix: string, doc: OpenApiDocument } | undefined

function openApiDocument(prefix: string): OpenApiDocument {
  if (openapi?.prefix !== prefix || import.meta.dev) {
    const config = useRuntimeConfig() as { knitResources?: { title?: string } }
    const title = config.knitResources?.title
    if (!endpointsLoaded) {
      // `endpointModules` is used at runtime so production bundling keeps the list.
      registerEndpointModules(endpointModules as unknown as EndpointModule[])
      endpointsLoaded = true
    }
    openapi = {
      prefix,
      doc: buildOpenApiDocument(useResourceRegistry(), { prefix, endpoints: getEndpoints(), apiTokens: useKnitConfig().knit.auth.apiTokens.enabled, rateLimit: useKnitConfig().knit.rateLimit.enabled, ...(title !== undefined ? { title } : {}) }),
    }
  }
  return openapi.doc
}

function methodNotAllowed(event: H3Event, allow: string[]): never {
  setResponseHeader(event, 'allow', allow.join(', '))
  throw new ResourceRequestError(405, `Method ${event.method} not allowed. Allowed: ${allow.join(', ')}.`)
}

function requireResource(slug: string): ResourceDefinition {
  const resource = findResource(slug)
  if (!resource) throw new ResourceRequestError(404, `Unknown resource "${slug}"`)
  return resource
}

export default defineEventHandler(async (event) => {
  const prefix = resourcePrefix()
  const pathname = event.path.split('?')[0]!
  const rest = pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '')
  const segments = rest ? rest.split('/').map(s => decodeURIComponent(s)) : []
  const method = event.method === 'HEAD' ? 'GET' : event.method
  // The rate limit is checked once the caller is known and before the body is read.
  const context = async (resource: ResourceDefinition, action: ResourceAction): Promise<Awaited<ReturnType<typeof createResourceContext>>> => {
    const ctx = await createResourceContext(event, resource, action)
    const kind = action === 'list' || action === 'retrieve' ? 'read' : 'write'
    await limitRequest(event, `resource:${resource.slug}:${kind}`, resourceRateLimit(resource.options.rateLimit, kind), kind === 'read' ? 'reads' : 'writes')
    return ctx
  }

  if (segments.length === 0) {
    if (method !== 'GET') methodNotAllowed(event, ['GET'])
    const index: ResourceIndex = {
      resources: useResourceRegistry().map((r) => {
        const info = resourceInfo(r)
        return {
          slug: r.slug,
          label: info.label,
          labelPlural: info.labelPlural,
          url: resourceUrl(prefix, r.slug),
          schema: resourceUrl(prefix, r.slug, '_schema'),
        }
      }),
      openapi: `${prefix}/openapi.json`,
      docs: `${prefix}/docs`,
    }
    return index
  }

  const [slug = '', second, third, ...extra] = segments
  if (segments.length === 1 && slug === 'openapi.json') {
    if (method !== 'GET') methodNotAllowed(event, ['GET'])
    return openApiDocument(prefix)
  }
  if (segments.length === 1 && slug === 'docs') {
    const config = useRuntimeConfig() as { knitResources?: { docs?: boolean } }
    if (config.knitResources?.docs === false) throw new ResourceRequestError(404, 'Not found')
    if (method !== 'GET') methodNotAllowed(event, ['GET'])
    setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
    return renderResourceDocs(openApiDocument(prefix), `${prefix}/openapi.json`)
  }

  const resource = requireResource(slug)

  if (second === undefined) {
    if (method === 'GET') return listResource(await context(resource, 'list'), getQuery(event))
    if (method === 'POST') {
      const created = await createResource(await context(resource, 'create'), await readBody(event))
      setResponseStatus(event, 201)
      return created
    }
    methodNotAllowed(event, ['GET', 'POST'])
  }

  if (second === '_schema' && third === undefined) {
    if (method !== 'GET') methodNotAllowed(event, ['GET'])
    return resourceSchema(await context(resource, 'list'), prefix)
  }

  if (second === '_choices' && third !== undefined && !extra.length) {
    if (method !== 'GET') methodNotAllowed(event, ['GET'])
    return resourceChoices(await context(resource, 'list'), third, getQuery(event))
  }

  if (third !== undefined) throw new ResourceRequestError(404, 'Not found')

  switch (method) {
    case 'GET':
      return retrieveResource(await context(resource, 'retrieve'), second)
    case 'PATCH':
      return updateResource(await context(resource, 'update'), second, await readBody(event))
    case 'DELETE':
      await deleteResource(await context(resource, 'delete'), second)
      setResponseStatus(event, 204)
      return null
    default:
      methodNotAllowed(event, ['GET', 'PATCH', 'DELETE'])
  }
})
