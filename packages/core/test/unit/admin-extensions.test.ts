/**
 * Admin extension points: custom pages, dashboard cards, custom widgets, computed list columns and
 * edit-page panels (registry, checks and the metadata the UI receives), and `app/admin/` discovery.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { boolean, pgTable, serial, text, varchar } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { adminComponentNameFromFile, componentsAdminDirNames, discoverAdminComponents, type LayerLike } from '../../kernel/discover'
import {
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
  type AdminModelConfig,
} from '../../server/lib/admin'
import { introspectModel } from '../../server/lib/admin/introspect'
import { adminComponentName } from '../../shared/admin'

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
