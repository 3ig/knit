/**
 * Knit's settings as the CLI sees them: nuxt.config's `runtimeConfig` with Nuxt's `NUXT_*`
 * environment overrides applied (and `<app>/.env`, loaded by `loadProject`), checked by the same
 * schema the server uses (@knit-framework/core/config).
 */
import { parseKnitConfig, SETTINGS, type ConfigProblem, type KnitConfig } from '@knit-framework/core/config'

type Config = Record<string, unknown>

/** Reads `runtimeConfig.<path>` with Nuxt's env override rule (`NUXT_` + SNAKE_CASE path). */
export function configValue(config: Config, path: string): unknown {
  const envName = `NUXT_${path.replace(/\./g, '_').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}`
  const fromEnv = process.env[envName]
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv
  let current: unknown = config
  for (const key of path.split('.')) {
    if (!current || typeof current !== 'object') return undefined
    current = (current as Config)[key]
  }
  return current
}

export function configString(config: Config, path: string, fallback = ''): string {
  const value = configValue(config, path)
  return value === undefined || value === null ? fallback : String(value)
}

export function configNumber(config: Config, path: string, fallback: number): number {
  const value = Number(configValue(config, path))
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** `runtimeConfig` with Nuxt's env overrides applied, for every Knit setting (strings, as in the environment). */
export function configWithEnv(runtimeConfig: Config): Config {
  const view: Config = {}
  for (const s of SETTINGS) {
    if (s.path.startsWith('env:')) continue
    const keys = s.path.split('.')
    let node = view
    for (const key of keys.slice(0, -1)) node = (node[key] ??= {}) as Config
    node[keys.at(-1)!] = configValue(runtimeConfig, s.path)
  }
  return view
}

/** Knit's settings for this project (`<app>/.env` and the environment over nuxt.config), checked. */
export function projectSettings(runtimeConfig: Config, options: { production?: boolean } = {}): { config: KnitConfig, problems: ConfigProblem[] } {
  return parseKnitConfig(configWithEnv(runtimeConfig), { production: options.production ?? false, env: process.env })
}

