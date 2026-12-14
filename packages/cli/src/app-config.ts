/**
 * The project's merged `app.config.ts` (`knit.accounts` only), read the way Nuxt merges it: every
 * layer's file, the app's last and winning. `manage check --deploy` uses it to report sign-up.
 */
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join, relative } from 'pathe'
import type { SignUpSettings } from '@knit-framework/core/auth'

import type { ManageLayer } from '@knit-framework/core/commands'

const FILES = ['app/app.config.ts', 'app/app.config.mts', 'app/app.config.js', 'app/app.config.mjs']

export interface AccountsAppConfig {
  /** `knit.accounts` merged over every layer. */
  accounts: SignUpSettings
  /** The app's own app.config file (relative to the project), where the setting belongs. */
  file: string
  /** Files that could not be read, with the reason. */
  problems: string[]
}

/** Reads `knit.accounts` from each layer's app.config (layers in install order: core first, the app last). */
export async function loadAccountsAppConfig(layers: readonly ManageLayer[], root: string, appDir: string): Promise<AccountsAppConfig> {
  const scope = globalThis as { defineAppConfig?: unknown }
  const previous = scope.defineAppConfig
  scope.defineAppConfig = (config: unknown) => config
  const accounts: SignUpSettings = {}
  const problems: string[] = []
  try {
    for (const layer of layers) {
      const file = FILES.map(f => join(layer.rootDir, f)).find(f => existsSync(f))
      if (!file) continue
      try {
        const module = await import(pathToFileURL(file).href) as { default?: { knit?: { accounts?: SignUpSettings } } }
        const own = module.default?.knit?.accounts ?? {}
        for (const key of ['enabled', 'allowSignup'] as const) {
          if (own[key] !== undefined) accounts[key] = own[key]
        }
      }
      catch (error) {
        problems.push(`${relative(root, file)}: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`)
      }
    }
  }
  finally {
    if (previous === undefined) delete scope.defineAppConfig
    else scope.defineAppConfig = previous
  }
  const appFile = FILES.map(f => join(appDir, f)).find(f => existsSync(f)) ?? join(appDir, FILES[0]!)
  return { accounts, file: relative(root, appFile), problems }
}
