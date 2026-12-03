import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { dirname, join, relative } from 'pathe'
import { resolveProject } from '../project'
import { layerFiles, layerNames } from '../templates/layer'
import { knitError } from '@knit-framework/core/errors'

/** Adds the layer to the app's `extends` array (the list of installed apps). */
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
    'name': { type: 'positional', description: 'App name, e.g. `shop` or `shop-orders`', required: true },
    'install': { type: 'boolean', description: 'Add to the app\'s `extends` and run `pnpm install`', negativeDescription: 'Only create the files: don\'t touch `extends` or run `pnpm install`', default: true },
    'minimal': { type: 'boolean', description: 'Only config, schema, admin and one command (no resource, page, seed, test, locale or README)', default: false },
    'dry-run': { type: 'boolean', description: 'Write nothing: list the files (with --json, their contents too)', default: false },
    'json': { type: 'boolean', description: 'Print `{ app, path, files }` as JSON instead of progress lines', default: false },
  },
  async run({ args }) {
    const project = resolveProject()
    const names = layerNames(args.name)
    const layerDir = join(project.layersDir, names.kebab)

    if (existsSync(layerDir)) throw knitError('KNIT_E2004', `${relative(project.root, layerDir)} already exists.`)

    // @knit-framework/core as the app resolves it: a workspace package (the Knit repo) or an npm install.
    const corePkgPath = createRequire(join(project.appDir, 'package.json')).resolve('@knit-framework/core/package.json')
    const corePkg = JSON.parse(readFileSync(corePkgPath, 'utf8')) as { version: string, dependencies?: Record<string, string> }
    // A workspace package resolves (through pnpm's symlink) to a real path outside node_modules.
    const fromWorkspace = !realpathSync(corePkgPath).split(/[\\/]/).includes('node_modules')
    const drizzleOrm = corePkg.dependencies?.['drizzle-orm']
    const nuxt = corePkg.dependencies?.nuxt
    // internal: @knit-framework/core always depends on drizzle-orm and nuxt; a broken install
    if (!drizzleOrm || !nuxt) throw new Error('Could not read drizzle-orm/nuxt versions from @knit-framework/core.')
    const core = fromWorkspace ? 'workspace:*' : `^${corePkg.version}`

    // With --json, stdout carries only the JSON document: progress goes to stderr.
    const say = (line: string): void => {
      if (args.json) process.stderr.write(`${line}\n`)
      else consola.log(line)
    }
    const files = layerFiles(names, { core, drizzleOrm, nuxt }, { minimal: args.minimal })
    if (args['dry-run']) {
      const path = relative(project.root, layerDir)
      const listed = Object.keys(files)
      if (args.json) console.log(JSON.stringify({ app: names.kebab, path, files: listed, contents: files, dryRun: true }, null, 2))
      else consola.log(`Would create ${path}/ with:\n${listed.map(file => `  ${file}`).join('\n')}\nand add it to the app's extends.`)
      return
    }
    for (const [file, contents] of Object.entries(files)) {
      const target = join(layerDir, file)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, contents)
      say(`  created ${relative(project.root, target)}`)
    }

    const extendsEntry = relative(project.appDir, layerDir)
    const nuxtConfigPath = join(project.appDir, 'nuxt.config.ts')
    const result = { app: names.kebab, path: relative(project.root, layerDir), files: Object.keys(files).sort() }

    if (!args.install) {
      if (args.json) {
        console.log(JSON.stringify({ ...result, installed: false }, null, 2))
        return
      }
      consola.success(`Created app "${names.kebab}".`)
      consola.info(`Add '${extendsEntry}' to \`extends\` in ${relative(project.root, nuxtConfigPath)}, then run \`pnpm install\`.`)
      return
    }

    if (addToExtends(nuxtConfigPath, extendsEntry)) {
      say(`  updated ${relative(project.root, nuxtConfigPath)} (extends += '${extendsEntry}')`)
    }
    else {
      consola.warn(`Could not find \`extends\` in ${relative(project.root, nuxtConfigPath)}; add '${extendsEntry}' manually.`)
    }

    // pnpm's own output goes to stderr with --json.
    // A new app is a new workspace package, so the lockfile has to change: pnpm freezes it by
    // default when CI=true, which would refuse the install.
    const install = spawnSync('pnpm', ['install', '--no-frozen-lockfile'], { cwd: project.root, stdio: args.json ? ['inherit', 2, 2] : 'inherit', shell: process.platform === 'win32' })
    if (install.status !== 0) throw knitError('KNIT_E2010', 'pnpm install failed.')

    if (args.json) {
      console.log(JSON.stringify({ ...result, installed: true }, null, 2))
      return
    }
    consola.success(`Created app "${names.kebab}"${args.minimal ? '' : ` (see ${relative(project.root, join(layerDir, 'README.md'))})`}.`)
    consola.info([
      'Next:',
      `  pnpm manage makemigrations --name ${names.snake}_initial   # write the migration for its table`,
      '  pnpm manage migrate                              # apply it; this also works while `pnpm dev` runs',
      '  A running `pnpm dev` restarts itself and picks the app up; it applies pending migrations when it reloads.',
    ].join('\n'))
  },
})
