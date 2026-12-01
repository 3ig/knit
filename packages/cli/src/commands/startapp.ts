import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { dirname, join, relative } from 'pathe'
import { resolveProject } from '../project'
import { layerFiles, layerNames } from '../templates/layer'

/** Adds the layer to the app's `extends` array (Django: append to INSTALLED_APPS). */
function addToExtends(nuxtConfigPath: string, entry: string): boolean {
  const source = readFileSync(nuxtConfigPath, 'utf8')
  if (source.includes(`'${entry}'`) || source.includes(`"${entry}"`)) return true
  const match = /extends:\s*\[([\s\S]*?)\]/.exec(source)
  if (!match) return false
  const items = match[1]!.trim().replace(/,\s*$/, '')
  const updated = items ? `${items}, '${entry}'` : `'${entry}'`
  writeFileSync(nuxtConfigPath, source.replace(match[0], `extends: [${updated}]`))
  return true
}

export default defineCommand({
  meta: {
    name: 'startapp',
    description: 'Scaffold a new feature layer ("app") under the layers directory.',
  },
  args: {
    name: { type: 'positional', description: 'App name, e.g. `shop` or `shop-orders`', required: true },
    install: { type: 'boolean', description: 'Add to the app\'s `extends` and run `pnpm install`', negativeDescription: 'Only create the files: don\'t touch `extends` or run `pnpm install`', default: true },
  },
  async run({ args }) {
    const project = resolveProject()
    const names = layerNames(args.name)
    const layerDir = join(project.layersDir, names.kebab)

    if (existsSync(layerDir)) throw new Error(`${relative(project.root, layerDir)} already exists.`)

    // @knit-framework/core as the app resolves it: a workspace package (the Knit repo) or an npm install.
    const corePkgPath = createRequire(join(project.appDir, 'package.json')).resolve('@knit-framework/core/package.json')
    const corePkg = JSON.parse(readFileSync(corePkgPath, 'utf8')) as { version: string, dependencies?: Record<string, string> }
    // A workspace package resolves (through pnpm's symlink) to a real path outside node_modules.
    const fromWorkspace = !realpathSync(corePkgPath).split(/[\\/]/).includes('node_modules')
    const drizzleOrm = corePkg.dependencies?.['drizzle-orm']
    const nuxt = corePkg.dependencies?.nuxt
    if (!drizzleOrm || !nuxt) throw new Error('Could not read drizzle-orm/nuxt versions from @knit-framework/core.')
    const core = fromWorkspace ? 'workspace:*' : `^${corePkg.version}`

    for (const [file, contents] of Object.entries(layerFiles(names, { core, drizzleOrm, nuxt }))) {
      const target = join(layerDir, file)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, contents)
      consola.log(`  created ${relative(project.root, target)}`)
    }

    const extendsEntry = relative(project.appDir, layerDir)
    const nuxtConfigPath = join(project.appDir, 'nuxt.config.ts')

    if (!args.install) {
      consola.success(`Created app "${names.kebab}".`)
      consola.info(`Add '${extendsEntry}' to \`extends\` in ${relative(project.root, nuxtConfigPath)}, then run \`pnpm install\`.`)
      return
    }

    if (addToExtends(nuxtConfigPath, extendsEntry)) {
      consola.log(`  updated ${relative(project.root, nuxtConfigPath)} (extends += '${extendsEntry}')`)
    }
    else {
      consola.warn(`Could not find \`extends\` in ${relative(project.root, nuxtConfigPath)}; add '${extendsEntry}' manually.`)
    }

    const install = spawnSync('pnpm', ['install'], { cwd: project.root, stdio: 'inherit' })
    if (install.status !== 0) throw new Error('pnpm install failed.')

    consola.success(`Created app "${names.kebab}".`)
    consola.info('Next: edit its server/database/schema.ts, then `pnpm manage makemigrations && pnpm manage migrate`.')
  },
})
