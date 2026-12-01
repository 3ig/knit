import { boolean, pgTable, serial, varchar } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { adminConfigProblems } from '../../server/lib/admin/checks'
import { errorHint, isMissingTableError } from '../../server/lib/logger/hints'

describe('error hints', () => {
  it('explains a relational query without relations()', () => {
    expect(errorHint(new TypeError('Cannot read properties of undefined (reading \'referencedTable\')'))).toMatch(/relations\(table/)
  })

  it('looks through Drizzle\'s "Failed query" wrapper for a missing table', () => {
    const error = new Error('Failed query: select count(*) from "shop_item"', { cause: new Error('relation "shop_item" does not exist') })
    expect(isMissingTableError(error)).toBe(true)
    expect(errorHint(error)).toMatch(/Table "shop_item" does not exist yet\. Run `pnpm manage makemigrations`/)
  })

  it('explains a missing column', () => {
    expect(errorHint(new Error('column "in_stock" of relation "shop_product" does not exist'))).toMatch(/Column "in_stock"/)
  })

  it('stays quiet for unknown errors', () => {
    expect(errorHint(new Error('boom'))).toBeUndefined()
    expect(isMissingTableError(new Error('boom'))).toBe(false)
  })
})

describe('adminConfigProblems', () => {
  const product = pgTable('shop_product', {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 200 }).notNull(),
    inStock: boolean('in_stock').notNull(),
  })

  it('accepts valid field names', () => {
    expect(adminConfigProblems(product, { listDisplay: ['name', 'inStock'], ordering: ['-name'], help: { name: 'x' } })).toEqual([])
  })

  it('reports unknown fields with a suggestion', () => {
    const problems = adminConfigProblems(product, {
      listDisplay: ['name', 'in_stock'] as never,
      ordering: ['-nmae'] as never,
      prepopulatedFields: { name: 'title' } as never,
      fieldsets: [{ title: 'Main', fields: ['price'] as never }],
    })
    expect(problems).toEqual([
      'listDisplay: unknown field "in_stock" (did you mean "inStock"?)',
      'prepopulatedFields: unknown field "title"',
      'ordering: unknown field "nmae"',
      'fieldsets[0].fields: unknown field "price"',
    ])
  })
})
