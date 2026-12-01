import { describe, expect, it } from 'vitest'
import { channelFile, commandFile, GENERATE_KINDS, GENERATED_PATHS, pageFile, resourceFile, taskFile, testFile } from '../../src/templates/files'
import { readFileSync } from 'node:fs'
import { LOCALES, layerFiles, layerNames, starterModel } from '../../src/templates/layer'
import type { ModelInfo } from '../../src/templates/model'

describe('layerNames', () => {
  it.each([
    ['shop', { kebab: 'shop', snake: 'shop', camel: 'shop', title: 'Shop' }],
    ['ShopOrders', { kebab: 'shop-orders', snake: 'shop_orders', camel: 'shopOrders', title: 'Shop Orders' }],
    ['shop_orders', { kebab: 'shop-orders', snake: 'shop_orders', camel: 'shopOrders', title: 'Shop Orders' }],
  ])('%s', (input, expected) => {
    expect(layerNames(input)).toEqual(expected)
  })

  it('rejects names without letters or digits', () => {
    expect(() => layerNames('---')).toThrow(/Invalid app name/)
  })
})

const DEPS = { core: 'workspace:*', drizzleOrm: '^1.0.0', nuxt: '^4.0.0' }
const MINIMAL = ['admin.ts', 'commands/shop-stats.ts', 'nuxt.config.ts', 'package.json', 'server/database/schema.ts', 'tsconfig.json']

describe('layerFiles', () => {
  const files = layerFiles(layerNames('shop'), DEPS)

  it('scaffolds a complete app', () => {
    expect(Object.keys(files).sort()).toEqual([
      'README.md',
      'admin.ts',
      'app/pages/shop/index.vue',
      'commands/shop-stats.ts',
      'i18n/locales/de.json',
      'i18n/locales/en.json',
      'i18n/locales/es.json',
      'nuxt.config.ts',
      'package.json',
      'server/database/schema.ts',
      'server/database/seed.ts',
      'server/resources/shop-items.ts',
      'test/shop.test.ts',
      'tsconfig.json',
    ])
  })

  it('writes only the essentials with minimal', () => {
    const minimal = layerFiles(layerNames('shop'), DEPS, { minimal: true })
    expect(Object.keys(minimal).sort()).toEqual(MINIMAL)
    for (const file of MINIMAL) expect(minimal[file]).toBe(files[file])
  })

  it('names files after the app', () => {
    expect(Object.keys(layerFiles(layerNames('ShopOrders'), DEPS))).toEqual(expect.arrayContaining([
      'app/pages/shop-orders/index.vue',
      'commands/shop-orders-stats.ts',
      'server/resources/shop-orders-items.ts',
      'test/shop-orders.test.ts',
    ]))
  })

  it('prepares the layer on install and pins shared dependencies', () => {
    const pkg = JSON.parse(files['package.json']!) as { scripts: Record<string, string>, dependencies: Record<string, string>, devDependencies: Record<string, string> }
    expect(pkg.scripts.postinstall).toBe('nuxt prepare')
    expect(pkg.dependencies['drizzle-orm']).toBe('^1.0.0')
    expect(pkg.devDependencies.nuxt).toBe('^4.0.0')
  })

  it('prefixes tables with the app label', () => {
    expect(files['server/database/schema.ts']).toContain('pgTable(\'shop_item\'')
  })

  it('exposes the model read-only to the public and guards writes with its permissions', () => {
    const resource = files['server/resources/shop-items.ts']!
    expect(resource).toContain('export default defineResource(shopItem, {')
    expect(resource).toContain('fields: [\'id\', \'name\', \'description\', \'createdAt\', \'updatedAt\'],')
    expect(resource).toMatch(/list: 'public',\s+retrieve: 'public',\s+create: 'shop\.add_item',\s+update: 'shop\.change_item',\s+delete: 'shop\.delete_item',/)
  })

  it('labels the model in a locale file that vue-i18n can compile', () => {
    const locale = files['i18n/locales/en.json']!
    expect(JSON.parse(locale)).toMatchObject({ knit: { groups: { shop: 'Shop' }, models: { shop_item: { label: 'Item', fields: { name: 'Name' } } } } })
    for (const code of LOCALES) {
      // `{`, `}`, `@` and `|` are message syntax; a literal one breaks the whole language.
      const messages = files[`i18n/locales/${code}.json`]!.split('\n').map(line => /: "(.*)",?$/.exec(line)?.[1] ?? '')
      expect(messages.filter(message => /[{}@|]/.test(message))).toEqual([])
    }
  })

  it('writes the same keys in every language', () => {
    const keys = (value: unknown, prefix = ''): string[] => typeof value === 'object' && value
      ? Object.entries(value).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
      : [prefix]
    const english = keys(JSON.parse(files['i18n/locales/en.json']!)).sort()
    for (const code of LOCALES) expect(keys(JSON.parse(files[`i18n/locales/${code}.json`]!)).sort()).toEqual(english)
    expect(JSON.parse(files['i18n/locales/de.json']!).knit.models.shop_item.label).toBe('Eintrag')
  })

  it('writes one locale file per language core configures', () => {
    const config = readFileSync(new URL('../../../core/nuxt.config.ts', import.meta.url), 'utf8')
    const coreLocales = [...config.matchAll(/\{ code: '([a-z-]+)'/g)].map(match => match[1])
    expect(coreLocales).toEqual([...LOCALES])
  })

  it('tests the app against its own schema merged with core\'s', () => {
    const test = files['test/shop.test.ts']!
    expect(test).toContain('import { createTestDatabase, defineFactory, type TestDatabase } from \'@knit-framework/core/testing\'')
    expect(test).toContain('const schema = { ...coreSchema, ...shopSchema }')
    expect(test).toContain('defineFactory(shopSchema.shopItem, n => ({ name: `Item ${n}` }))')
  })

  it('tells what to run in the README', () => {
    for (const command of ['pnpm manage makemigrations --name shop_initial', 'pnpm manage migrate', 'pnpm manage seed', 'pnpm manage test --unit']) {
      expect(files['README.md']).toContain(command)
    }
  })
})

describe('file templates', () => {
  const app = layerNames('shop')
  const model = starterModel(app)

  it('has a path for every kind', () => {
    expect(GENERATE_KINDS).toEqual(['resource', 'task', 'channel', 'command', 'test', 'page', 'policy'])
    expect(GENERATE_KINDS.map(kind => GENERATED_PATHS[kind](app, 'order-items'))).toEqual([
      'server/resources/order-items.ts',
      'server/tasks/order-items.ts',
      'server/channels/order-items.ts',
      'commands/order-items.ts',
      'test/order-items.test.ts',
      'app/pages/shop/order-items.vue',
      'server/database/schema.ts', // a policy edits the schema instead of creating a file
    ])
  })

  it('tasks import defineTask from core, never the Nitro auto-import', () => {
    const task = taskFile('shop', 'nightly-cleanup')
    expect(task).toContain('import { defineTask } from \'@knit-framework/core/tasks\'')
    expect(task).toContain('name: \'shop.nightly-cleanup\'')
    expect(task).toContain('export interface NightlyCleanupPayload')
    expect(task).toContain('export default defineTask({')
  })

  it('channels are exported and say who may subscribe', () => {
    const channel = channelFile('shop', 'updates')
    expect(channel).toContain('export default defineChannel(\'shop:updates\', {')
    expect(channel).toContain('authorize: \'authenticated\'')
  })

  it('commands are default-exported manage commands', () => {
    expect(commandFile('shop-report')).toContain('export default defineManageCommand({')
  })

  it('resources list every column explicitly and search text columns only', () => {
    const order: ModelInfo = {
      exportName: 'shopOrder',
      tableName: 'shop_order',
      label: 'shop',
      model: 'order',
      columns: [
        { key: 'id', kind: 'number', required: false, primary: true, reference: false },
        { key: 'customerId', kind: 'string', required: true, primary: false, reference: true },
        { key: 'status', kind: 'string', required: true, primary: false, reference: false, enumValues: ['open', 'paid'] },
        { key: 'note', kind: 'string', required: false, primary: false, reference: false },
      ],
    }
    const resource = resourceFile({ slug: 'orders', model: order })
    expect(resource).toContain('slug: \'orders\',')
    expect(resource).toContain('fields: [\'id\', \'customerId\', \'status\', \'note\'],')
    expect(resource).toContain('searchFields: [\'note\'],')
    expect(resource).toContain('ordering: [\'-id\'],')
    expect(resource).not.toContain('readonlyFields')
    expect(resource).toContain('create: \'shop.add_order\',')
    // A required foreign key: no factory can invent the parent row.
    const test = testFile(app, order)
    expect(test).not.toContain('defineFactory(')
    expect(test).toContain('`customerId` must be set on every row')
  })

  it('factories fill required columns by type', () => {
    const coupon: ModelInfo = {
      exportName: 'shopCoupon',
      tableName: 'shop_coupon',
      label: 'shop',
      model: 'coupon',
      columns: [
        { key: 'id', kind: 'number', required: false, primary: true, reference: false },
        { key: 'code', kind: 'string', required: true, primary: false, reference: false, length: 6 },
        { key: 'discountCode', kind: 'string', required: true, primary: false, reference: false },
        { key: 'percent', kind: 'number', required: true, primary: false, reference: false },
        { key: 'active', kind: 'boolean', required: true, primary: false, reference: false },
        { key: 'kind', kind: 'string', required: true, primary: false, reference: false, enumValues: ['fixed', 'percent'] },
        { key: 'expiresAt', kind: 'date', required: true, primary: false, reference: false },
      ],
    }
    expect(testFile(app, coupon)).toContain(
      'n => ({ code: String(n), discountCode: `discount-code-${n}`, percent: n, active: false, kind: \'fixed\', expiresAt: new Date() })',
    )
  })

  it('pages list a model through its resource, or start plain', () => {
    const page = pageFile({ title: 'Shop items', key: 'shop-index', list: { model, resource: 'shop-items', search: true } })
    expect(page).toContain('import type { shopItem } from \'../../../server/database/schema\'')
    expect(page).toContain('useResource<typeof shopItem>(\'shop-items\').list({ perPage: PER_PAGE, key: \'shop-index\' })')
    expect(page).toContain('<UInput v-model="q"')
    expect(pageFile({ title: 'Items', list: { model, resource: 'shop-items', search: false } })).not.toContain('v-model="q"')
    const plain = pageFile({ title: 'About' })
    expect(plain).toContain('useHead({ title: \'About\' })')
    expect(plain).not.toContain('useResource')
  })
})
