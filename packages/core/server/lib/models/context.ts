/**
 * The request a model write happens in, for code that only has the database: change history records
 * who made a plain `useModel(table)` write and in which request. The server installs a provider
 * (reading the current request's resolved session); elsewhere (tasks, commands) there is none.
 */
import type { ModelActor } from './policy'

/** What the provider returns about the current request. */
export interface ModelRequestContext {
  /** The signed-in user, when the request has already resolved its session. */
  actor: ModelActor | null
  /** The request's id (`x-request-id`). */
  requestId: string | null
  /**
   * The id of the admin who is impersonating `actor` in this request, when the session is an
   * impersonation. Change history then names the admin as the writer and keeps `actor` as the
   * impersonated user.
   */
  impersonatedBy?: string | null
}

const KEY = Symbol.for('knit.models.requestContext')

type Provider = () => ModelRequestContext | undefined

function store(): { provider?: Provider | undefined } {
  const g = globalThis as typeof globalThis & { [KEY]?: { provider?: Provider | undefined } }
  return (g[KEY] ??= {})
}

/**
 * Sets the function that tells the model layer about the current request. The server does this at
 * startup; pass `undefined` to remove it.
 * @internal
 */
export function setModelRequestContext(provider: Provider | undefined): void {
  store().provider = provider
}

/** The current request's actor and id, when a provider is installed and a request is in progress. @internal */
export function modelRequestContext(): ModelRequestContext | undefined {
  try {
    return store().provider?.()
  }
  catch {
    return undefined
  }
}
