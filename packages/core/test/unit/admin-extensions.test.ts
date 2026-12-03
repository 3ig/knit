/**
 * Admin extension points: custom pages, dashboard cards, custom widgets, computed list columns and
 * edit-page panels (registry, checks and the metadata the UI receives), and `app/admin/` discovery.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { eq } from 'drizzle-orm'
import { boolean, pgTable, serial, text, varchar } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminComponentNameFromFile, componentsAdminDirNames, discoverAdminComponents, type LayerLike } from '../../kernel/discover'
import {
  adminComponentClashes,
  adminComponentReferences,
  adminConfigProblems,
  adminPageProblems,
  getAdminModel,
  getAdminPages,
  getDashboardCard,
  getDashboardCards,
  missingAdminComponents,
  registerAdminModel,
  registerAdminPage,
  registerDashboardCard,
  reservedAdminComponentReferences,
  type AdminModelConfig,
  type AdminRequestContext,
} from '../../server/lib/admin'
import { introspectModel, type ManyToManyRuntime } from '../../server/lib/admin/introspect'
import { computeAdminColumns } from '../../server/lib/admin/registry'
import { applyRelated } from '../../server/lib/admin/related'
import { invitation, member, organization, user } from '../../server/database/schema'
import { setModelDatabase, useModel, ValidationError } from '../../server/lib/models'
import { LastOwnerError, organizationRoleProblem } from '../../server/lib/organizations'
import { adminComponentName } from '../../shared/admin'
import { createTestDatabase, type TestDatabase } from '../../testing'
import '../../admin'
import { blogSchema, schema } from './fixtures'

const widget = pgTable('ext_widget', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  color: varchar('color', { length: 7 }),
  notes: text('notes'),
  active: boolean('active').notNull().default(true),
})

const extConfig: AdminModelConfig<typeof widget> = {
  slug: 'ext-widgets',
  listDisplay: [
    'name',
    { name: 'initial', label: 'First letter', value: row => row.name.charAt(0) },
    { name: 'badge', value: async row => ({ active: row.active }), component: 'ActiveBadge' },
    'color',
  ],
  widgets: { color: { component: 'ColorPicker', props: { swatches: 8 } }, notes: { component: 'NotesInput', cell: false } },
  panels: [{ component: 'WidgetPreview', title: 'Preview' }, { component: 'WidgetUsage', position: 'below', props: { limit: 3 } }],
}

describe('adminComponentName', () => {
  it('prefixes Admin unless the name already has it', () => {
    expect(adminComponentName('ColorPicker')).toBe('AdminColorPicker')
    expect(adminComponentName('colorPicker')).toBe('AdminColorPicker')
    expect(adminComponentName('AdminStats')).toBe('AdminStats')
    // "Administration" is not the prefix.
    expect(adminComponentName('Administration')).toBe('AdminAdministration')
  })
})

describe('registerAdminPage', () => {
  it('normalises the path, fills defaults and sorts by order', () => {
    registerAdminPage({ path: '/admin/ext-reports/', label: 'Reports', group: 'Ext', order: 5 })
    registerAdminPage({ path: 'ext-overview', label: 'Overview', icon: 'i-lucide-eye', group: 'Ext', permission: 'ext.view_widget' })
    const pages = getAdminPages().filter(p => p.group === 'Ext')
    expect(pages.map(p => p.path)).toEqual(['ext-overview', 'ext-reports'])
    expect(pages[1]).toMatchObject({ icon: 'i-lucide-file', order: 5 })
    expect(pages[0]!.permission).toBe('ext.view_widget')
  })

  it('replaces a page registered again under the same path', () => {
    registerAdminPage({ path: 'ext-overview', label: 'Overview again', group: 'Ext' })
    expect(getAdminPages().filter(p => p.path === 'ext-overview').map(p => p.label)).toEqual(['Overview again'])
  })

  it('rejects paths that are not URL segments, and the public admin pages', () => {
    expect(() => registerAdminPage({ path: 'my page', label: 'x', group: 'Ext' })).toThrow(/KNIT_E1405|not valid/)
    expect(() => registerAdminPage({ path: '../etc', label: 'x', group: 'Ext' })).toThrow(/not valid/)
    expect(() => registerAdminPage({ path: 'login', label: 'x', group: 'Ext' })).toThrow(/not valid/)
    expect(() => registerAdminPage({ path: '', label: 'x', group: 'Ext' })).toThrow(/not valid/)
  })

  it('reports a page whose path starts with a model slug', () => {
    registerAdminModel(widget, extConfig)
    const model = getAdminModel('ext-widgets')!
    const page = registerAdminPage({ path: 'ext-widgets/stats', label: 'Stats', group: 'Ext' })
    expect(adminPageProblems([page], [model])).toEqual([expect.stringMatching(/starts with the model slug "ext-widgets"/)])
    expect(adminPageProblems(getAdminPages().filter(p => p.path === 'ext-reports'), [model])).toEqual([])
  })
})

describe('registerDashboardCard', () => {
  it('fills size and order, and sorts cards by order then registration', () => {
    registerDashboardCard({ name: 'ext-b', component: 'B', order: 1 })
    registerDashboardCard({ name: 'ext-a', component: 'A', size: 'lg', data: () => ({ n: 1 }) })
    const cards = getDashboardCards().filter(c => c.name.startsWith('ext-'))
    expect(cards.map(c => [c.name, c.size, c.order])).toEqual([['ext-a', 'lg', 0], ['ext-b', 'sm', 1]])
    expect(getDashboardCard('ext-a')?.data).toBeTypeOf('function')
    expect(getDashboardCard('nope')).toBeUndefined()
  })

  it('rejects names that cannot be a URL segment', () => {
    expect(() => registerDashboardCard({ name: 'ext stats', component: 'X' })).toThrow(/must match/)
  })
})

describe('admin metadata for extensions', () => {
  registerAdminModel(widget, extConfig)
  const info = introspectModel(getAdminModel('ext-widgets')!)

  it('lists computed columns among listDisplay, in order, with labels and components', () => {
    expect(info.meta.listDisplay).toEqual(['name', 'initial', 'badge', 'color'])
    expect(info.meta.computedColumns).toEqual([
      { name: 'initial', label: 'First letter', component: undefined },
      { name: 'badge', label: 'Badge', component: { name: 'ActiveBadge' } },
    ])
    expect(info.computedColumns.map(c => c.name)).toEqual(['initial', 'badge'])
  })

  it('keeps the inferred widget and adds the custom component (and its cell)', () => {
    const color = info.meta.fields.find(f => f.key === 'color')!
    expect(color.widget).toBe('text')
    expect(color.component).toEqual({ name: 'ColorPicker', props: { swatches: 8 } })
    expect(color.cellComponent).toEqual({ name: 'ColorPicker', props: { swatches: 8 } })
    const notes = info.meta.fields.find(f => f.key === 'notes')!
    expect(notes.widget).toBe('textarea')
    expect(notes.component).toEqual({ name: 'NotesInput' })
    expect(notes.cellComponent).toBeUndefined()
    expect(info.meta.fields.find(f => f.key === 'name')!.component).toBeUndefined()
  })

  it('carries panels with their position (sidebar by default)', () => {
    expect(info.meta.panels).toEqual([
      { component: { name: 'WidgetPreview' }, position: 'sidebar', title: 'Preview' },
      { component: { name: 'WidgetUsage', props: { limit: 3 } }, position: 'below', title: undefined },
    ])
  })

  it('serialises to JSON without the value functions', () => {
    const json = JSON.parse(JSON.stringify(info.meta)) as Record<string, unknown>
    expect(JSON.stringify(json)).not.toContain('function')
    expect(json['computedColumns']).toEqual([{ name: 'initial', label: 'First letter' }, { name: 'badge', label: 'Badge', component: { name: 'ActiveBadge' } }])
  })
})

describe('adminConfigProblems for extensions', () => {
  it('accepts a valid configuration', () => {
    expect(adminConfigProblems(widget, extConfig)).toEqual([])
  })

  it('refuses computed columns where only fields work, and bad computed columns', () => {
    const problems = adminConfigProblems(widget, {
      listDisplay: [
        'name',
        { name: 'initial', value: () => 1 },
        { name: 'name', value: () => 2 },
        { name: 'two words', value: () => 3 },
        { name: 'initial', value: () => 4 },
        { name: 'noValue' } as never,
      ],
      listEditable: ['initial'] as never,
      ordering: ['-initial'] as never,
    })
    expect(problems).toEqual([
      'listEditable: "initial" is a computed column, which can\'t be edited in place',
      'ordering: "initial" is a computed column, which can\'t be sorted',
      'listDisplay: computed column "name" has the name of a field; give it another name',
      'listDisplay: computed column name "two words" must be letters, digits and _',
      'listDisplay: computed column "initial" is listed twice',
      'listDisplay: computed column "noValue" needs a value(row, context) function',
    ])
  })

  it('validates widgets and panels', () => {
    const problems = adminConfigProblems(widget, {
      widgets: { name: 'colour' as never, color: { component: '' }, notes: { component: 'X', cell: 3 as never } },
      panels: [{ component: 'P', position: 'top' as never }, { title: 'No component' } as never],
    })
    expect(problems).toEqual([
      expect.stringMatching(/^widgets\.name: unknown widget "colour"/),
      'widgets.color: a custom widget needs a component name, e.g. { component: \'ColorPicker\' }',
      'widgets.notes: cell must be a component name or false',
      'panels[0]: position must be "sidebar" or "below"',
      'panels[1]: needs a component name',
    ])
  })
})

describe('missing admin components', () => {
  it('reports widgets, cells, computed columns, panels and cards whose component no layer provides', () => {
    registerAdminModel(widget, { ...extConfig, widgets: { color: { component: 'ColorPicker', cell: 'ColorSwatch' } } })
    const model = getAdminModel('ext-widgets')!
    const refs = adminComponentReferences([model], [registerDashboardCard({ name: 'ext-card', component: 'AdminExtCard' })])
    expect(refs.map(r => r.component)).toEqual(['ColorPicker', 'ColorSwatch', 'ActiveBadge', 'WidgetPreview', 'WidgetUsage', 'AdminExtCard'])
    const missing = missingAdminComponents(refs, ['AdminColorPicker', 'AdminActiveBadge', 'AdminWidgetPreview', 'AdminWidgetUsage'])
    expect(missing).toEqual([
      'Admin "ext-widgets" widgets.color.cell: component "ColorSwatch" not found (expected app/admin/ColorSwatch.vue in a layer, registered as <AdminColorSwatch>)',
      'Dashboard card "ext-card": component "AdminExtCard" not found (expected app/admin/ExtCard.vue in a layer, registered as <AdminExtCard>)',
    ])
  })
})

describe('app/admin component discovery', () => {
  it('names components as Nuxt registers them with the Admin prefix', () => {
    expect(adminComponentNameFromFile('WordCountCard.vue')).toBe('AdminWordCountCard')
    expect(adminComponentNameFromFile('word-count-card.vue')).toBe('AdminWordCountCard')
    expect(adminComponentNameFromFile('AdminStats.vue')).toBe('AdminStats')
    expect(adminComponentNameFromFile('cards/Stats.vue')).toBe('AdminCardsStats')
    expect(adminComponentNameFromFile('cards/CardsStats.vue')).toBe('AdminCardsStats')
  })

  it('finds every layer\'s app/admin/*.vue, and the names app/components/admin/ takes', () => {
    const root = mkdtempSync(join(tmpdir(), 'knit-admin-components-'))
    const layer = (name: string, files: string[]): LayerLike => {
      const dir = join(root, name)
      for (const file of files) {
        mkdirSync(join(dir, file, '..'), { recursive: true })
        writeFileSync(join(dir, file), '<template><div /></template>\n')
      }
      return { cwd: dir, config: { rootDir: dir }, meta: { name } }
    }
    const core = layer('core', ['app/components/admin/CellValue.vue'])
    const blog = layer('blog', ['app/admin/StatsCard.vue', 'app/admin/cards/Top.vue', 'app/admin/notes.txt', 'app/admin/CellValue.vue'])
    const found = discoverAdminComponents([core, blog, blog])
    expect(found.map(c => [c.layer, c.name]).sort()).toEqual([['blog', 'AdminCardsTop'], ['blog', 'AdminCellValue'], ['blog', 'AdminStatsCard']])
    expect(componentsAdminDirNames([core, blog])).toEqual(['AdminCellValue'])
  })
})

describe('admin components that clash with the admin\'s own', () => {
  const taken = ['AdminExtension', 'AdminNavbar', 'AdminCellValue']

  it('reports an app/admin/ file registered under the name of one of the admin\'s components', () => {
    const problems = adminComponentClashes([
      { name: 'AdminStatsCard', path: 'layers/blog/app/admin/StatsCard.vue' },
      { name: 'AdminNavbar', path: 'layers/blog/app/admin/Navbar.vue' },
      { name: 'AdminExtension', path: 'layers/blog/app/admin/Extension.vue' },
    ], taken)
    expect(problems).toEqual([
      expect.stringMatching(/^layers\/blog\/app\/admin\/Navbar\.vue is registered as <AdminNavbar>, the name of one of the admin's own components \(app\/components\/admin\/Navbar\.vue\)/),
      expect.stringMatching(/^layers\/blog\/app\/admin\/Extension\.vue is registered as <AdminExtension>/),
    ])
  })

  it('reports a widget, column, panel or card component named Extension (or after another admin component)', () => {
    registerAdminModel(widget, { ...extConfig, widgets: { color: { component: 'Extension', cell: false } }, panels: [{ component: 'AdminExtension' }, { component: 'Navbar' }, { component: 'WidgetPreview' }] })
    const refs = adminComponentReferences([getAdminModel('ext-widgets')!], [registerDashboardCard({ name: 'ext-self', component: 'Extension' })])
    // `Extension` is reported even when the list of taken names is not known.
    expect(reservedAdminComponentReferences(refs, [])).toEqual([
      expect.stringMatching(/^Admin "ext-widgets" widgets\.color: component "Extension" is <AdminExtension>, the component that renders extensions \(it would render itself\)/),
      expect.stringMatching(/^Admin "ext-widgets" panels\[0\]: component "AdminExtension" is <AdminExtension>/),
      expect.stringMatching(/^Dashboard card "ext-self": component "Extension" is <AdminExtension>/),
    ])
    expect(reservedAdminComponentReferences(refs, taken)).toContainEqual(expect.stringMatching(/^Admin "ext-widgets" panels\[1\]: component "Navbar" is <AdminNavbar>, one of the admin's own components/))
    registerAdminModel(widget, extConfig)
  })
})

describe('choices', () => {
  it('turns a text field into a select with the given values, in forms and filters', () => {
    registerAdminModel(widget, { slug: 'ext-choices', choices: { color: ['red', 'green'] }, listFilter: ['color'] })
    const { meta } = introspectModel(getAdminModel('ext-choices')!)
    expect(meta.fields.find(f => f.key === 'color')).toMatchObject({ widget: 'select', enumValues: ['red', 'green'] })
    expect(meta.fields.find(f => f.key === 'name')).toMatchObject({ widget: 'text', enumValues: undefined })
    expect(meta.listFilter[0]).toMatchObject({ field: 'color', type: 'choices', options: [{ value: 'red', label: 'red' }, { value: 'green', label: 'green' }] })
  })

  it('is checked like the other field options', () => {
    expect(adminConfigProblems(widget, { choices: { in_stock: ['a'], color: [] } as never })).toEqual([
      'choices: unknown field "in_stock"',
      'choices.color: must be a non-empty list of strings, e.g. [\'draft\', \'published\']',
    ])
  })
})

describe('computeAdminColumns', () => {
  const context = {} as AdminRequestContext

  it('works on at most `concurrency` rows at a time, and keeps the rows\' order', async () => {
    let running = 0
    let peak = 0
    const rows = Array.from({ length: 60 }, (_, id) => ({ id }))
    const values = await computeAdminColumns([{
      name: 'double',
      async value(row: { id: number }) {
        peak = Math.max(peak, ++running)
        await new Promise(resolve => setTimeout(resolve, 1))
        running--
        return row.id * 2
      },
    }], rows, context, { concurrency: 8 })
    expect(peak).toBe(8)
    expect(values).toEqual(rows.map(row => ({ double: row.id * 2 })))
  })

  it('gives a failing column null, reports it, and goes on', async () => {
    const failed: string[] = []
    const values = await computeAdminColumns([
      { name: 'boom', value: (row: { id: number }) => { if (row.id === 1) throw new Error('no'); return 'ok' } },
      { name: 'big', value: (row: { id: number }) => BigInt(row.id) },
    ], [{ id: 1 }, { id: 2 }], context, { convert: value => (typeof value === 'bigint' ? Number(value) : value), onError: (_error, column, row) => failed.push(`${column.name}:${row.id}`) })
    expect(values).toEqual([{ boom: null, big: 1 }, { boom: 'ok', big: 2 }])
    expect(failed).toEqual(['boom:1'])
    expect(await computeAdminColumns([{ name: 'x', value: () => 1 }], [], context)).toEqual([])
  })
})

describe('with a database', () => {
  let t: TestDatabase<typeof schema>
  const { post, tag, postTag } = blogSchema

  beforeAll(async () => {
    t = await createTestDatabase({ schema })
    setModelDatabase(t.db)
    for (const id of ['ada', 'bob', 'cy']) await t.db.insert(user).values({ id, name: id, email: `${id}@example.com` })
  })
  afterAll(async () => {
    await t.close()
  })

  describe('applyRelated: many-to-many selections', () => {
    const m2m = {
      meta: { name: 'blog_post_tag', label: 'Tags', target: 'blog_tag', help: undefined },
      through: postTag,
      sourceColumn: postTag.postId,
      targetColumn: postTag.tagId,
      sourceKey: 'postId',
      targetKey: 'tagId',
    } as unknown as ManyToManyRuntime
    const actor = { user: { id: 'ada' }, access: { isSuperuser: true, isStaff: true, permissions: [] } }
    const linked = async (postId: number): Promise<number[]> =>
      (await t.db.select({ id: postTag.tagId }).from(postTag).where(eq(postTag.postId, postId))).map(r => r.id).sort((a, b) => a - b)

    it('keeps links the user can\'t see, and writes only what changed', async () => {
      const [row] = await t.db.insert(post).values({ title: 'Tagged post', slug: 'tagged-post', body: 'Body.' }).returning()
      const tags = await t.db.insert(tag).values([{ name: 'one' }, { name: 'two' }, { name: 'hidden' }, { name: 'three' }]).returning()
      const [one, two, hidden, three] = tags.map(r => r.id) as [number, number, number, number]
      await t.db.insert(postTag).values([one, two, hidden].map(tagId => ({ postId: row!.id, tagId })))

      // The form listed `one` and `two`; the user unticked `two` and picked `three`. `hidden` was never shown.
      const message = await applyRelated(t.db as never, row!.id, { inlines: [], manyToMany: [{ m2m, ids: [one, three], hidden: [hidden] }] }, actor)
      expect(message).toEqual({ manyToMany: ['Tags'] })
      expect(await linked(row!.id)).toEqual([one, hidden, three].sort((a, b) => a - b))

      // The same selection again changes nothing; an empty one removes only what the user saw.
      expect(await applyRelated(t.db as never, row!.id, { inlines: [], manyToMany: [{ m2m, ids: [one, three], hidden: [hidden] }] }, actor)).toBeUndefined()
      await applyRelated(t.db as never, row!.id, { inlines: [], manyToMany: [{ m2m, ids: [], hidden: [hidden] }] }, actor)
      expect(await linked(row!.id)).toEqual([hidden])
      // Without hidden links the selection is the whole truth.
      await applyRelated(t.db as never, row!.id, { inlines: [], manyToMany: [{ m2m, ids: [two] }] }, actor)
      expect(await linked(row!.id)).toEqual([two])
    })
  })

  describe('organization members and invitations (core\'s admin registrations)', () => {
    const members = () => useModel(member)

    beforeAll(async () => {
      await t.db.insert(organization).values({ id: 'acme', name: 'Acme', slug: 'acme' })
      await t.db.insert(member).values([
        { id: 'm-ada', organizationId: 'acme', userId: 'ada', role: 'owner' },
        { id: 'm-bob', organizationId: 'acme', userId: 'bob', role: 'member' },
      ])
    })

    it('offers the three roles as a select, on the member form and the organization\'s inline', () => {
      const role = introspectModel(getAdminModel('members')!).meta.fields.find(f => f.key === 'role')!
      expect(role).toMatchObject({ widget: 'select', enumValues: ['owner', 'admin', 'member'] })
      const inline = introspectModel(getAdminModel('organizations')!).related().inlines[0]!
      expect(inline.meta.fields.find(f => f.key === 'role')).toMatchObject({ widget: 'select', enumValues: ['owner', 'admin', 'member'] })
    })

    it('accepts only the roles as they are stored', async () => {
      expect(organizationRoleProblem('owner')).toBeUndefined()
      expect(organizationRoleProblem('owner,admin')).toBeUndefined()
      for (const bad of ['Owner', 'ADMIN', 'boss', '', 'owner,', null]) expect(organizationRoleProblem(bad), String(bad)).toMatch(/owner, admin or member/)
      await expect(members().update('m-bob', { role: 'Admin' })).rejects.toBeInstanceOf(ValidationError)
      await expect(members().create({ organizationId: 'acme', userId: 'cy', role: 'superuser' })).rejects.toMatchObject({ issues: [{ path: 'role' }] })
      expect((await members().update('m-bob', { role: 'admin' })).role).toBe('admin')
    })

    it('refuses to demote, move or delete an organization\'s last owner', async () => {
      await expect(members().update('m-ada', { role: 'member' })).rejects.toMatchObject({ issues: [{ path: 'role', message: expect.stringMatching(/only owner/) }] })
      await t.db.insert(organization).values({ id: 'other', name: 'Other', slug: 'other' })
      await expect(members().update('m-ada', { organizationId: 'other' })).rejects.toBeInstanceOf(ValidationError)
      await expect(members().delete('m-ada')).rejects.toBeInstanceOf(LastOwnerError)
      await expect(members().delete('m-ada')).rejects.toMatchObject({ statusCode: 409 })
      expect((await members().get('m-ada')).role).toBe('owner')

      // With a second owner, the first may step down and leave.
      await members().update('m-bob', { role: 'owner' })
      expect((await members().update('m-ada', { role: 'member' })).role).toBe('member')
      await members().delete('m-ada')
      await expect(members().delete('m-bob')).rejects.toBeInstanceOf(LastOwnerError)
    })

    it('fixes an invitation\'s email, role and organization, and lets the status only be canceled', async () => {
      const fields = introspectModel(getAdminModel('invitations')!).meta.fields
      expect(fields.filter(f => f.readonly).map(f => f.key)).toEqual(expect.arrayContaining(['email', 'role', 'organizationId']))
      expect(fields.find(f => f.key === 'status')).toMatchObject({ widget: 'select', readonly: false })

      await t.db.insert(invitation).values({ id: 'inv', organizationId: 'acme', email: 'cy@example.com', role: 'member', inviterId: 'bob', expiresAt: new Date(Date.now() + 60_000) })
      const invitations = useModel(invitation)
      await expect(invitations.update('inv', { email: 'eve@example.com' })).rejects.toMatchObject({ issues: [{ path: 'email' }] })
      await expect(invitations.update('inv', { role: 'owner' })).rejects.toMatchObject({ issues: [{ path: 'role' }] })
      await expect(invitations.update('inv', { status: 'accepted' })).rejects.toMatchObject({ issues: [{ path: 'status' }] })
      expect((await invitations.update('inv', { expiresAt: new Date(Date.now() + 120_000) })).status).toBe('pending')
      expect((await invitations.update('inv', { status: 'canceled' })).status).toBe('canceled')
      await expect(invitations.update('inv', { status: 'pending' })).rejects.toMatchObject({ issues: [{ path: 'status' }] })
    })
  })
})
