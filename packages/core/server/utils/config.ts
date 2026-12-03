import { parseKnitConfig, type KnitConfig, type ParsedConfig } from '../../shared/config-schema'

let parsed: ParsedConfig | undefined

/**
 * Knit's settings, checked and normalised once (shared/config-schema.ts): booleans are booleans,
 * lists are arrays, enums are one of their choices. `server/plugins/0.config.ts` stops the server
 * at startup when a setting is invalid, so every value here is usable.
 * @example
 * ```ts
 * const config = useKnitConfig()
 *
 * const siteUrl = config.knit.siteUrl || getRequestURL(event).origin
 * const usesQueue = config.knit.tasks.backend === 'database'
 * const from = config.mail.from
 * ```
 */
export function useKnitConfig(): KnitConfig {
  return useKnitConfigResult().config
}

/** @internal The parsed settings together with every problem found (errors and warnings). */
export function useKnitConfigResult(): ParsedConfig {
  parsed ??= parseKnitConfig(useRuntimeConfig(), {
    // Production rules (the auth secret) apply to a running server, not to `nuxt dev` or prerendering.
    production: !import.meta.dev && !import.meta.prerender,
    env: process.env,
  })
  return parsed
}
