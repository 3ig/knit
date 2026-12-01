/** File templates for `knit startapp <name>`: a whole app, built from the single-file templates. */
import { namesOf, pageFile, resourceFile, statsCommandFile, testFile, type AppNames } from './files'
import type { ModelInfo } from './model'
import { knitError } from '@knit-framework/core/errors'

export type LayerNames = AppNames

export function layerNames(input: string): LayerNames {
  const names = namesOf(input)
  if (!names) throw knitError('KNIT_E2001', `Invalid app name "${input}": use letters and digits, e.g. \`shop\` or \`shop-orders\`.`)
  return names
}

/** The model every new app starts with: `<app>_item`, exported as `<app>Item`. */
export function starterModel(n: LayerNames): ModelInfo {
  return {
    exportName: `${n.camel}Item`,
    tableName: `${n.snake}_item`,
    label: n.snake,
    model: 'item',
    columns: [
      { key: 'id', kind: 'number', required: false, primary: true, reference: false },
      { key: 'name', kind: 'string', required: true, primary: false, reference: false, length: 200 },
      { key: 'description', kind: 'string', required: false, primary: false, reference: false },
      { key: 'createdAt', kind: 'date', required: false, primary: false, reference: false },
      { key: 'updatedAt', kind: 'date', required: false, primary: false, reference: false },
    ],
  }
}

/** Slug of the starter resource: `/api/r/<app>-items`. */
export const starterResourceSlug = (n: LayerNames): string => `${n.kebab}-items`

export interface LayerDependencies {
  core: string
  drizzleOrm: string
  /** Same `nuxt` range as core; needed for the layer's `postinstall: nuxt prepare`. */
  nuxt: string
}

/**
 * The languages core ships (`i18n.locales` in packages/core/nuxt.config.ts). Keep in step with it:
 * templates.test.ts fails when the two differ.
 */
export const LOCALES = ['en', 'de', 'es'] as const
export type Locale = typeof LOCALES[number]

/** The starter model's labels per language. Every language has the same keys. */
const STARTER_LABELS: Record<Locale, { label: string, labelPlural: string, fields: Record<string, string>, help: Record<string, string> }> = {
  en: {
    label: 'Item',
    labelPlural: 'Items',
    fields: { name: 'Name', description: 'Description', createdAt: 'Created at', updatedAt: 'Updated at' },
    help: { description: 'Optional details about this item.' },
  },
  de: {
    label: 'Eintrag',
    labelPlural: 'Einträge',
    fields: { name: 'Name', description: 'Beschreibung', createdAt: 'Erstellt am', updatedAt: 'Geändert am' },
    help: { description: 'Optionale Angaben zu diesem Eintrag.' },
  },
  es: {
    label: 'Elemento',
    labelPlural: 'Elementos',
    fields: { name: 'Nombre', description: 'Descripción', createdAt: 'Creado el', updatedAt: 'Actualizado el' },
    help: { description: 'Detalles opcionales sobre este elemento.' },
  },
}

/** `i18n/locales/<code>.json` for every language: the app's group and the starter model's labels. */
function localeFiles(n: LayerNames, tableName: string): Record<string, string> {
  return Object.fromEntries(LOCALES.map(code => [
    `i18n/locales/${code}.json`,
    JSON.stringify({ knit: { groups: { [n.snake]: n.title }, models: { [tableName]: STARTER_LABELS[code] } } }, null, 2) + '\n',
  ]))
}

export interface LayerOptions {
  /** Only the essentials: config, schema, admin and one command. */
  minimal?: boolean
}

/** Every file of a new app, keyed by its path inside `layers/<app>/`. */
export function layerFiles(n: LayerNames, deps: LayerDependencies, options: LayerOptions = {}): Record<string, string> {
  const model = starterModel(n)
  const slug = starterResourceSlug(n)
  const essentials: Record<string, string> = {
    'package.json': JSON.stringify(
      {
        name: `${n.kebab}`,
        version: '0.0.1',
        private: true,
        type: 'module',
        main: './nuxt.config.ts',
        scripts: {
          // Generates .nuxt/ so the layer's tsconfig resolves (editor types + Vite transforms).
          postinstall: 'nuxt prepare',
        },
        dependencies: {
          '@knit-framework/core': deps.core,
          // Same range as core so every layer shares one drizzle-orm instance.
          'drizzle-orm': deps.drizzleOrm,
        },
        devDependencies: {
          nuxt: deps.nuxt,
        },
      },
      null,
      2,
    ) + '\n',

    'nuxt.config.ts': `export default defineNuxtConfig({
  $meta: {
    name: '${n.kebab}',
  },
  // App label: tables are \`${n.snake}_<model>\`, permissions \`${n.snake}.<action>_<model>\`.
  knit: {
    app: '${n.snake}',
  },
})
`,

    'tsconfig.json': JSON.stringify(
      {
        files: [],
        references: [
          { path: './.nuxt/tsconfig.app.json' },
          { path: './.nuxt/tsconfig.server.json' },
          { path: './.nuxt/tsconfig.shared.json' },
          { path: './.nuxt/tsconfig.node.json' },
        ],
      },
      null,
      2,
    ) + '\n',

    'server/database/schema.ts': `/**
 * ${n.title} models. Tables are named \`${n.snake}_<model>\` (the app label is the prefix).
 * After editing, run \`pnpm manage makemigrations --name <what_changed>\`, then \`pnpm manage migrate\`
 * (a running \`pnpm dev\` applies new migrations when it restarts).
 */
import { pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'

export const ${n.camel}Item = pgTable('${n.snake}_item', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export type ${n.title.replace(/ /g, '')}Item = typeof ${n.camel}Item.$inferSelect
`,

    [`commands/${n.kebab}-stats.ts`]: statsCommandFile(n, model),

    'admin.ts': `import { registerAdminModel } from '@knit-framework/core/admin'
import { ${n.camel}Item } from './server/database/schema'

registerAdminModel(${n.camel}Item, {
  group: '${n.title}',
  icon: 'i-lucide-box',
  label: 'Item',
  listDisplay: ['name', 'createdAt', 'updatedAt'],
  searchFields: ['name', 'description'],
  ordering: ['-createdAt'],
  displayField: 'name',
  readonlyFields: ['createdAt', 'updatedAt'],
  help: {
    description: 'Optional details about this item.',
  },
})
`,
  }
  if (options.minimal) return essentials

  const steps: [command: string, comment: string][] = [
    [`pnpm manage makemigrations --name ${n.snake}_initial`, 'write the migration for the new table'],
    ['pnpm manage migrate', 'apply it (a running `pnpm dev` also applies it when it reloads)'],
    ['pnpm manage seed', 'optional: demo rows (stop `pnpm dev` first on PGlite)'],
    ['pnpm manage test --unit', 'run the tests'],
  ]
  const width = Math.max(...steps.map(([command]) => command.length))
  const runSteps = steps.map(([command, comment]) => `${command.padEnd(width)}   # ${comment}`).join('\n')

  return {
    ...essentials,

    'README.md': `# ${n.title}

A Knit app (a Nuxt layer), created with \`pnpm manage startapp ${n.kebab}\`.

| File | What it is |
| --- | --- |
| \`nuxt.config.ts\` | The app label \`${n.snake}\`: tables are \`${n.snake}_<model>\`, permissions \`${n.snake}.<action>_<model>\` |
| \`server/database/schema.ts\` | Models (Drizzle tables). Starts with \`${model.exportName}\` |
| \`admin.ts\` | What the admin shows for each model |
| \`server/resources/${slug}.ts\` | Public REST API at \`/api/r/${slug}\`: anyone reads, writes need permissions |
| \`app/pages/${n.kebab}/index.vue\` | The page at \`/${n.kebab}\`, listing items through the API |
| \`server/database/seed.ts\` | Demo rows for \`pnpm manage seed\` |
| \`commands/${n.kebab}-stats.ts\` | \`pnpm manage ${n.kebab}-stats\`, a custom command |
| \`test/${n.kebab}.test.ts\` | A unit test on an in-memory database |
| \`i18n/locales/{${LOCALES.join(',')}}.json\` | Model and field labels, one file per language with the same keys |

## Run it

\`\`\`bash
${runSteps}
\`\`\`

Then open \`/admin\` to edit items and \`/${n.kebab}\` to see them. A running \`pnpm dev\` picks up new
files by itself (a schema, \`admin.ts\`, a resource, task or channel); only a new locale file needs a restart.

Add more with \`pnpm manage generate <resource|task|channel|command|test|page> ${n.kebab} <name>\`.
`,

    [`server/resources/${slug}.ts`]: resourceFile({ slug, model }),

    [`app/pages/${n.kebab}/index.vue`]: pageFile({
      title: `${n.title} items`,
      key: `${n.kebab}-index`,
      list: { model, resource: slug, search: true },
    }),

    'server/database/seed.ts': `/**
 * Demo content for \`pnpm manage seed\`. Idempotent: rows that already exist are left alone.
 */
import { defineSeed } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { ${model.exportName} } from './schema'

export default defineSeed(async ({ db }) => {
  const items = useModel(${model.exportName}, { db })
  const demo = [
    { name: 'First item', description: 'Created by the seed.' },
    { name: 'Second item', description: 'Edit or delete it in the admin.' },
  ]
  for (const row of demo) {
    if (await items.exists({ name: row.name })) continue
    await items.create(row)
  }
  console.log(\`  \${await items.count()} ${n.title} item(s)\`)
})
`,

    [`test/${n.kebab}.test.ts`]: testFile(n, model),

    ...localeFiles(n, model.tableName),
  }
}
