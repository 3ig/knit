import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { pgTable, serial } from 'drizzle-orm/pg-core'
import {
  discoverLayerAdmins,
  discoverLayerSchemas,
  layerAppLabels,
  renderAdminBarrel,
  renderAppsModule,
  renderLabelUnion,
  renderSchemaBarrel,
  toAppLabel,
  type LayerLike,
} from '../../kernel/discover'
import { checkLayerSchemas, layerSchemaProblems } from '../../kernel/schema-check'
import { getAppLabels, modelIdentity, modelPermission, setAppLabels } from '../../shared/auth'

function makeLayer(root: string, name: string, files: { schema?: boolean, admin?: boolean }, app?: string | string[]): LayerLike {
  const dir = join(root, name)
  mkdirSync(join(dir, 'server/database'), { recursive: true })
  if (files.schema) writeFileSync(join(dir, 'server/database/schema.ts'), 'export const x = 1\n')
  if (files.admin) writeFileSync(join(dir, 'admin.ts'), '\n')
  return { cwd: dir, config: { rootDir: dir, name, ...(app ? { knit: { app } } : {}) } }
}

describe('discoverLayerSchemas', () => {
  const root = mkdtempSync(join(tmpdir(), 'knit-discover-'))
  // Nuxt order: [app, ...extends]
  const app = makeLayer(root, 'web', { schema: true })
  const core = makeLayer(root, 'core', { schema: true, admin: true })
  const blog = makeLayer(root, 'blog', { schema: true, admin: true })
  const empty = makeLayer(root, 'empty', {})

  it('orders layers in install order: extends first, the app last, skipping layers without a schema', () => {
    const found = discoverLayerSchemas([app, core, blog, empty])
    expect(found.map(s => s.layer)).toEqual(['core', 'blog', 'web'])
    expect(found[0]!.schemaPath).toBe(join(root, 'core/server/database/schema.ts'))
  })

  it('dedupes layers that resolve to the same schema file', () => {
    expect(discoverLayerSchemas([app, core, core]).map(s => s.layer)).toEqual(['core', 'web'])
  })

  it('finds root-level admin.ts files', () => {
    expect(discoverLayerAdmins([app, core, blog]).map(a => a.layer)).toEqual(['core', 'blog'])
  })

  it('gives each layer app labels: knit.app, else its name in snake_case', () => {
    const shop = makeLayer(root, 'shop-orders', { schema: true })
    const auth = makeLayer(root, 'auth-core', { schema: true }, ['auth', 'admin'])
    expect(discoverLayerSchemas([app, auth, shop]).map(s => s.apps)).toEqual([['auth', 'admin'], ['shop_orders'], ['web']])
  })

  it('rejects an app label used by two layers', () => {
    const a = makeLayer(root, 'one', { schema: true }, 'shop')
    const b = makeLayer(root, 'two', { schema: true }, 'shop')
    expect(() => discoverLayerSchemas([app, a, b])).toThrow(/App label "shop" is used by layers "one" and "two"/)
  })
})

describe('app labels', () => {
  it('derives labels from layer names', () => {
    expect(toAppLabel('example-blog')).toBe('example_blog')
    expect(toAppLabel('@acme/shopOrders')).toBe('shop_orders')
  })

  it('rejects invalid configured labels', () => {
    expect(() => layerAppLabels({ cwd: '/x', config: { name: 'x', knit: { app: 'Shop-1' } } })).toThrow(/invalid app label "Shop-1"/)
  })

  it('reads $meta.name before the directory name', () => {
    expect(layerAppLabels({ cwd: '/tmp/some-dir', config: {}, meta: { name: 'blog' } })).toEqual(['blog'])
  })

  it('modelIdentity uses the longest registered label', () => {
    const before = getAppLabels()
    try {
      setAppLabels(['shop', 'shop_orders'])
      expect(modelIdentity('shop_orders_line_item')).toEqual({ app: 'shop_orders', model: 'line_item' })
      expect(modelIdentity('shop_product')).toEqual({ app: 'shop', model: 'product' })
      expect(modelPermission('shop_orders_line_item', 'change')).toBe('shop_orders.change_line_item')
      // Unregistered prefixes keep the old rule.
      expect(modelIdentity('blog_post')).toEqual({ app: 'blog', model: 'post' })
    }
    finally {
      setAppLabels(before)
    }
  })
})

describe('checkLayerSchemas', () => {
  const corePost = pgTable('auth_user', { id: serial('id').primaryKey() })
  const blogPost = pgTable('blog_post', { id: serial('id').primaryKey() })

  it('accepts a clean schema, including re-exported tables, and registers the labels', () => {
    const before = getAppLabels()
    try {
      const schema = { user: corePost, post: blogPost }
      const layers = [
        { layer: 'core', apps: ['auth'], module: { user: corePost } },
        { layer: 'blog', apps: ['blog'], module: { post: blogPost, user: corePost } },
      ]
      expect(checkLayerSchemas(layers, schema)).toBe(schema)
      expect(getAppLabels()).toEqual(['auth', 'blog'])
    }
    finally {
      setAppLabels(before)
    }
  })

  it('reports clashing export names and SQL table names', () => {
    const otherPost = pgTable('blog_post', { id: serial('id').primaryKey() })
    const problems = layerSchemaProblems([
      { layer: 'blog', apps: ['blog'], module: { post: blogPost } },
      { layer: 'news', apps: ['blog'], module: { post: otherPost } },
    ])
    expect(problems.join('\n')).toMatch(/"post" is exported by both layer "blog" and layer "news"/)
    expect(problems.join('\n')).toMatch(/Table "blog_post" is defined twice/)
  })

  it('requires every table to start with its layer\'s app label', () => {
    const lineItem = pgTable('line_item', { id: serial('id').primaryKey() })
    expect(() => checkLayerSchemas([{ layer: 'shop', apps: ['shop'], module: { lineItem } }], {}))
      .toThrow(/Table "line_item" \(layer "shop"\) must be named "shop_<model>"/)
  })
})

describe('generated barrels', () => {
  const schemas = [
    { layer: 'core', identifier: 'layer_0_core', rootDir: '/c', schemaPath: '/c/server/database/schema.ts', apps: ['auth', 'admin'] },
    { layer: 'example-blog', identifier: 'layer_1_example_blog', rootDir: '/b', schemaPath: '/b/server/database/schema.ts', apps: ['blog'] },
  ]
  const paths = { apps: '/build/knit/apps.ts', schemaCheck: '/c/kernel/schema-check.ts' }

  it('merges every layer schema and strips the .ts extension', () => {
    const code = renderSchemaBarrel(schemas, paths)
    expect(code).toContain('export * from "/c/server/database/schema"')
    expect(code).toContain('"example-blog": layer_1_example_blog,')
    expect(code).toContain('...layer_1_example_blog,')
    expect(code).toContain('{ layer: "example-blog", apps: ["blog"], module: layer_1_example_blog },')
  })

  it('registers app labels before any admin.ts is imported', () => {
    const code = renderAdminBarrel([{ layer: 'core', rootDir: '/c', adminPath: '/c/admin.ts' }], paths.apps)
    expect(code.indexOf('"/build/knit/apps"')).toBeGreaterThan(-1)
    expect(code.indexOf('"/build/knit/apps"')).toBeLessThan(code.indexOf('"/c/admin"'))
    expect(renderAppsModule(['auth', 'blog'], '/c/shared/auth.ts')).toContain('setAppLabels(appLabels)')
  })

  it('renders the app labels as a type union for Knit.AppLabel', () => {
    expect(renderLabelUnion(['auth', 'blog', 'auth'])).toBe('"auth" | "blog"')
    // No labels: a permissive `string`, never `never`.
    expect(renderLabelUnion([])).toBe('string')
  })

  // Regression: `nuxt build` puts the build dir under node_modules/.cache where Nitro
  // does not transpile TypeScript, so barrels must be plain JavaScript.
  it('emits plain JavaScript (no TypeScript-only syntax)', () => {
    for (const code of [
      renderSchemaBarrel(schemas, paths),
      renderAdminBarrel([{ layer: 'core', rootDir: '/c', adminPath: '/c/admin.ts' }], paths.apps),
      renderAppsModule(['auth'], '/c/shared/auth.ts'),
    ]) {
      expect(code).not.toMatch(/\bas const\b|:\s*(string|number)\b|\binterface\b/)
      expect(() => new Function(code.replace(/^\s*(import|export \* from)\s.*$/gm, '').replace(/^export /gm, ''))).not.toThrow()
    }
  })
})
