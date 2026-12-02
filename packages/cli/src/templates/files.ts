/**
 * Single-file templates, shared by `knit startapp` (a whole app) and `knit generate` (one file
 * in an existing app). Each function returns the file's source; paths are in `GENERATED_PATHS`.
 */
import { displayColumnOf, primaryKeyOf, type ModelColumn, type ModelInfo } from './model'
import { knitError } from '@knit-framework/core/errors'

export interface AppNames {
  /** kebab-case directory / layer name, e.g. `shop-orders` */
  kebab: string
  /** snake_case, e.g. `shop_orders` */
  snake: string
  /** camelCase identifier, e.g. `shopOrders` */
  camel: string
  /** Human title, e.g. `Shop Orders` */
  title: string
}

/** Splits any spelling (`shop-orders`, `ShopOrders`, `shop_orders`) into the forms templates use. */
export function namesOf(input: string): AppNames | undefined {
  const words = input
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase())
  const [first, ...rest] = words
  if (first === undefined) return undefined
  const capitalize = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1)
  return {
    kebab: words.join('-'),
    snake: words.join('_'),
    camel: first + rest.map(capitalize).join(''),
    title: words.map(capitalize).join(' '),
  }
}

function requireNames(input: string): AppNames {
  const names = namesOf(input)
  if (!names) throw knitError('KNIT_E2001', `Invalid name "${input}".`)
  return names
}

const pascal = (n: AppNames): string => n.title.replace(/ /g, '')
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
/** A string as a single-quoted TypeScript literal. */
const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}'`
const list = (keys: readonly string[]): string => `[${keys.map(quote).join(', ')}]`

/** `order_line` → `order lines` (naive English plural, good enough for a starting label). */
export function pluralize(word: string): string {
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`
  return `${word}s`
}

/** Human words for a model: `order_line` → `order line` / `order lines`. */
export function modelWords(model: ModelInfo): { singular: string, plural: string } {
  const singular = model.model.replace(/_/g, ' ')
  return { singular, plural: pluralize(singular) }
}

/** Where each kind of file lives inside an app (relative to `layers/<app>/`). */
export const GENERATED_PATHS = {
  resource: (_app: AppNames, name: string): string => `server/resources/${name}.ts`,
  task: (_app: AppNames, name: string): string => `server/tasks/${name}.ts`,
  channel: (_app: AppNames, name: string): string => `server/channels/${name}.ts`,
  command: (_app: AppNames, name: string): string => `commands/${name}.ts`,
  test: (_app: AppNames, name: string): string => `test/${name}.test.ts`,
  page: (app: AppNames, name: string): string => `app/pages/${app.kebab}/${name}.vue`,
  // Added to the existing schema, not a new file: a policy sits in the model's meta.
  policy: (): string => 'server/database/schema.ts',
} as const

export type GenerateKind = keyof typeof GENERATED_PATHS
export const GENERATE_KINDS = Object.keys(GENERATED_PATHS) as GenerateKind[]

// ── server/resources/<name>.ts ──────────────────────────────────────────────

export interface ResourceTemplate {
  /** URL segment: the API is served at `/api/r/<slug>`. */
  slug: string
  model: ModelInfo
}

/** Columns `?q=` searches by default: free text, not enums or keys. */
export function searchColumnsOf(model: ModelInfo): ModelColumn[] {
  return model.columns.filter(c => c.kind === 'string' && !c.enumValues && !c.reference && !c.primary)
}

export function resourceFile({ slug, model }: ResourceTemplate): string {
  const { plural } = modelWords(model)
  const keys = new Set(model.columns.map(c => c.key))
  const readonly = ['createdAt', 'updatedAt'].filter(k => keys.has(k))
  const search = searchColumnsOf(model).map(c => c.key)
  const pk = primaryKeyOf(model)
  const ordering = keys.has('createdAt') ? '-createdAt' : pk ? `-${pk.key}` : undefined
  const options = [
    `slug: ${quote(slug)},`,
    '// Every field listed here is public. Remove what visitors should not see.',
    `fields: ${list(model.columns.map(c => c.key))},`,
    ...(readonly.length ? [`readonlyFields: ${list(readonly)},`] : []),
    ...(search.length ? [`searchFields: ${list(search)},`] : []),
    ...(ordering ? [`ordering: ${list([ordering])},`] : []),
    'permissions: {',
    '  list: \'public\',',
    '  retrieve: \'public\',',
    `  create: ${quote(`${model.label}.add_${model.model}`)},`,
    `  update: ${quote(`${model.label}.change_${model.model}`)},`,
    `  delete: ${quote(`${model.label}.delete_${model.model}`)},`,
    '},',
  ]
  return `/**
 * Public REST API for ${plural}, served at \`/api/r/${slug}\`.
 * Anyone may read. Writes need the model's permissions: grant them to a group in the admin
 * (superusers hold every permission).
 */
import { defineResource } from '@knit-framework/core/resources'
import { ${model.exportName} } from '../database/schema'

export default defineResource(${model.exportName}, {
${options.map(line => `  ${line}`).join('\n')}
})
`
}

// ── server/tasks/<name>.ts ──────────────────────────────────────────────────

export function taskFile(label: string, name: string): string {
  const n = requireNames(name)
  const taskName = `${label}.${n.kebab}`
  return `/**
 * The \`${taskName}\` task.
 *
 *   enqueue('${taskName}', { note: 'hello' })      // from server code
 *   pnpm manage runtask ${taskName} --payload '{"note":"hello"}'
 *
 * Task files also run outside the server (\`pnpm manage worker\` / \`runtask\`), where there are no
 * auto-imports: use \`ctx.db\`, and import tables from '../database/schema'.
 */
import { defineTask } from '@knit-framework/core/tasks'

export interface ${pascal(n)}Payload {
  note?: string
}

export default defineTask({
  name: '${taskName}',
  description: '${sentence(n.title)}.',
  // Run it on a schedule with a cron expression, e.g. every night at 03:00:
  // schedule: '0 3 * * *',
  async run(payload: ${pascal(n)}Payload, ctx) {
    ctx.log(\`attempt \${ctx.attempt}\${payload.note ? \`: \${payload.note}\` : ''}\`)
    // The return value is stored with the task; keep it JSON-serialisable.
    return { done: true }
  },
})
`
}

// ── server/channels/<name>.ts ───────────────────────────────────────────────

export function channelFile(label: string, name: string): string {
  const n = requireNames(name)
  const channel = `${label}:${n.kebab}`
  return `/**
 * The \`${channel}\` realtime channel.
 *
 *   publish('${channel}', 'updated', { id: 1 })          // server: \`@knit-framework/core/realtime\`
 *   useRealtime('${channel}', { onEvent: e => … })       // a page or component
 *
 * Channels deny by default. \`authorize\` says who may subscribe: 'public', 'authenticated',
 * 'staff', 'superuser', a permission such as '${label}.view_<model>', or a function of the context.
 */
import { defineChannel } from '@knit-framework/core/realtime'

export default defineChannel('${channel}', {
  description: '${sentence(n.title)} events',
  authorize: 'authenticated',
})
`
}

// ── commands/<name>.ts ──────────────────────────────────────────────────────

export function commandFile(name: string): string {
  const n = requireNames(name)
  return `/**
 * \`pnpm manage ${n.kebab}\`: a custom management command.
 * Every \`commands/*.ts\` in an app becomes \`pnpm manage <file name>\`. There are no auto-imports
 * here: import from \`@knit-framework/core/*\`, and write through \`useModel(table, { db })\`.
 */
import { defineManageCommand } from '@knit-framework/core/commands'
import { tablesOf } from '@knit-framework/core/models'

export default defineManageCommand({
  meta: { description: '${sentence(n.title)}' },
  args: {
    verbose: { type: 'boolean', description: 'Print more detail', default: false },
  },
  run({ args, schema, project }) {
    const tables = Object.keys(tablesOf(schema))
    console.log(\`${n.kebab}: \${project.layers.length} layer(s), \${tables.length} table(s)\`)
    if (args.verbose) console.log(tables.sort().join('\\n'))
  },
})
`
}

/** A command that reads a model: what `startapp` writes as `<app>-stats`. */
export function statsCommandFile(app: AppNames, model: ModelInfo): string {
  const { singular, plural } = modelWords(model)
  const pk = primaryKeyOf(model)
  const display = displayColumnOf(model)
  const keys = new Set(model.columns.map(c => c.key))
  const order = keys.has('createdAt') ? '-createdAt' : pk ? `-${pk.key}` : undefined
  const line = [pk ? `#\${row.${pk.key}}` : undefined, display ? `\${row.${display.key}}` : undefined].filter(Boolean).join(' ')
  return `/**
 * \`pnpm manage ${app.kebab}-stats\`: a custom management command.
 * Every \`commands/*.ts\` in an app becomes \`pnpm manage <file name>\`. There are no auto-imports
 * here: import from \`@knit-framework/core/*\`, and write through \`useModel(table, { db })\`.
 */
import { defineManageCommand } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { ${model.exportName} } from '../server/database/schema'

export default defineManageCommand({
  meta: { description: 'Show ${app.title} ${singular} counts' },
  args: {
    recent: { type: 'string', description: 'Also list this many recent ${plural}', default: '0' },
  },
  async run({ args, db }) {
    const rows = useModel(${model.exportName}, { db })
    console.log(\`${app.title} ${plural}: \${await rows.count()}\`)
    const recent = Number.parseInt(args.recent, 10) || 0
    if (recent > 0) {
      for (const row of await rows.find({ ${order ? `orderBy: ${quote(order)}, ` : ''}limit: recent })) console.log(\`  ${line || '${JSON.stringify(row)}'}\`)
    }
  },
})
`
}

// ── test/<name>.test.ts ─────────────────────────────────────────────────────

/** A factory default for one required column, or `undefined` when no safe value can be invented. */
function factoryValue(column: ModelColumn, title: string): string | undefined {
  if (column.reference) return undefined
  if (column.enumValues?.[0] !== undefined) return quote(column.enumValues[0])
  switch (column.kind) {
    case 'string': {
      const text = column.key === 'name' || column.key === 'title' ? `${title} ` : `${column.key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}-`
      // Leave room for the sequence number in short `varchar(n)` columns.
      return column.length !== undefined && column.length < text.length + 4 ? 'String(n)' : `\`${text}\${n}\``
    }
    case 'number': return 'n'
    case 'bigint': return 'BigInt(n)'
    case 'boolean': return 'false'
    case 'date': return 'new Date()'
    case 'json': return '{}'
    default: return undefined
  }
}

export function testFile(app: AppNames, model: ModelInfo): string {
  const { singular, plural } = modelWords(model)
  const schema = `${app.camel}Schema`
  const table = `${schema}.${model.exportName}`
  const title = sentence(singular)
  const required = model.columns.filter(c => c.required)
  const values = required.map(c => [c.key, factoryValue(c, title)] as const)
  const header = `/**
 * Tests for ${app.title} ${plural}: a fresh in-memory database with the project's migrations
 * applied, and a typed factory. Run with \`pnpm manage test --unit\`.
 * A new table needs its migration first: \`pnpm manage makemigrations\`.
 */
import * as coreSchema from '@knit-framework/core/schema'`
  const setup = `const schema = { ...coreSchema, ...${schema} }

let t: TestDatabase<typeof schema>
beforeAll(async () => {
  t = await createTestDatabase({ schema })
})
beforeEach(() => t.reset())
afterAll(() => t.close())
`
  if (values.some(([, value]) => value === undefined)) {
    // A required foreign key (or a column type we can't invent a value for): no factory.
    const blockers = values.filter(([, value]) => value === undefined).map(([key]) => `\`${key}\``).join(', ')
    return `${header}
import { createTestDatabase, type TestDatabase } from '@knit-framework/core/testing'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as ${schema} from '../server/database/schema'

${setup}
describe('${app.kebab} ${plural}', () => {
  // ${blockers} must be set on every row: create the rows they need first, then add a factory
  // with \`defineFactory\` from '@knit-framework/core/testing'.
  it('starts empty', async () => {
    expect(await t.db.select().from(${table})).toEqual([])
  })
})
`
  }
  const defaults = values.length
    ? `n => ({ ${values.map(([key, value]) => `${key}: ${value}`).join(', ')} })`
    : '() => ({})'
  return `${header}
import { createTestDatabase, defineFactory, type TestDatabase } from '@knit-framework/core/testing'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as ${schema} from '../server/database/schema'

${setup}
const rows = defineFactory(${table}, ${defaults})

describe('${app.kebab} ${plural}', () => {
  it('saves a row and reads it back', async () => {
    const created = await rows.create(t.db)
    expect(await t.db.select().from(${table})).toEqual([created])
  })

  it('starts every test with empty tables', async () => {
    expect(await t.db.select().from(${table})).toEqual([])
    await rows.createMany(t.db, 3)
    expect(await t.db.$count(${table})).toBe(3)
  })
})
`
}

// ── app/pages/<app>/<name>.vue ──────────────────────────────────────────────

export interface PageTemplate {
  title: string
  /** Unique `useFetch` key for the list, so two pages reading one resource don't share state. */
  key?: string
  /** Lists this model through a resource; without it the page is a plain starting point. */
  list?: {
    model: ModelInfo
    /** Slug of the resource that serves the model. */
    resource: string
    /** The resource has `searchFields`, so the page gets a search box. */
    search: boolean
  }
}

export function pageFile({ title, key, list: source }: PageTemplate): string {
  if (!source) {
    return `<script setup lang="ts">
useHead({ title: ${quote(title)} })
</script>

<template>
  <UContainer class="space-y-6 py-12">
    <h1 class="text-3xl font-bold text-highlighted">
      ${title}
    </h1>
    <p class="text-muted">
      Edit this page in your app's <code>app/pages</code> folder.
    </p>
  </UContainer>
</template>
`
  }
  const { model, resource, search } = source
  const { plural } = modelWords(model)
  const pk = primaryKeyOf(model)
  const display = displayColumnOf(model) ?? pk
  const keys = new Set(model.columns.map(c => c.key))
  const secondary = ['description', 'summary', 'body'].find(k => keys.has(k) && k !== display?.key)
  const row = pk ? 'row' : '(row, index)'
  const heading = display ? `{{ row.${display.key} }}` : `{{ row }}`
  return `<script setup lang="ts">
// Type-only: rows are typed from the table; no server code reaches the browser.
import type { ${model.exportName} } from '../../../server/database/schema'

useHead({ title: ${quote(title)} })

// Reads \`/api/r/${resource}\` (server/resources). Changing \`page\`${search ? ' or `q`' : ''} fetches again.
const PER_PAGE = 20
const { items, total, page, status${search ? ', q' : ''} } = useResource<typeof ${model.exportName}>(${quote(resource)}).list({ perPage: PER_PAGE${key ? `, key: ${quote(key)}` : ''} })
</script>

<template>
  <UContainer class="space-y-6 py-12">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-3xl font-bold text-highlighted">
        ${title}
      </h1>
${search ? '      <UInput v-model="q" icon="i-lucide-search" placeholder="Search…" />\n' : ''}    </div>

    <p v-if="status === 'pending' && !items.length" class="text-muted">
      Loading…
    </p>
    <p v-else-if="!items.length" class="text-muted">
      No ${plural} yet. Add one in the admin.
    </p>

    <UCard v-for="${row} in items" :key="${pk ? `row.${pk.key}` : 'index'}">
      <p class="font-semibold text-highlighted">
        ${heading}
      </p>
${secondary ? `      <p v-if="row.${secondary}" class="line-clamp-3 text-sm text-toned">\n        {{ row.${secondary} }}\n      </p>\n` : ''}    </UCard>

    <UPagination v-if="total > PER_PAGE" v-model:page="page" :total="total" :items-per-page="PER_PAGE" />
  </UContainer>
</template>
`
}

// ── a row-level policy, appended to server/database/schema.ts ────────────────

export interface PolicyTemplate {
  /** The table's export, e.g. `post`. */
  exportName: string
  /** App label, the permission namespace, e.g. `blog`. */
  label: string
  /** Model name without the app prefix, e.g. `post`. */
  model: string
  /** A column holding the owning user's id (a foreign key to the users table), when the model has one. */
  ownerField?: string
  /**
   * `--organization`: rows belong to an organization through this column (e.g. `organizationId`):
   * they are scoped to the active organization and new rows land in it.
   */
  organizationField?: string
}

const MODELS_IMPORT = /^import\s*\{([^}]*)\}\s*from\s*['"]@knit-framework\/core\/models['"][ \t]*;?[ \t]*$/m

/** Adds `names` to the file's `@knit-framework/core/models` import, or a new import after the last one. */
function withModelsImport(source: string, names: readonly string[]): string {
  const found = MODELS_IMPORT.exec(source)
  if (found) {
    const current = found[1]!.split(',').map(n => n.trim()).filter(Boolean)
    const missing = names.filter(n => !current.includes(n))
    if (!missing.length) return source
    const merged = [...current, ...missing].sort((a, b) => a.localeCompare(b))
    return source.replace(found[0], `import { ${merged.join(', ')} } from '@knit-framework/core/models'`)
  }
  const line = `import { ${[...names].sort((a, b) => a.localeCompare(b)).join(', ')} } from '@knit-framework/core/models'\n`
  let end = -1
  for (const m of source.matchAll(/^import\b[\s\S]*?\bfrom\s*['"][^'"]+['"][ \t]*;?[ \t]*$/gm)) end = m.index + m[0].length
  if (end < 0) return line + source
  return `${source.slice(0, end + 1)}${line}${source.slice(end + 1)}`
}

/** Whether the schema already gives this table a policy (`defineModelMeta(<export>, { … policy … })`). */
export function schemaHasPolicy(source: string, exportName: string): boolean {
  for (const m of source.matchAll(new RegExp(`defineModelMeta\\(\\s*${exportName}\\s*,`, 'g'))) {
    const rest = source.slice(m.index)
    const block = rest.slice(0, rest.search(/\n\}\)/) + 3 || undefined)
    if (/\bpolicy\s*:/.test(block)) return true
  }
  return false
}

/**
 * The schema with a row-level policy for the model appended (and the imports it needs). With an owner
 * column, owners change and delete their own rows; otherwise every rule starts commented out.
 */
export function addPolicyToSchema(source: string, t: PolicyTemplate): string {
  if (schemaHasPolicy(source, t.exportName)) throw knitError('KNIT_E2004', `\`${t.exportName}\` already has a policy in its defineModelMeta(...): edit it there.`)
  const any = `${t.label}.change_any_${t.model}`
  const org = t.organizationField
  const body = org
    ? [
        `    // Only the rows of the active organization (none without one); a new row lands in it, and`,
        `    // a row can't be created in or moved to another organization. Guide: docs/organizations.md`,
        `    scope: inActiveOrganization(${quote(org)}),`,
        `    assignOrganization: ${quote(org)},`,
        ...(t.ownerField
          ? [
              `    assignOwner: ${quote(t.ownerField)},`,
              `    // Owners change and delete their own rows; the organization's owners and admins any of its rows.`,
              `    change: [isRowOwner(${quote(t.ownerField)}), hasOrganizationRole('owner', 'admin')],`,
              `    delete: [isRowOwner(${quote(t.ownerField)}), hasOrganizationRole('owner', 'admin')],`,
            ]
          : [
              `    // Every member changes rows; the organization's owners and admins delete them.`,
              `    delete: hasOrganizationRole('owner', 'admin'),`,
            ]),
      ]
    : t.ownerField
      ? [
          `    // A new row's owner is the signed-in user who creates it.`,
          `    assignOwner: ${quote(t.ownerField)},`,
          `    // Owners change and delete their own rows. To let some users change any row, register a custom`,
          `    // permission in admin.ts (customPermissions: ['change_any_${t.model}']) and use`,
          `    // [isRowOwner(${quote(t.ownerField)}), ${quote(any)}] for both rules.`,
          `    change: isRowOwner(${quote(t.ownerField)}),`,
          `    delete: isRowOwner(${quote(t.ownerField)}),`,
          `    // Rows a user must not see at all (a scope applies to visitors of public resources too):`,
          `    // scope: ctx => ({ ${t.ownerField}: ctx.user?.id ?? '' }),`,
        ]
      : [
          `    // Rows a user may see at all, e.g. their team's (a scope applies to visitors of public resources too):`,
          `    // scope: ctx => ({ teamId: ctx.user?.teamId as number }),`,
          `    // Who may change or delete a row, checked against the stored row, e.g. its owner`,
          `    // (with \`isRowOwner\` from '@knit-framework/core/models'):`,
          `    // assignOwner: 'ownerId',`,
          `    // change: isRowOwner('ownerId'),`,
          `    // delete: isRowOwner('ownerId'),`,
          `    // A permission, 'authenticated' or a list (any one allows) work too: change: ['${any}'].`,
        ]
  const block = [
    '',
    `// Row-level policy for \`${t.exportName}\`: which rows each user may see, change and delete. The admin, resources,`,
    `// model broadcasts and \`useModel(${t.exportName}).as(actor)\` apply it; superusers bypass it. Guide: docs/permissions.md`,
    `defineModelMeta(${t.exportName}, {`,
    `  ...getModelMeta(${t.exportName}),`,
    '  policy: {',
    ...body,
    '  },',
    '})',
    '',
  ].join('\n')
  const names = ['defineModelMeta', 'getModelMeta', ...(t.ownerField ? ['isRowOwner'] : []), ...(org ? ['hasOrganizationRole', 'inActiveOrganization'] : [])]
  return `${withModelsImport(source, names).replace(/\s*$/, '\n')}${block}`
}
