/**
 * Nitro helpers for public resources: the registry (filled from the `#knit/resources`
 * barrel on first use) and the per-request `ResourceContext`.
 */
import type { H3Event } from 'h3'
import type { PgTable } from 'drizzle-orm/pg-core'
import { resourceModules } from '#knit/resources'
import { accessHasPerm, NO_ACCESS } from '../../shared/auth'
import { DEFAULT_RESOURCE_PREFIX, type ResourceAction } from '../../shared/resources'
import type { ModelDatabase } from '../lib/models'
import { getResource, getResources, registerResourceModules, type ResourceContext, type ResourceDefinition } from '../lib/resources'

let loaded = false

/** @internal Every registered resource. */
export function useResourceRegistry(): ResourceDefinition[] {
  if (!loaded) {
    // `resourceModules` is used at runtime so production bundling keeps every resource file.
    registerResourceModules(resourceModules as Record<string, Record<string, unknown>>)
    loaded = true
  }
  return getResources()
}

/** The resource registered under `slug`, or `undefined`. */
export function findResource(slug: string): ResourceDefinition | undefined {
  useResourceRegistry()
  return getResource(slug)
}

/** The configured URL prefix (default `/api/r`). */
export function resourcePrefix(): string {
  const config = useAppConfig() as { knitResources?: { prefix?: string } }
  return config.knitResources?.prefix || DEFAULT_RESOURCE_PREFIX
}

/** Builds the context passed to permission rules, scopes, hooks and serializers. */
export async function createResourceContext<T extends PgTable>(
  event: H3Event,
  resource: ResourceDefinition<T>,
  action: ResourceAction,
): Promise<ResourceContext<T>> {
  const session = await getAuthSession(event)
  // Banned users are treated as signed out (BetterAuth also refuses their new sessions).
  const active = session && !session.user.banned ? session : null
  const access = active?.access ?? NO_ACCESS
  return {
    event,
    action,
    session: active,
    user: active?.user ?? null,
    access,
    can: perm => Boolean(active) && accessHasPerm(access, perm),
    organization: active ? await requestOrganization(event) : null,
    db: useDB() as unknown as ModelDatabase,
    resource,
  }
}

declare module '../lib/resources/types' {
  /** Inside Nitro, `ctx.event` is the full h3 event (use it with `getQuery`, `getHeader`, …). */
  interface ResourceEvent extends H3Event {}
}
