# Admin

The auto-generated admin at `/admin`: options, history, user tools, REST API and branding.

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
| `label`, `labelPlural` | From the table name | Human names. |
| `group` | The app label (the table-name prefix) | Sidebar section. |
| `icon` | — | Iconify name, e.g. `i-lucide-file-text`. |
| `listDisplay` | — | Columns in the list view. |
| `searchFields` | — | Fields matched case-insensitively by the search box. |
| `ordering` | — | Default sort, e.g. `['-createdAt']`. |
| `readonlyFields` | — | Shown but never writable. Enforced on the server. |
| `exclude` | — | Hidden from the list, forms and API. |
| `displayField` | — | How a row is labelled, e.g. in foreign-key selects. |
| `perPage` | `25` | Page size. |
| `widgets` | Inferred from the column | Override the inferred widget per field. |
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
| `inlines` | — | `[tabularInline(childTable, { fkField, fields?, extra?, label? })]`: child rows edited on the parent's change form (add, edit, delete), validated before and saved after the parent. |
| `manyToMany` | — | `[manyToMany(joinTable, { sourceField, targetField, target, label?, help? })]`: a searchable multi-select on the change form. `target` must be registered. |
| `viewOnSite` | — | `(row) => url \| null`: adds **View on site** to the change form and the row menu. |
| `rawIdFields` | — | Foreign keys edited as a plain id input with a lookup popover and the current row's label. |
| `autocompleteFields` | Every foreign key | Foreign keys with a searchable select. This is already the default for every foreign key. |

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

## Row-level permissions

A model's [row-level policy](permissions.md) narrows what the admin shows and allows: lists, counts and exports only include rows in its `scope`, and the edit and delete buttons, inline editing, actions and inlines follow its `change` and `delete` rules for each row. Staff with `blog.change_post` but not `blog.change_any_post` see every post and can edit only their own, with the example blog's policy.

## History

Every admin write (create, change, delete, bulk delete, inline and many-to-many saves, actions) is recorded in `admin_log_entry`: who, when, which object, and a JSON change message with the changed fields. The dashboard shows **Recent actions**, each change form links to its object's **History** page, and **Log entries** (under Administration) is a read-only, filterable list of all of it.

## Users

The users change form has buttons backed by BetterAuth's admin plugin: **Set password** (`setUserPassword`), **Ban** with a reason and an optional expiry, **Unban**, **Sign out everywhere** (`revokeUserSessions`) and **Impersonate** (`impersonateUser`). While impersonating, core's default layout and the admin login page show a banner with **Stop impersonating**. If your app overrides `layouts/default.vue`, render `<AdminImpersonationBanner />` in it.

## REST API

Every registered model gets these endpoints. They require admin access (a superuser, or staff with any permission) plus the model permission for the method: `GET` needs `view` (or `change`), `POST` needs `add`, `PATCH` needs `change`, `DELETE` needs `delete`. Staff without `view` get **403**, and models they can't view are left out of `GET /api/_admin`. In `GET /api/_admin` and `_meta`, `permissions` reflect the current user and `access` holds `{ view, add, change, delete }`.

| Method & path | Purpose |
| --- | --- |
| `GET /api/_admin` | Models grouped by app, with row counts |
| `GET /api/_admin/:model/_meta` | Field metadata (drives the UI) |
| `GET /api/_admin/:model?page&perPage&q&sort` | Paginated, searchable, sortable list |
| `POST /api/_admin/:model` | Create (validated with drizzle-zod) |
| `GET /api/_admin/:model/:id` | Read one row |
| `PATCH /api/_admin/:model/:id` | Update the fields you send |
| `DELETE /api/_admin/:model/:id` | Delete one row |
| `DELETE /api/_admin/:model` with body `{ ids }` | Bulk delete |
| `GET /api/_admin/:model/_choices?q&ids` | `{ value, label }` options for foreign-key selects |
| `GET /api/_admin/:model/_values?field` | Distinct values for a text `listFilter` |
| `GET /api/_admin/:model/_export?format=csv\|json&q&sort&f.*` | The current filtered list as a CSV or JSON download |
| `POST /api/_admin/:model/_actions/:action` with body `{ ids }` | Run a bulk action |
| `GET /api/_admin/:model/:id/_form` | Change-form extras: inline rows, M2M ids, available object actions, site URL |
| `POST /api/_admin/:model/_validate_related` | Validate inline rows before the parent is saved |
| `PUT /api/_admin/:model/:id/_related` | Save inline rows and many-to-many selections |
| `POST /api/_admin/:model/:id/_object_actions/:action` with body `{ input }` | Run an object action |
| `GET /api/_admin/:model/:id/history` | The object's history |
| `GET /api/_admin/_log?limit&model` | Recent actions across all models |

Validation errors return **422** with `data.issues: [{ path, message }]`. Unique and foreign-key violations are reported against the offending field.

## Branding

Override these in your app's `app/app.config.ts`:

```ts
export default defineAppConfig({
  knit: { admin: { title: 'Acme Admin', icon: 'i-lucide-rocket', siteUrl: '/' } },
  ui: { colors: { primary: 'emerald', neutral: 'slate' } },
})
```

## See also

- [Auth & permissions](auth.md)
- [Models & data](models.md)
- [Files](files.md)
