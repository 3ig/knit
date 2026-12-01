import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assertName, assertNewFiles, NAME_RULE, parseKind, resourceInSource, writeNewFiles } from '../../src/templates/generate'

describe('generate: kinds', () => {
  it('accepts the six kinds', () => {
    for (const kind of ['resource', 'task', 'channel', 'command', 'test', 'page']) expect(parseKind(kind)).toBe(kind)
  })

  it('lists the kinds when it does not know one', () => {
    expect(() => parseKind('model')).toThrow('Unknown kind "model". Use one of: resource, task, channel, command, test, page.')
  })
})

describe('generate: names', () => {
  it.each(['orders', 'order-items', 'v2', 'a', 'sync-2-crm'])('accepts %s', (name) => {
    expect(assertName('task name', name)).toBe(name)
  })

  it.each(['', 'Orders', 'orderItems', 'order_items', '2fast', '-orders', 'orders-', 'order--items', 'order items', '../admin', 'orders.ts', 'a/b'])('rejects %j and states the rule', (name) => {
    expect(() => assertName('task name', name)).toThrow(`Invalid task name "${name}": use ${NAME_RULE}.`)
  })
})

describe('generate: writing files', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'knit-generate-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('creates missing folders', () => {
    expect(writeNewFiles(dir, { 'server/tasks/cleanup.ts': 'export {}\n' })).toEqual(['server/tasks/cleanup.ts'])
    expect(readFileSync(join(dir, 'server/tasks/cleanup.ts'), 'utf8')).toBe('export {}\n')
  })

  it('refuses to overwrite and leaves the file alone', () => {
    mkdirSync(join(dir, 'server/tasks'), { recursive: true })
    writeFileSync(join(dir, 'server/tasks/cleanup.ts'), 'mine')
    expect(() => assertNewFiles(dir, ['server/tasks/cleanup.ts'])).toThrow(/cleanup\.ts already exists\. Not overwriting/)
    expect(() => writeNewFiles(dir, { 'server/tasks/cleanup.ts': 'generated' })).toThrow(/already exists/)
    expect(readFileSync(join(dir, 'server/tasks/cleanup.ts'), 'utf8')).toBe('mine')
  })

  it('writes nothing when one of several files exists', () => {
    writeFileSync(join(dir, 'b.ts'), 'mine')
    expect(() => writeNewFiles(dir, { 'a.ts': 'new', 'b.ts': 'new' })).toThrow(/b\.ts already exists/)
    expect(existsSync(join(dir, 'a.ts'))).toBe(false)
  })
})

describe('generate: finding a model\'s resource', () => {
  it('reads the slug and whether the resource is searchable', () => {
    const source = 'export default defineResource(shopItem, {\n  slug: \'shop-items\',\n  searchFields: [\'name\'],\n})\n'
    expect(resourceInSource(source, 'shopItem', 'shop_item')).toEqual({ slug: 'shop-items', search: true })
  })

  it('falls back to the table name, the default slug', () => {
    expect(resourceInSource('export default defineResource(shopItem, { permissions: {} })', 'shopItem', 'shop_item')).toEqual({ slug: 'shop_item', search: false })
  })

  it('ignores resources of other tables', () => {
    expect(resourceInSource('export default defineResource(shopItemTag, {})', 'shopItem', 'shop_item')).toBeUndefined()
  })
})
