import { describe, expect, it } from 'vitest'
import { layerFiles, layerNames } from '../../src/templates/layer'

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

describe('layerFiles', () => {
  const files = layerFiles(layerNames('shop'), { core: 'workspace:*', drizzleOrm: '^1.0.0', nuxt: '^4.0.0' })

  it('scaffolds the Django-app equivalents', () => {
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['package.json', 'nuxt.config.ts', 'server/database/schema.ts', 'admin.ts', 'tsconfig.json']))
  })

  it('prepares the layer on install and pins shared dependencies', () => {
    const pkg = JSON.parse(files['package.json']!) as { scripts: Record<string, string>, dependencies: Record<string, string>, devDependencies: Record<string, string> }
    expect(pkg.scripts.postinstall).toBe('nuxt prepare')
    expect(pkg.dependencies['drizzle-orm']).toBe('^1.0.0')
    expect(pkg.devDependencies.nuxt).toBe('^4.0.0')
  })

  it('prefixes tables with the app label', () => {
    expect(files['server/database/schema.ts']).toContain("pgTable('shop_item'")
  })
})
