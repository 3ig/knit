import { addPolicyToSchema, schemaHasPolicy } from '../../src/templates/files'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assertName, assertNewFiles, NAME_RULE, parseKind, resourceInSource, writeNewFiles } from '../../src/templates/generate'

describe('generate: kinds', () => {
  it('accepts the seven kinds', () => {
    for (const kind of ['resource', 'task', 'channel', 'command', 'test', 'page', 'policy']) expect(parseKind(kind)).toBe(kind)
  })

  it('lists the kinds when it does not know one', () => {
    expect(() => parseKind('model')).toThrow('Unknown kind "model". Use one of: resource, task, channel, command, test, page, policy.')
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

describe('generate policy: the schema edit', () => {
  const schema = `import { pgTable, serial, text } from 'drizzle-orm/pg-core'
import { user } from '@knit-framework/core/schema'

export const shopOrder = pgTable('shop_order', { id: serial().primaryKey(), ownerId: text().references(() => user.id) })
`

  it('appends a policy with owner rules and adds the imports it needs', () => {
    const out = addPolicyToSchema(schema, { exportName: 'shopOrder', label: 'shop', model: 'order', ownerField: 'ownerId' })
    expect(out).toContain(`import { defineModelMeta, getModelMeta, isRowOwner } from '@knit-framework/core/models'\n`)
    expect(out.indexOf('@knit-framework/core/models')).toBeGreaterThan(out.indexOf('@knit-framework/core/schema'))
    expect(out).toContain('...getModelMeta(shopOrder),')
    expect(out).toContain(`assignOwner: 'ownerId',`)
    expect(out).toContain(`change: isRowOwner('ownerId'),`)
    expect(out).toContain(`'shop.change_any_order'`)
    expect(out.startsWith(schema.trimEnd())).toBe(false) // the import line moved the rest down
    expect(out.endsWith('})\n')).toBe(true)
  })

  it('merges into an existing models import and leaves every rule commented out without an owner', () => {
    const withImport = `import { defineModelMeta } from '@knit-framework/core/models'\n${schema}defineModelMeta(shopOrder, { label: 'Order' })\n`
    const out = addPolicyToSchema(withImport, { exportName: 'shopOrder', label: 'shop', model: 'order' })
    expect(out).toContain(`import { defineModelMeta, getModelMeta } from '@knit-framework/core/models'`)
    expect(out).not.toContain('isRowOwner }')
    expect(out).toMatch(/^ {4}\/\/ change: isRowOwner\('ownerId'\),$/m)
    expect(out.match(/@knit-framework\/core\/models/g)).toHaveLength(2) // the import, and the hint in a comment
  })

  it('scopes rows to the active organization with --organization', () => {
    const out = addPolicyToSchema(schema, { exportName: 'shopOrder', label: 'shop', model: 'order', ownerField: 'ownerId', organizationField: 'organizationId' })
    expect(out).toContain(`import { defineModelMeta, getModelMeta, hasOrganizationRole, inActiveOrganization, isRowOwner } from '@knit-framework/core/models'\n`)
    expect(out).toContain(`scope: inActiveOrganization('organizationId'),`)
    expect(out).toContain(`assignOrganization: 'organizationId',`)
    expect(out).toContain(`change: [isRowOwner('ownerId'), hasOrganizationRole('owner', 'admin')],`)
    const withoutOwner = addPolicyToSchema(schema, { exportName: 'shopOrder', label: 'shop', model: 'order', organizationField: 'orgId' })
    expect(withoutOwner).toContain(`scope: inActiveOrganization('orgId'),`)
    expect(withoutOwner).toContain(`delete: hasOrganizationRole('owner', 'admin'),`)
    expect(withoutOwner).not.toContain('isRowOwner')
  })

  it('refuses a model that already has a policy', () => {
    const has = `${schema}defineModelMeta(shopOrder, {\n  policy: { change: 'authenticated' },\n})\n`
    expect(schemaHasPolicy(has, 'shopOrder')).toBe(true)
    expect(schemaHasPolicy(has, 'shopItem')).toBe(false)
    expect(() => addPolicyToSchema(has, { exportName: 'shopOrder', label: 'shop', model: 'order' })).toThrow(/already has a policy/)
  })
})
