import { integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core'
import { beforeAll, describe, expect, it } from 'vitest'
import { getAdminModel, registerAdminModel } from '../../server/lib/admin'
import { introspectModel } from '../../server/lib/admin/introspect'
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
      cover: 'file', // fileColumn() is detected (Django: FileField/ImageField)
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
