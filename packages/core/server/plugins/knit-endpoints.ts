import type { H3Event } from 'h3'
import { runEndpoint, setEndpointRunner } from '../lib/endpoints'
import type { ModelDatabase } from '../lib/models'

const BODYLESS = new Set(['GET', 'HEAD'])

/**
 * Installs the request runner behind `defineEndpoint()`: runs the CSRF check for an endpoint mounted
 * outside `/api/`, reads the session, route parameters,
 * query string and (only when the endpoint has a `body` schema) the JSON body, then runs it.
 */
export default defineNitroPlugin(() => {
  setEndpointRunner(async (definition, event) => {
    const h3Event = event as H3Event
    // The security middleware checks `/api/**`; an endpoint in `server/routes/` is checked here,
    // before the session is read.
    if (!h3Event.path.startsWith('/api/')) assertCsrf(h3Event, { endpoint: true })
    const result = await runEndpoint(definition, {
      event: h3Event,
      session: await getAuthSession(h3Event),
      organization: await requestOrganization(h3Event),
      db: useDB() as unknown as ModelDatabase,
      params: getRouterParams(h3Event, { decode: true }),
      query: getQuery(h3Event),
      body: () => (BODYLESS.has(h3Event.method) ? undefined : readBody(h3Event)),
    })
    if (definition.options.status !== undefined) setResponseStatus(h3Event, definition.options.status)
    return result
  })
})
