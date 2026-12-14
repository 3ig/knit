# Admin

The auto-generated admin at `/admin`: options, extension points, history, user tools, REST API and branding.

The admin lives at `/admin`. It reads each registered table with `getTableConfig` and builds the UI from it.

| Column type | Form widget |
| --- | --- |
| `varchar`, short `text` | Input |
| `text` named like `body`, `description`, `notes`… | Textarea |
| `boolean` | Switch |
| `integer`, `serial`, `real`… | Number input |
| `timestamp` / `date` | Date-time / date picker |
| `pgEnum` / `text({ enum })` | Select |
| `json` / `jsonb` | JSON textarea |
| Foreign key | Searchable select, with options loaded from the server (`rawIdFields`: id input + lookup) |

## `registerAdminModel(table, config)`

Field names are type-checked against the table, so an unknown field fails to compile.

| Option | Default | Meaning |
| --- | --- | --- |
| `slug` | The SQL table name | URL segment (`/admin/<slug>`). |
| `label`, `labelPlural` | Model `verboseName(Plural)`, else from the table name | Human names. |
| `group` | The app label (the table-name prefix) | Sidebar section. |
| `icon` | — | Iconify name, e.g. `i-lucide-file-text`. |
| `listDisplay` | The first six fields | Columns in the list view: field names, and [computed columns](#computed-list-columns) `{ name, label?, value(row, ctx), component? }`. |
| `searchFields` | Model `searchFields` | Fields matched case-insensitively by the search box. |
| `ordering` | Model `ordering`, else newest first | Default sort, e.g. `['-createdAt']`. |
| `readonlyFields` | — | Shown but never writable. Enforced on the server. |
| `exclude` | — | Hidden from the list, forms and API. |
| `displayField` | — | How a row is labelled, e.g. in foreign-key selects. |
| `perPage` | `25` | Page size. |
| `widgets` | Inferred from the column | Override the inferred widget per field: a built-in name (`'textarea'`, `'json'`…) or [your own component](#custom-field-widgets) `{ component, props?, cell? }`. |
| `choices` | — | The values a text field offers, e.g. `{ status: ['draft', 'published'] }`: the field becomes a select in forms, the list and its filter. The admin only offers them; add a validator in `defineModelMeta` to refuse other values. |
| `help` | — | Help text under each form field. |
| `prepopulatedFields` | — | Slug autofill, e.g. `{ slug: 'title' }`. |
| `permissions` | All `true` | `{ create, update, delete }`. Turns an action off for everyone, superusers included. |
| `customPermissions` | — | Extra permissions, e.g. `['publish_post', { codename: 'feature_post', name: 'Can feature posts' }]` → `blog.publish_post`. |
| `fields` | Table order | Form field order. Listed fields come first, the rest follow in table order. |
| `fieldsets` | — | `[{ title, description?, fields, collapsible?, collapsed? }]`: form sections. Fields not listed are left out of the form. |
| `listFilter` | — | Filter bar for boolean, enum, foreign-key (options from `_choices`), text (distinct values) and date (presets or a custom range) fields. Active filters show as chips and live in the URL (`?f.published=true&f.publishedAt__gte=2026-01-01`). |
| `dateHierarchy` | — | A date/timestamp field for the year → month → day drill-down bar (`?f.<field>__year=2026&…__month=11`). |
| `listEditable` | — | Boolean, text, number and enum columns edited in place in the list. Each change is saved immediately (`PATCH`). The first column stays a link. |
| `actions` | — | `[{ name, label, icon?, confirm?, color?, handler({ ids, db, user }) => ({ message?, params? }) }]`: bulk actions in the list's **Actions** menu. `params` fill the toast's translation ([Translations](i18n.md)). Throw `AdminActionError` to show a message. |
| `objectActions` | — | Buttons on the change form for one row: `{ name, label, icon?, color?, confirm?, inputs?, visible?(row), handler({ id, row, db, user, input, auth, headers, responseHeaders }) => ({ message?, params?, redirect? }) }`. `inputs` are asked for in a modal. |
| `inlines` | — | `[tabularInline(childTable, { fkField, fields?, extra?, label? })]`: child rows edited on the parent's change form (add, edit, delete), validated before and saved after the parent. They are rows of the child model: its permissions and row-level policy apply, and the inline is hidden from users who may not view it. |
| `manyToMany` | — | `[manyToMany(joinTable, { sourceField, targetField, target, label?, help? })]`: a searchable multi-select on the change form. `target` must be registered. It offers and lists only the target rows the user may see; see [Rows of other models](#rows-of-other-models). |
| `viewOnSite` | — | `(row) => url \| null`: adds **View on site** to the change form and the row menu. |
| `rawIdFields` | — | Foreign keys edited as a plain id input with a lookup popover and the current row's label. |
| `autocompleteFields` | Every foreign key | Foreign keys with a searchable select. This is already the default for every foreign key. |
| `panels` | — | `[{ component, position?: 'sidebar' \| 'below', title?, props? }]`: [your own components](#edit-page-panels) on the change form of an existing row. |

```ts
// layers/example-blog/admin.ts (excerpt)
registerAdminModel(post, {
  listFilter: ['published', 'categoryId', 'authorId', 'publishedAt'],
  dateHierarchy: 'publishedAt',
  listEditable: ['published'],
  fieldsets: [
    { title: 'Content', fields: ['title', 'slug', 'body'] },
    { title: 'Advanced', fields: ['authorId'], collapsed: true },
  ],
  manyToMany: [manyToMany(postTag, { sourceField: 'postId', targetField: 'tagId', target: tag })],
  viewOnSite: row => (row.published ? `/blog/${row.slug}` : null),
  actions: [{
    name: 'publish',
    label: 'Publish selected',
    async handler({ ids, db }) {
      await db.update(post).set({ published: true }).where(inArray(post.id, ids.map(Number)))
      return { message: `Published ${ids.length} posts` }
    },
  }],
})
registerAdminModel(category, {
  inlines: [tabularInline(post, { fkField: 'categoryId', fields: ['title', 'slug', 'published'], extra: 1 })],
})
```

### Your own Add page

A model that the generic form can't create (users, which BetterAuth creates with a hashed password) can send its Add button to a page of yours:

```ts
registerAdminModel(subscription, {
  permissions: { create: false }, // the generic create API stays closed
  addPage: '/admin/subscriptions/new', // a page in your layer that creates the row through its own endpoint
})
```

The button (on the list, the dashboard and in the search palette) shows to users with the model's add permission. Check that permission in your endpoint too.

### Large tables

A list normally counts its rows on every visit, for the total and the page numbers. On a table with millions of rows that count is the slow part. Turn it off for such a model:

```ts
registerAdminModel(event, { count: false })
```

The list then shows "Showing 1–25" with **Previous** and **Next** instead of numbered pages. Knit's own change-history list works this way.

The dashboard never scans a large table: for a table Postgres estimates at 10,000 rows or more it shows that estimate, marked with ≈. The estimate is kept by autovacuum and `ANALYZE`, so it can lag by a little. Smaller tables, and models where a row-level policy narrows what you see, are counted exactly (a model with `count: false` and such a policy shows no number).

## Extending the admin

Beyond options, the admin renders your own Vue components and pages. Put components in a layer's `app/admin/` folder: each file is registered globally with the `Admin` prefix, so `layers/blog/app/admin/WordCountCard.vue` becomes `<AdminWordCountCard>`, and subfolders prefix the name (`app/admin/cards/Top.vue` → `AdminCardsTop`). In `admin.ts` you name them without the prefix: `component: 'WordCountCard'`. A name that no layer provides shows a placeholder in development, and `pnpm manage check` reports it ([KNIT_E1406](errors/KNIT_E1406.md)). Don't reuse the names of Knit's own admin components (`CellValue`, `Navbar`, `Logo`, `Extension`…): a file with such a name would replace Knit's component on every admin page, and `component: 'Extension'` would make the component that renders extensions render itself. `check` reports both as errors.

A component that throws (while it is set up, rendered, or in one of its event handlers) doesn't take the page down: the admin shows a small error in its place, with the component's name and the message in development and a neutral line in production, on the server-rendered page and in the browser alike. A new `app/admin/` folder needs a `pnpm dev` restart; new files in it are picked up live.

The example blog (`layers/example-blog/admin.ts`) uses every recipe below.

### Custom pages

An admin page is an ordinary Nuxt page under `app/pages/admin/` with the admin layout. Every admin user can open it (`app/middleware/admin.global.ts` guards `/admin/**`); `registerAdminPage()` adds it to the sidebar and the command palette:

```ts
// layers/blog/admin.ts
registerAdminPage({ path: 'blog-insights', label: 'Insights', icon: 'i-lucide-chart-line', group: 'Blog', permission: 'blog.view_post' })
```

```vue
<!-- layers/blog/app/pages/admin/blog-insights.vue -->
<script setup lang="ts">
definePageMeta({ layout: 'admin' })
const { breadcrumbs } = useAdminPage() // browser title and Admin › Blog › Insights
const { data } = await useFetch('/api/blog/insights')
</script>

<template>
  <UDashboardPanel id="blog-insights">
    <template #header><AdminNavbar :breadcrumbs="breadcrumbs" /></template>
    <template #body>…</template>
  </UDashboardPanel>
</template>
```

`group` is a sidebar group: the group of your models (the app label, humanized: `Blog`), or a new name. `permission` hides the link and refuses the page itself (a **403** for `/admin/<path>` and everything under it) to users who lack it. That protects the page, not what it loads: check the permission in the page's endpoints too, `await requirePermission(event, 'blog.view_post')`. `GET /api/_admin` returns the pages each user may see under `groups[].pages` (and the paths refused to them under `deniedPages`). The label is translated by `knit.adminPages.<path key>` (`blog-insights` → `blog_insights`) when the locale has it. Core's **Permissions** link under Authentication is such a page (`path: 'auth'`).

### Dashboard cards

Cards sit on the dashboard above the model cards:

```ts
registerDashboardCard({
  name: 'blog-stats',
  component: 'BlogStatsCard', // app/admin/BlogStatsCard.vue
  title: 'Blog',              // without one, the component draws its own frame
  size: 'md',                 // 'sm' (a quarter of the row, the default), 'md' (half), 'lg' (all of it)
  order: 0,                   // lower first
  permission: 'blog.view_post',
  async data({ objects }) {
    return { posts: await objects(post).count(), pending: await objects(comment).count({ approved: false }) }
  },
})
```

```vue
<!-- app/admin/BlogStatsCard.vue -->
<script setup lang="ts">
defineProps<{ data: { posts: number, pending: number } | null, refresh: () => Promise<void> }>()
</script>
```

`data` runs on the server for `GET /api/_admin/_cards/<name>`, as the signed-in admin. It gets `{ db, user, actor, objects }`: `objects(table)` is `useModel(table)` acting as that admin, so row-level policies apply (`db` skips them). Return JSON. Users without `permission` don't get the card and get **403** from its endpoint. The title is translated by `knit.dashboardCards.<name key>`.

### Custom field widgets

Render a field with your own input:

```ts
registerAdminModel(product, {
  widgets: { color: { component: 'ColorPicker', props: { swatches: 8 } } },
})
```

```vue
<!-- app/admin/ColorPicker.vue -->
<script setup lang="ts">
import type { AdminFieldMeta } from '@knit-framework/core/admin/types'
defineProps<{ field: AdminFieldMeta, disabled?: boolean, swatches?: number }>()
const model = defineModel<unknown>()
</script>

<template>
  <UColorPicker v-model="model" :disabled="disabled" />
</template>
```

In the form the component gets `v-model`, `field` and `disabled`; in list cells and the change form's details, `value` and `field`. `props` go to both. Set `cell: 'ColorSwatch'` to use another component in cells, or `cell: false` for the default text. The field keeps its inferred widget for filters, value conversion and validation, so the component receives and emits the same values the built-in widget would (strings for text and dates, numbers, booleans). The example blog edits post bodies with `BodyInput` (a textarea with a word count).

### Computed list columns

A `listDisplay` entry can be computed per row on the server:

```ts
registerAdminModel(post, {
  listDisplay: ['title', {
    name: 'comments',
    label: 'Comments',
    component: 'CommentsCell', // optional; without it the value is shown as text
    async value(row, { objects }) {
      return objects(comment).count({ postId: row.id })
    },
  }, 'published'],
})
```

`value(row, ctx)` runs for each row of the page after it is loaded (`row` has the admin's fields; excluded ones are absent), with the same context as card loaders. Return JSON. The list response carries the values in `computed: { [id]: { [name]: value } }`; a component gets `value`, `row` and `column`. A value function that throws logs an error and shows an empty cell. Computed columns can't be sorted, filtered, searched or edited in place: `pnpm manage check` refuses their names in `ordering`, `listFilter`, `searchFields` and `listEditable`. The CSV/JSON export contains stored fields only, so it doesn't run the value functions for up to 50,000 rows. Each value function runs once per row, so keep it to one or two queries. The header is translated by `knit.models.<slug>.columns.<name>`.

A page of the list has up to 500 rows; their values are worked out eight rows at a time, so a column that queries the database doesn't open hundreds of queries at once.

### Edit-page panels

Show something next to (or under) the form of an existing row:

```ts
registerAdminModel(post, {
  panels: [{ component: 'PostComments', position: 'sidebar', title: 'Recent comments' }],
})
```

The component gets `row` (the stored row), `meta` (the model's metadata) and `refresh()` (reloads the row, and the form unless it has unsaved changes). `position: 'below'` puts it under the form and inlines. Panels render inside the form, so give buttons in them `type="button"`. Load other data through the admin API (e.g. `/api/_admin/blog_comment?f.postId=…`) so the user's permissions apply. The title is translated by `knit.models.<slug>.panels.<title key>`.

## Row-level permissions

A model's [row-level policy](permissions.md) narrows what the admin shows and allows: lists, counts and exports only include rows in its `scope`, and the edit and delete buttons, inline editing, actions and inlines follow its `change` and `delete` rules for each row. Staff with `blog.change_post` but not `blog.change_any_post` see every post and can edit only their own, with the example blog's policy.

### Rows of other models

A list, a form and a save also touch rows of *other* models, and each of those is treated as on its own pages: the user needs that model's view permission, and its policy's `scope` and `view` rule and its trash apply.

- **Relation columns in a list** show the related row's label (its `displayField`) only when the user may see that row; otherwise the cell shows the raw id. Staff who may view posts but not users see author ids, not emails.
- **Inline rows** on a form are those of the child model the user may see; an inline of a model they may not view is hidden.
- **Many-to-many selections** list and offer the target rows the user may see. A link to a row they can't see (another organization's, one in the trash) is not on their form and stays as it is when they save; only links they add are checked, and adding one they can't see is refused with a 422 on the field.

The form checks its inline rows and selections (`POST …/_validate_related`) before it saves the row, so a refusal leaves nothing half-saved. If the related save is still refused afterwards (the data changed in between), the form says that the row was saved and its related rows were not.

## Trash

For a model with [soft delete](models.md#soft-delete), **Delete** moves rows to the trash (the confirmation says they can be restored). The list's **Trash** switch (`?deleted=only`) shows them, with the time each was deleted: **Restore** takes rows back (needs `change`, and the policy's `change` rule), and **Delete permanently** removes them for good after a confirmation (needs `delete` plus `<app>.hard_delete_<model>`, a permission Knit creates for every soft-delete model; superusers have it). Both buttons follow the row-level policy for each row in the trash, as the edit and delete buttons do in the list. Rows in the trash have no change form; their **History** stays available.

## History

Every admin write (create, change, delete, bulk delete, inline and many-to-many saves, actions) is recorded in `admin_log_entry`: who, when, which object, and a JSON change message with the changed fields. The dashboard shows **Recent actions**, each change form links to its object's **History** page, and **Log entries** (under Administration) is a read-only, filterable list of all of it.

For models with [change history](models.md#change-history), the **History** page also shows each change field by field (before and after), including changes made outside the admin (the API, tasks, your own routes), marked "Outside the admin". **History entries** (under Administration) lists `knit_history` read-only; staff see entries only for models they may view and that have no row-level policy for them, as with log entries.

## Users

**Add user** (on the users list, the dashboard and `/admin/auth/users`) opens `/admin/auth/users/new`: an email, an optional name, staff or superuser status, and either a password you set or an emailed link where the user chooses one (it works for 7 days; after that, "Forgot password" sends a new one). BetterAuth creates the user, so this works whatever the [sign-up settings](auth.md#sign-up) say, and the address counts as verified. It needs `auth.add_user`; only superusers add superusers. Groups and permissions are set on the next page. From the command line, `pnpm manage createsuperuser` adds a superuser.

The users change form has buttons backed by BetterAuth's admin plugin: **Set password** (`setUserPassword`), **Ban** with a reason and an optional expiry, **Unban**, **Sign out everywhere** (`revokeUserSessions`) and **Impersonate** (`impersonateUser`). While impersonating, core's default layout and the admin login page show a banner with **Stop impersonating**. If your app overrides `layouts/default.vue`, render `<AdminImpersonationBanner />` in it.

## Organizations

With [organizations](organizations.md) on, **Organizations**, **Members** and **Invitations** appear under Authentication; while they are off, the three models are not served at all (`/admin/members` and `/api/_admin/members` answer **404**). Members and invitations are normally managed by an organization's owners on its own page; the admin keeps what sign-in relies on when you edit them here:

- A member's **role** is a select of `owner`, `admin` and `member`, stored exactly so (`Owner` is refused: roles are compared as stored).
- An organization keeps an owner: demoting, moving or deleting its only owner is refused, on the member's form and on the members inline of the organization's form. Make another member an owner first (and save), or delete the organization.
- An invitation's **email**, **role** and **organization** can't be changed, and its **status** can only be set to `canceled`: accepting or rejecting is the invited user's move.

The rules are on the models (`useModel(member)`, `useModel(invitation)`), so your own code that writes those rows through `useModel` follows them too.

## REST API

Every registered model gets these endpoints. They require admin access (a superuser, or staff with any permission) plus the model permission for the method: `GET` needs `view` (or `change`), `POST` needs `add`, `PATCH` needs `change`, `DELETE` needs `delete`. Staff without `view` get **403**, and models they can't view are left out of `GET /api/_admin`. In `GET /api/_admin` and `_meta`, `permissions` reflect the current user and `access` holds `{ view, add, change, delete }`.

| Method & path | Purpose |
| --- | --- |
| `GET /api/_admin` | Models and custom pages grouped by app (with row counts), and the dashboard cards, as the user may see them |
| `GET /api/_admin/:model/_meta` | Field metadata (drives the UI), including `softDelete`, `canHardDelete` and `fullTextSearch` |
| `GET /api/_admin/:model?page&perPage&q&sort` | Paginated, searchable, sortable list, with computed column values |
| `POST /api/_admin/:model` | Create (validated with drizzle-zod) |
| `GET /api/_admin/:model/:id` | Read one row |
| `PATCH /api/_admin/:model/:id` | Update the fields you send |
| `DELETE /api/_admin/:model/:id` | Delete one row |
| `DELETE /api/_admin/:model` with body `{ ids }` | Bulk delete (soft-delete models: move to the trash) |
| `GET /api/_admin/:model?deleted=only` | The trash of a soft-delete model (also for `_export`) |
| `POST /api/_admin/:model/_restore` with body `{ ids }` | Restore rows from the trash (needs `change`) |
| `DELETE /api/_admin/:model/_trash` with body `{ ids }` | Delete rows in the trash for good (needs `delete` and `hard_delete_<model>`) |
| `GET /api/_admin/:model/_choices?q&ids` | `{ value, label }` options for foreign-key selects |
| `GET /api/_admin/:model/_values?field` | Distinct values for a text `listFilter` |
| `GET /api/_admin/:model/_export?format=csv\|json&q&sort&f.*` | The current filtered list as a CSV or JSON download |
| `POST /api/_admin/:model/_actions/:action` with body `{ ids }` | Run a bulk action |
| `GET /api/_admin/:model/:id/_form` | Change-form extras: inline rows, M2M ids, available object actions, site URL |
| `POST /api/_admin/:model/_validate_related` | Check inline rows and many-to-many selections before the parent is saved (`?id=` for an existing parent): validation, the child models' permissions, targets the user may pick. Needs `add` or `change` |
| `PUT /api/_admin/:model/:id/_related` | Save inline rows and many-to-many selections (all or nothing) |
| `POST /api/_admin/:model/:id/_object_actions/:action` with body `{ input }` | Run an object action |
| `GET /api/_admin/:model/:id/history` | The object's history (with field-level `changes` for models with `history`) |
| `GET /api/_admin/_log?limit&model` | Recent actions across all models |
| `GET /api/_admin/_cards/:name` | A dashboard card's data (`{ data }`); 403 without the card's permission |

Validation errors return **422** with `data.issues: [{ path, message }]`. Unique and foreign-key violations are reported against the offending field.

## Branding

Override these in your app's `app/app.config.ts`:

```ts
export default defineAppConfig({
  knit: {
    admin: {
      title: 'Acme Admin',
      icon: 'i-lucide-rocket',
      siteUrl: '/',
      logo: { light: '/logo.svg', dark: '/logo-dark.svg' }, // or one URL; replaces the icon
      colors: { primary: 'emerald', neutral: 'slate' },    // inside the admin only
      density: 'compact',                                   // smaller controls, tighter table rows
    },
  },
  ui: { colors: { primary: 'yarn', neutral: 'stone' } },   // the site (and the admin, unless knit.admin.colors is set)
})
```

`knit.admin.colors` takes any Tailwind color or one defined with `@theme` (like Knit's `yarn`). The admin layout applies it while an admin page is shown, including in modals and menus, and the site keeps `ui.colors`. `density: 'compact'` makes buttons, inputs, selects and badges `sm` (through Nuxt UI's `UTheme`) and tightens list rows.

## See also

- [Auth & permissions](auth.md)
- [Models & data](models.md)
- [Files](files.md)
