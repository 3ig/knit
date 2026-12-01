import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineNuxtModule } from 'nuxt/kit'

/**
 * Copies the images the site shows from their one home in the repository into `public/`
 * (git-ignored): the screenshots from `docs/screenshots`, the logo, and core's favicon.
 * Runs on every `nuxt dev` / `nuxt generate`, so re-shot screenshots are picked up by a rebuild.
 */
export default defineNuxtModule({
  meta: { name: 'repo-assets' },
  setup(_options, nuxt) {
    if (nuxt.options._prepare) return
    const repo = resolve(nuxt.options.rootDir, '../..')
    const target = join(nuxt.options.rootDir, 'public')
    mkdirSync(target, { recursive: true })
    rmSync(join(target, 'screenshots'), { recursive: true, force: true })
    cpSync(join(repo, 'docs/screenshots'), join(target, 'screenshots'), { recursive: true })
    cpSync(join(repo, 'docs/assets/logo.svg'), join(target, 'logo.svg'))
    cpSync(join(repo, 'packages/core/public/favicon.svg'), join(target, 'favicon.svg'))
  },
})
