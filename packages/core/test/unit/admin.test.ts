import { integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core'
import { beforeAll, describe, expect, it } from 'vitest'
import { getAdminModel, registerAdminModel } from '../../server/lib/admin'
import { introspectModel } from '../../server/lib/admin/introspect'
import { defineModelMeta } from '../../server/lib/models'
import { adminSchemas } from '../../server/lib/admin/validation'
import { blogSchema, coreSchema } from './fixtures'

beforeAll(() => {
  registerAdminModel(coreSchema.user, { slug: 'users', permissions: { create: false } })
  registerAdminModel(blogSchema.category, { displayField: 'name' })
  registerAdminModel(blogSchema.post, { readonlyFields: ['createdAt', 'updatedAt'], help: { body: 'Markdown' } })
})

describe('registerAdminModel', () => {
  it('derives slug, labels and group from the table name', () => {
    const post = getAdminModel('blog_post')!
    expect(post.config.label).toBe('Post')
    expect(post.config.labelPlural).toBe('Posts')
    expect(post.config.group).toBe('Blog')
  })

  it('rejects a slug reused by a different table', () => {
    expect(() => registerAdminModel(blogSchema.category, { slug: 'blog_post' })).toThrow(/already registered/)
  })
})

describe('introspectModel', () => {
  it('maps column types to widgets and resolves registered relations', () => {
    const { meta } = introspectModel(getAdminModel('blog_post')!)
    const widget = Object.fromEntries(meta.fields.map(f => [f.key, f.widget]))
    expect(widget).toMatchObject({
      id: 'number',
      title: 'text',
      body: 'textarea',
      published: 'boolean',
      publishedAt: 'datetime',
      categoryId: 'relation',
      authorId: 'relation',
      cover: 'file', // fileColumn() is detected
    })
    const category = meta.fields.find(f => f.key === 'categoryId')!
    expect(category.relation).toMatchObject({ model: 'blog_category', table: 'blog_category' })
    expect(category.label).toBe('Category')
    expect(meta.fields.find(f => f.key === 'authorId')!.relation?.model).toBe('users')
  })

  it('marks serial PKs and configured fields read-only, and computes required', () => {
    const { meta, writableKeys } = introspectModel(getAdminModel('blog_post')!)
    const field = (k: string) => meta.fields.find(f => f.key === k)!
    expect(field('id').readonly).toBe(true)
    expect(field('createdAt').readonly).toBe(true)
    expect(field('title').required).toBe(true)
    expect(field('body').required).toBe(false) // has a default
    expect(field('body').help).toBe('Markdown')
    expect(writableKeys).not.toContain('id')
    expect(writableKeys).toContain('title')
  })

  it('carries permissions and a sensible display field', () => {
    const users = introspectModel(getAdminModel('users')!).meta
    expect(users.permissions).toEqual({ create: false, update: true, delete: true })
    expect(users.displayField).toBe('name')
    expect(introspectModel(getAdminModel('blog_category')!).meta.displayField).toBe('name')
  })

  it('takes labels, ordering and search fields from the model meta', () => {
    const gadget = pgTable('shop_gadget', { id: integer('id').primaryKey(), name: text('name').notNull(), sku: text('sku').notNull(), note: text('note') })
    // Registered before the meta is defined: a layer's admin.ts may load first.
    registerAdminModel(gadget, { exclude: ['note'] })
    defineModelMeta(gadget, { verboseName: 'gizmo', verboseNamePlural: 'gizmos and gadgets', ordering: ['name', '-note'], searchFields: ['name', 'note'] })
    const meta = introspectModel(getAdminModel('shop_gadget')!).meta
    expect(meta.label).toBe('Gizmo')
    expect(meta.labelPlural).toBe('Gizmos and gadgets')
    // Fields the admin hides are left out of both.
    expect(meta.ordering).toEqual(['name'])
    expect(meta.searchFields).toEqual(['name'])
  })

  it('lets the admin config win over the model meta', () => {
    const widget = pgTable('shop_widget', { id: integer('id').primaryKey(), name: text('name').notNull(), sku: text('sku').notNull() })
    defineModelMeta(widget, { verboseName: 'widget', ordering: ['name'], searchFields: ['name'] })
    registerAdminModel(widget, { label: 'Part', ordering: ['-sku'], searchFields: [] })
    const meta = introspectModel(getAdminModel('shop_widget')!).meta
    expect(meta.label).toBe('Part')
    expect(meta.labelPlural).toBe('Parts')
    expect(meta.ordering).toEqual(['-sku'])
    expect(meta.searchFields).toEqual([])
  })

  it('refuses model search fields and ordering that are not columns', () => {
    const thing = pgTable('shop_thing', { id: integer('id').primaryKey(), name: text('name') })
    expect(() => defineModelMeta(thing, { searchFields: ['nope' as 'name'] })).toThrow(/searchFields of .* names "nope"/)
    expect(() => defineModelMeta(thing, { ordering: ['-nope' as 'name'] })).toThrow(/ordering of .* names "nope"/)
  })

  it('requires a single-column primary key', () => {
    const pair = pgTable('test_pair', { a: integer('a').notNull(), b: text('b').notNull() }, t => [primaryKey({ columns: [t.a, t.b] })])
    registerAdminModel(pair)
    expect(() => introspectModel(getAdminModel('test_pair')!)).toThrow(/single-column primary key/)
  })
})

describe('adminSchemas (drizzle-zod)', () => {
  const model = () => getAdminModel('blog_post')!
  const schemas = () => adminSchemas(model().table, introspectModel(model()))

  it('coerces ISO dates and strips read-only fields', () => {
    const parsed = schemas().insert.parse({
      title: 'Hello',
      slug: 'hello',
      publishedAt: '2026-01-02T03:04:05.000Z',
      id: 999,
      createdAt: '1999-01-01T00:00:00Z',
    })
    expect(parsed.publishedAt).toBeInstanceOf(Date)
    expect(parsed).not.toHaveProperty('id')
    expect(parsed).not.toHaveProperty('createdAt')
  })

  it('reports missing required fields by path', () => {
    const result = schemas().insert.safeParse({ body: 'x' })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map(i => i.path.join('.'))).toEqual(expect.arrayContaining(['title', 'slug']))
  })

  it('allows partial updates', () => {
    expect(schemas().update.parse({ title: 'Renamed' })).toEqual({ title: 'Renamed' })
  })
})
