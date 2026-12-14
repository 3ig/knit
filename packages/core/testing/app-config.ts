import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * The `nuxtConfig` part that `testAppConfig()` returns, for `setup({ nuxtConfig })`.
 * @experimental
 */
export interface TestAppConfigNuxtConfig {
  /** Puts the override first in the app's list of app config files. */
  hooks: { 'app:resolve': (app: { configs: string[] }) => void }
}

/**
 * Nuxt config for `setup({ nuxtConfig })` from `@nuxt/test-utils/e2e` that overrides the app
 * config of the test server. The values win over every `app.config.ts`, the app's own included
 * (Nuxt's inline `appConfig` option ranks below them). Use it to open sign-up for a test of a site
 * that keeps it closed, so ordinary users can sign up there.
 * @param config Values merged over the app config, e.g. `{ knit: { accounts: { allowSignup: true } } }`.
 * @example
 * ```ts
 * await setup({
 *   rootDir: fileURLToPath(new URL('../..', import.meta.url)),
 *   server: true,
 *   nuxtConfig: testAppConfig({ knit: { accounts: { allowSignup: true } } }),
 * })
 * ```
 * @experimental
 */
export function testAppConfig(config: Record<string, unknown>): TestAppConfigNuxtConfig {
  const file = join(mkdtempSync(join(tmpdir(), 'knit-test-app-config-')), 'app.config.mjs')
  writeFileSync(file, `export default ${JSON.stringify(config)}\n`)
  return {
    hooks: {
      // Nuxt merges app.configs first-wins (`defuFn(cfg0, cfg1, …, inlineConfig)`).
      'app:resolve': (app) => {
        app.configs.unshift(file)
      },
    },
  }
}
