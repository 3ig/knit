/** File templates for `manage startapp <name>`. */

export interface LayerNames {
  /** kebab-case directory / layer name, e.g. `shop-orders` */
  kebab: string
  /** snake_case SQL prefix, e.g. `shop_orders` */
  snake: string
  /** camelCase identifier, e.g. `shopOrders` */
  camel: string
  /** Human title, e.g. `Shop Orders` */
  title: string
}

export function layerNames(input: string): LayerNames {
  const words = input
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase())
  if (words.length === 0) throw new Error(`Invalid app name "${input}".`)
  return {
    kebab: words.join('-'),
    snake: words.join('_'),
    camel: words[0]! + words.slice(1).map(w => w[0]!.toUpperCase() + w.slice(1)).join(''),
    title: words.map(w => w[0]!.toUpperCase() + w.slice(1)).join(' '),
  }
}

export interface LayerDependencies {
  core: string
  drizzleOrm: string
  /** Same `nuxt` range as core; needed for the layer's `postinstall: nuxt prepare`. */
  nuxt: string
}

export function layerFiles(n: LayerNames, deps: LayerDependencies): Record<string, string> {
  return {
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
  // App label (Django: AppConfig.label): tables are \`${n.snake}_<model>\`, permissions \`${n.snake}.<action>_<model>\`.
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
 * ${n.title} models. Tables are prefixed with \`${n.snake}_\` (Django: \`<app_label>_<model>\`).
 * After editing, run \`pnpm manage makemigrations && pnpm manage migrate\`.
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

    [`commands/${n.kebab}-stats.ts`]: `/**
 * \`pnpm manage ${n.kebab}-stats\`: a custom management command (Django: management/commands).
 * Every \`commands/*.ts\` in a layer becomes a \`pnpm manage <file name>\` command.
 */
import { defineManageCommand } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { ${n.camel}Item } from '../server/database/schema'

export default defineManageCommand({
  meta: { description: 'Show ${n.title} item counts' },
  args: {
    recent: { type: 'string', description: 'Also list this many recent items', default: '0' },
  },
  async run({ args, db }) {
    const items = useModel(${n.camel}Item, { db })
    console.log(\`${n.title} items: \${await items.count()}\`)
    const recent = Number.parseInt(args.recent, 10) || 0
    if (recent > 0) {
      for (const item of await items.find({ orderBy: '-createdAt', limit: recent })) console.log(\`  #\${item.id} \${item.name}\`)
    }
  },
})
`,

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
}
