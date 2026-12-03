# Admin

Registering models in the admin, actions, inlines and the admin's data types. For concepts and examples, read the [guide](../admin.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/admin`

### AdminAction

A list-view action for the selected rows.

```ts
interface AdminAction {
    name: string;
    label: string;
    icon?: string;
    confirm?: boolean | string;
    color?: AdminColor;
    handler: (context: AdminActionContext) => AdminActionResult | void | Promise<AdminActionResult | void>;
}
```

`import { AdminAction } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | URL-safe identifier: `POST /api/_admin/:model/_actions/:name`. |
| `label` | `string` |  | Menu label, e.g. `Publish selected`. |
| `icon?` | `string` |  | Iconify icon name, e.g. `i-lucide-send`. |
| `confirm?` | `boolean | string` |  | Ask before running; a string replaces the default confirmation text. |
| `color?` | `AdminColor` |  | Button color. |
| `handler` | `(context: AdminActionContext) => AdminActionResult | void | Promise<AdminActionResult | void>` |  | Runs the action. Return `{ message }` to show a toast; throw `AdminActionError` to show an error. The run is recorded in the admin history. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L70)

### AdminActionContext

What a bulk action handler receives.

```ts
interface AdminActionContext {
    ids: (string | number)[];
    db: AdminDatabase;
    user: AdminActionUser;
}
```

`import { AdminActionContext } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `ids` | `(string | number)[]` |  | Primary keys of the selected rows. |
| `db` | `AdminDatabase` |  | The project's database (`useDB()`). |
| `user` | `AdminActionUser` |  | The admin running the action. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L60)

### AdminActionError

Throw from an action handler to show `message` to the admin (HTTP 400) instead of a server error.

```ts
class AdminActionError extends Error {
    override name;
}
```

`import { AdminActionError } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L39)

### AdminActionResult

What a bulk action handler may return.

```ts
interface AdminActionResult {
    message?: string;
    params?: Record<string, string | number>;
    key?: string;
}
```

`import { AdminActionResult } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `message?` | `string` |  | Shown as a toast and stored in the history entry. |
| `params?` | `Record<string, string | number>` |  | Values for a translated toast: the admin shows `knit.models.<slug>.actions.<name>.done` (or `.objectActions.`) from the active language's messages when it exists, with these values (`count` picks the plural form), and `message` otherwise. Bulk actions get `count` (the rows acted on) by default. |
| `key?` | `string` |  | Another translation under the action's key than `done`, e.g. `donePermanent`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L44)

### AdminActionUser

The signed-in admin running an action.

```ts
interface AdminActionUser {
    id: string;
    email: string;
    name: string;
    role?: string | null;
}
```

`import { AdminActionUser } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` |  | User id. |
| `email` | `string` |  | Email address. |
| `name` | `string` |  | Display name. |
| `role?` | `string | null` |  | Better Auth role string (`admin`, `staff`, …). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L24)

### adminComponentClashes

`app/admin/` components registered under a name that one of the admin's own components
(`app/components/admin/*`, e.g. `<AdminExtension>`, `<AdminNavbar>`) already has: one of the two
would replace the other on every admin page. `taken`: the names from `componentsAdminDirNames`.

```ts
function adminComponentClashes(components: readonly AdminComponentFile[], taken: Iterable<string>): string[];
```

`import { adminComponentClashes } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L164)

### AdminComponentFile

An `app/admin/` component file and the name it is registered under (`discoverAdminComponents`).

```ts
interface AdminComponentFile {
    name: string;
    path: string;
}
```

`import { AdminComponentFile } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | The registered name, e.g. `AdminColorPicker`. |
| `path` | `string` |  | The file, as it should be printed. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L152)

### AdminComponentReference

Where an `app/admin/` component is used, for `pnpm manage check`.

```ts
interface AdminComponentReference {
    where: string;
    component: string;
}
```

`import { AdminComponentReference } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `where` | `string` |  | The registration that uses it, e.g. `Admin "blog_post" widgets.body`. |
| `component` | `string` |  | The component name as written (without the `Admin` prefix). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L111)

### adminComponentReferences

Every `app/admin/` component that admin registrations name: widgets, computed columns, panels and dashboard cards.

```ts
function adminComponentReferences(models: readonly RegisteredAdminModel[], cards: readonly RegisteredDashboardCard[]): AdminComponentReference[];
```

`import { adminComponentReferences } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L119)

### AdminComputedColumn

A list column computed on the server for each row of the page, e.g. a count from another table.
It can't be sorted, filtered or edited in place, and the export leaves it out.

```ts
interface AdminComputedColumn<T extends PgTable = PgTable> {
    name: string;
    label?: string;
    value: (row: T['$inferSelect'], context: AdminRequestContext) => unknown;
    component?: string;
}
```

`import { AdminComputedColumn } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Column key (letters, digits and `_`); must not be a field of the table. |
| `label?` | `string` |  | Column header. Default: the name, humanized. |
| `value` | `(row: T['$inferSelect'], context: AdminRequestContext) => unknown` |  | The cell's value for one row (excluded fields are absent). May be async; must return JSON (numbers, strings, booleans, `null`, arrays, plain objects). |
| `component?` | `string` |  | An `app/admin/` component that renders the value (gets `value`, `row` and `column`). Default: the value as text. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L210)

### adminConfigProblems

Problems with field names in `config`, e.g. `listDisplay: unknown field "in_stock" (did you mean "inStock"?)`.

```ts
function adminConfigProblems<T extends PgTable>(table: T, config: AdminModelConfig<T>): string[];
```

`import { adminConfigProblems } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L33)

### AdminCustomPermission

Extra permission beyond view/add/change/delete, e.g. `'publish_post'` → `blog.publish_post`.

```ts
type AdminCustomPermission = string | {
    codename: string;
    name?: string;
};
```

`import { AdminCustomPermission } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L22)

### AdminDashboardCard

Options for `registerDashboardCard`.

```ts
interface AdminDashboardCard<D = unknown> {
    name: string;
    component: string;
    title?: string;
    permission?: KnitPermissionInput;
    size?: AdminCardSize;
    order?: number;
    props?: Record<string, unknown>;
    data?: (context: AdminRequestContext) => D | Promise<D>;
}
```

`import { AdminDashboardCard } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Identifier (letters, digits, `_` and `-`): its data is served at `GET /api/_admin/_cards/<name>`. |
| `component` | `string` |  | Component name without the `Admin` prefix: the file name in `app/admin/`. It gets `data` and `refresh` props. |
| `title?` | `string` |  | Card heading. Translated by `knit.dashboardCards.<name>` when the locale has it. Without one the component renders its own frame. |
| `permission?` | `KnitPermissionInput` |  | Show the card, and serve its data, only to users with this permission. |
| `size?` | `AdminCardSize` | `'sm'` | Width on wide screens: a quarter (`sm`), half (`md`) or the whole row (`lg`). |
| `order?` | `number` | `0` | Position on the dashboard (lower first, then registration order). |
| `props?` | `Record<string, unknown>` |  | Extra props for the component. |
| `data?` | `(context: AdminRequestContext) => D | Promise<D>` |  | Loads the card's data on the server, as the signed-in admin. Return JSON. Use `objects(table)` so the row-level policies apply. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L522)

### AdminDatabase

Drizzle database handed to action handlers (the project's `useDB()` instance).

```ts
type AdminDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
```

`import { AdminDatabase } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L36)

### AdminField

JS property names of a table's selected row (not SQL column names).

```ts
type AdminField<T extends PgTable> = Extract<keyof T['$inferSelect'], string>;
```

`import { AdminField } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L16)

### AdminFieldset

A change-form section.

```ts
interface AdminFieldset<T extends PgTable = PgTable> {
    title: string;
    description?: string;
    fields: AdminField<T>[];
    collapsible?: boolean;
    collapsed?: boolean;
}
```

`import { AdminFieldset } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` |  | Section heading. |
| `description?` | `string` |  | Text shown under the heading. |
| `fields` | `AdminField<T>[]` |  | Fields in this section, in order. |
| `collapsible?` | `boolean` |  | Render as a collapsible section. |
| `collapsed?` | `boolean` |  | Start collapsed; implies `collapsible`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L138)

### AdminInline

Child rows edited on the parent's change form.
Use `tabularInline(table, { ... })` to type-check `fkField`/`fields` against the child table.

```ts
interface AdminInline<C extends PgTable = PgTable> {
    table: C;
    fkField: AdminField<C>;
    fields?: AdminField<C>[];
    extra?: number;
    label?: string;
    name?: string;
}
```

`import { AdminInline } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `C` |  | The child table. |
| `fkField` | `AdminField<C>` |  | Child column pointing at the parent's primary key. |
| `fields?` | `AdminField<C>[]` |  | Child fields to edit, in order. Default: every writable field except the FK. |
| `extra?` | `number` | `1` | Blank rows to offer. |
| `label?` | `string` |  | Section title. Default: the child's plural label. |
| `name?` | `string` |  | Payload key; defaults to the child table name. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L155)

### AdminListColumn

A column of the list view: a field key, or a computed column.

```ts
type AdminListColumn<T extends PgTable> = AdminField<T> | AdminComputedColumn<T>;
```

`import { AdminListColumn } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L265)

### AdminLogInput

One history entry to write with `logAdminEntries`.

```ts
interface AdminLogInput {
    userId: string | null;
    model: string;
    objectId: string | number;
    objectRepr: string;
    actionFlag: AdminActionFlag;
    changeMessage?: AdminChangeMessage;
}
```

`import { AdminLogInput } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `userId` | `string | null` |  | The acting user, or `null` (e.g. a script). |
| `model` | `string` |  | Admin slug of the model. |
| `objectId` | `string | number` |  | Primary key of the object. |
| `objectRepr` | `string` |  | How the object is shown in the history; cut to 200 characters. |
| `actionFlag` | `AdminActionFlag` |  | What happened: `add`, `change`, `delete` or `action`. |
| `changeMessage?` | `AdminChangeMessage` |  | Details: changed fields, action name, inline counts. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/log.ts#L14)

### AdminManyToMany

Many-to-many through an explicit join table.

```ts
interface AdminManyToMany<J extends PgTable = PgTable> {
    through: J;
    sourceField: AdminField<J>;
    targetField: AdminField<J>;
    target: PgTable;
    label?: string;
    name?: string;
    help?: string;
}
```

`import { AdminManyToMany } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `through` | `J` |  | The join table. |
| `sourceField` | `AdminField<J>` |  | Join column pointing at this model. |
| `targetField` | `AdminField<J>` |  | Join column pointing at `target`. |
| `target` | `PgTable` |  | The related table; it must be registered with the admin. |
| `label?` | `string` |  | Field label on the form. Default: the target's plural label. |
| `name?` | `string` |  | Payload key. Default: the join table name. |
| `help?` | `string` |  | Help text under the field. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L174)

### AdminModelConfig

Options for `registerAdminModel`. Field names are type-checked against the table.

```ts
interface AdminModelConfig<T extends PgTable = PgTable> {
    slug?: string;
    label?: string;
    labelPlural?: string;
    group?: string;
    listDisplay?: AdminListColumn<T>[];
    searchFields?: AdminField<T>[];
    ordering?: AdminOrdering<T>[];
    readonlyFields?: AdminField<T>[];
    exclude?: AdminField<T>[];
    displayField?: AdminField<T>;
    perPage?: number;
    icon?: string;
    help?: Partial<Record<AdminField<T>, string>>;
    prepopulatedFields?: Partial<Record<AdminField<T>, AdminField<T>>>;
    widgets?: Partial<Record<AdminField<T>, AdminWidget | AdminCustomWidget>>;
    choices?: Partial<Record<AdminField<T>, readonly string[]>>;
    permissions?: Partial<AdminPermissions>;
    customPermissions?: AdminCustomPermission[];
    listFilter?: AdminField<T>[];
    dateHierarchy?: AdminField<T>;
    actions?: AdminAction[];
    objectActions?: AdminObjectAction<T>[];
    fields?: AdminField<T>[];
    fieldsets?: AdminFieldset<T>[];
    inlines?: AdminInline[];
    listEditable?: AdminField<T>[];
    viewOnSite?: (row: T['$inferSelect']) => string | null | undefined;
    autocompleteFields?: AdminField<T>[];
    rawIdFields?: AdminField<T>[];
    manyToMany?: AdminManyToMany[];
    panels?: AdminPanel[];
}
```

`import { AdminModelConfig } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug?` | `string` |  | URL segment, e.g. `/admin/<slug>`. Defaults to the SQL table name. |
| `label?` | `string` |  | Singular human label. Defaults to a title-cased table name. |
| `labelPlural?` | `string` |  | Plural human label. Defaults to `label + "s"`. |
| `group?` | `string` |  | Sidebar group. Defaults to the table-name prefix before `_`. |
| `listDisplay?` | `AdminListColumn<T>[]` |  | Columns shown in the list view: field names, and computed columns `{ name, label?, value(row, ctx), component? }`. Defaults to the first six non-excluded fields. |
| `searchFields?` | `AdminField<T>[]` |  | Fields matched with ILIKE by the list view search box. |
| `ordering?` | `AdminOrdering<T>[]` |  | Default ordering; prefix with `-` for descending. |
| `readonlyFields?` | `AdminField<T>[]` |  | Shown but not editable in forms. |
| `exclude?` | `AdminField<T>[]` |  | Hidden from list and forms entirely. |
| `displayField?` | `AdminField<T>` |  | Field used to represent a row, e.g. in foreign-key selects. |
| `perPage?` | `number` | `25` | Page size for the list view. |
| `icon?` | `string` |  | Iconify icon for navigation, e.g. `i-lucide-file-text`. Defaults to `i-lucide-table-2`. |
| `help?` | `Partial<Record<AdminField<T>, string>>` |  | Help text rendered under each form field. |
| `prepopulatedFields?` | `Partial<Record<AdminField<T>, AdminField<T>>>` |  | Fill a field from another while creating, slugified. |
| `widgets?` | `Partial<Record<AdminField<T>, AdminWidget | AdminCustomWidget>>` |  | Override the form widget inferred from the column type: a built-in widget, or your own component from a layer's `app/admin/` folder. |
| `choices?` | `Partial<Record<AdminField<T>, readonly string[]>>` |  | The values a text field offers: it becomes a select in forms, the list and its filter. The admin only offers them; to refuse any other value, add a validator in `defineModelMeta`. |
| `permissions?` | `Partial<AdminPermissions>` |  | Disable create/update/delete for this model. All default to `true`. |
| `customPermissions?` | `AdminCustomPermission[]` |  | Extra permissions created for this model at startup, checked with `hasPerm(user, '<app>.<codename>')`. |
| `listFilter?` | `AdminField<T>[]` |  | Sidebar filters for boolean, enum, foreign-key, text and date fields. |
| `dateHierarchy?` | `AdminField<T>` |  | Date/timestamp field for the year → month → day drill-down. |
| `actions?` | `AdminAction[]` |  | Bulk actions for the selected rows. |
| `objectActions?` | `AdminObjectAction<T>[]` |  | Buttons on the change form acting on one row. |
| `fields?` | `AdminField<T>[]` |  | Form field order. Fields not listed follow in table order. |
| `fieldsets?` | `AdminFieldset<T>[]` |  | Group form fields into sections. |
| `inlines?` | `AdminInline[]` |  | Child rows edited on this model's change form. |
| `listEditable?` | `AdminField<T>[]` |  | Boolean, text and number columns editable directly in the list. |
| `viewOnSite?` | `(row: T['$inferSelect']) => string | null | undefined` |  | Public URL of a row; adds "View on site" buttons. |
| `autocompleteFields?` | `AdminField<T>[]` |  | Foreign keys edited with a searchable select. This is the default. |
| `rawIdFields?` | `AdminField<T>[]` |  | Foreign keys edited as a plain id input with a lookup link. |
| `manyToMany?` | `AdminManyToMany[]` |  | Many-to-many relations through join tables, edited with a multi-select. |
| `panels?` | `AdminPanel[]` |  | Your own components on the edit page of an existing row, beside or under the form. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L293)

### AdminObjectAction

A button on the change form acting on one row.

```ts
interface AdminObjectAction<T extends PgTable = PgTable> {
    name: string;
    label: string;
    icon?: string;
    confirm?: boolean | string;
    color?: AdminColor;
    inputs?: AdminActionInput[];
    visible?: (row: T['$inferSelect']) => boolean;
    handler: (context: AdminObjectActionContext<T>) => AdminObjectActionResult | void | Promise<AdminObjectActionResult | void>;
}
```

`import { AdminObjectAction } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | URL-safe identifier (letters, digits, `_` and `-`). |
| `label` | `string` |  | Button label. |
| `icon?` | `string` |  | Iconify icon name, e.g. `i-lucide-ban`. |
| `confirm?` | `boolean | string` |  | Ask before running; a string replaces the default confirmation text. |
| `color?` | `AdminColor` |  | Button color. |
| `inputs?` | `AdminActionInput[]` |  | Collected in a modal before the handler runs. |
| `visible?` | `(row: T['$inferSelect']) => boolean` |  | Hide the button for some rows (e.g. "Unban" only for banned users). |
| `handler` | `(context: AdminObjectActionContext<T>) => AdminObjectActionResult | void | Promise<AdminObjectActionResult | void>` |  | Runs the action. Return `{ message }` for a toast and `{ redirect }` to navigate; throw `AdminActionError` to show an error. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L115)

### AdminObjectActionContext

What an object action handler receives.

```ts
interface AdminObjectActionContext<T extends PgTable = PgTable> {
    id: string | number;
    row: T['$inferSelect'];
    db: AdminDatabase;
    user: AdminActionUser;
    input: Record<string, unknown>;
    auth: KnitAuth;
    headers: Headers;
    responseHeaders: Headers;
}
```

`import { AdminObjectActionContext } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string | number` |  | Primary key of the row. |
| `row` | `T['$inferSelect']` |  | The row, as stored. |
| `db` | `AdminDatabase` |  | The project's database (`useDB()`). |
| `user` | `AdminActionUser` |  | The admin running the action. |
| `input` | `Record<string, unknown>` |  | Values from the action's `inputs` (strings, numbers or booleans). |
| `auth` | `KnitAuth` |  | BetterAuth server instance (`useServerAuth()`), e.g. for `auth.api.banUser`. |
| `headers` | `Headers` |  | Incoming request headers (forward them to `auth.api.*` calls). |
| `responseHeaders` | `Headers` |  | Headers to add to the response, e.g. `set-cookie` from `returnHeaders: true`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L89)

### AdminObjectActionResult

What an object action handler may return.

```ts
interface AdminObjectActionResult extends AdminActionResult {
    redirect?: string;
}
```

`import { AdminObjectActionResult } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `redirect?` | `string` |  | Navigate the admin UI here afterwards (same-origin path). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L109)

### AdminOrdering

A field name for ascending order, or `-field` for descending.

```ts
type AdminOrdering<T extends PgTable> = AdminField<T> | `-${AdminField<T>}`;
```

`import { AdminOrdering } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L19)

### AdminPageConfig

Options for `registerAdminPage`.

```ts
interface AdminPageConfig {
    path: string;
    label: string;
    icon?: string;
    group: string;
    permission?: KnitPermissionInput;
    order?: number;
}
```

`import { AdminPageConfig } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Path under `/admin`: `'blog-insights'` for the page `app/pages/admin/blog-insights.vue`. |
| `label` | `string` |  | Sidebar and command palette text. Translated by `knit.adminPages.<path key>` when the locale has it. |
| `icon?` | `string` | `'i-lucide-file'` | Iconify icon name. |
| `group` | `string` |  | Sidebar group, e.g. the group of your models (`'Blog'` for the app label `blog`). A new name adds a group. |
| `permission?` | `KnitPermissionInput` |  | Show the link only to users with this permission (superusers have all). Check it in the page's endpoints too. |
| `order?` | `number` | `0` | Position among the group's pages (lower first, then registration order). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L490)

### adminPageProblems

Custom pages whose path would hide a model's pages (`/admin/<slug>`).

```ts
function adminPageProblems(pages: readonly RegisteredAdminPage[], models: readonly RegisteredAdminModel[]): string[];
```

`import { adminPageProblems } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L190)

### AdminPanel

A panel on the edit page, rendered by an `app/admin/` component with `row`, `meta` and `refresh` props.

```ts
interface AdminPanel {
    component: string;
    position?: AdminPanelPosition;
    title?: string;
    props?: Record<string, unknown>;
}
```

`import { AdminPanel } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `component` | `string` |  | Component name without the `Admin` prefix: the file name in `app/admin/`. |
| `position?` | `AdminPanelPosition` | `'sidebar'` | The right-hand column, or under the form. |
| `title?` | `string` |  | Card heading; without one the component renders its own frame. |
| `props?` | `Record<string, unknown>` |  | Extra props for the component. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L268)

### AdminRequestContext

What card loaders and computed columns receive: the signed-in admin, and database access that
respects their row-level policies (`objects`) or not (`db`).

```ts
interface AdminRequestContext {
    db: AdminDatabase;
    user: AdminActionUser;
    actor: ModelActor;
    objects: <T extends PgTable>(table: T) => ModelService<T>;
}
```

`import { AdminRequestContext } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `db` | `AdminDatabase` |  | The project's database (`useDB()`); row-level policies don't apply to it. |
| `user` | `AdminActionUser` |  | The signed-in admin. |
| `actor` | `ModelActor` |  | The admin as a model actor, for `useModel(table).as(actor)`. |
| `objects` | `<T extends PgTable>(table: T) => ModelService<T>` |  | The model service acting as the admin: the table's row-level policy applies. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L195)

### getAdminModel

The registered admin model with this slug, or `undefined`.

```ts
function getAdminModel(slug: string): RegisteredAdminModel | undefined;
```

`import { getAdminModel } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L483)

### getAdminModels

Every registered admin model, in registration order.

```ts
function getAdminModels(): RegisteredAdminModel[];
```

`import { getAdminModels } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L478)

### getAdminPages

Every registered admin page, by `order`, then registration order.

```ts
function getAdminPages(): RegisteredAdminPage[];
```

`import { getAdminPages } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L610)

### getDashboardCard

The dashboard card with this name, or `undefined`.

```ts
function getDashboardCard(name: string): RegisteredDashboardCard | undefined;
```

`import { getDashboardCard } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L648)

### getDashboardCards

Every registered dashboard card, in display order.

```ts
function getDashboardCards(): RegisteredDashboardCard[];
```

`import { getDashboardCards } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L643)

### logAdminEntries

Inserts history entries. Failures are logged, never thrown: history must not break a write.

```ts
async function logAdminEntries(db: AdminDatabase, entries: AdminLogInput[]): Promise<void>;
```

`import { logAdminEntries } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/log.ts#L67)

### manyToMany

Typed `manyToMany` entry: field names are checked against the join table.

```ts
function manyToMany<J extends PgTable>(through: J, config: Omit<AdminManyToMany<J>, 'through'>): AdminManyToMany;
```

`import { manyToMany } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L288)

### missingAdminComponents

References to components that no layer provides: `available` are the registered names
(`AdminColorPicker`) of every layer's `app/admin/*.vue`.

```ts
function missingAdminComponents(references: readonly AdminComponentReference[], available: Iterable<string>): string[];
```

`import { missingAdminComponents } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L144)

### registerAdminModel

Adds a table to the admin: list, change form and REST endpoints under `/api/_admin/<slug>`.
Call it from a layer's `admin.ts`. Registering the same table again replaces its entry; a
slug taken by another table throws. Options that don't fit the table are logged and ignored.

```ts
registerAdminModel(table, config?: AdminModelConfig<typeof table>): RegisteredAdminModel<typeof table>
```

`import { registerAdminModel } from '@knit-framework/core/admin'`

**Example**

```ts
registerAdminModel(post, {
  listDisplay: ['title', 'published', 'createdAt'],
  searchFields: ['title', 'body'],
  ordering: ['-createdAt'],
  prepopulatedFields: { slug: 'title' },
  customPermissions: ['publish_post'],
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L450)

### registerAdminPage

Adds a link to one of your own pages to the admin's sidebar and command palette. The page is an
ordinary Nuxt page at `app/pages/admin/<path>.vue` with `definePageMeta({ layout: 'admin' })`:
only admin users can open it. `permission` hides the link from users without it; check the
permission in the page's endpoints too (`requirePermission`). Call it from a layer's `admin.ts`.
Registering the same path again replaces the entry.

```ts
function registerAdminPage(config: AdminPageConfig): RegisteredAdminPage;
```

`import { registerAdminPage } from '@knit-framework/core/admin'`

**Example**

```ts
registerAdminPage({ path: 'blog-insights', label: 'Insights', icon: 'i-lucide-chart-line', group: 'Blog', permission: 'blog.view_post' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L599)

### registerDashboardCard

Adds a card to the admin dashboard, above the model cards. The card is your own component from a
layer's `app/admin/` folder; it gets `data` (what `data()` returned, loaded from
`GET /api/_admin/_cards/<name>`) and `refresh` props. `permission` hides the card and refuses
its data to users without it. Call it from a layer's `admin.ts`. Registering the same name again
replaces the card.

```ts
function registerDashboardCard<D>(card: AdminDashboardCard<D>): RegisteredDashboardCard;
```

`import { registerDashboardCard } from '@knit-framework/core/admin'`

**Example**

```ts
registerDashboardCard({
  name: 'blog-stats',
  component: 'BlogStatsCard', // app/admin/BlogStatsCard.vue
  title: 'Blog',
  size: 'md',
  permission: 'blog.view_post',
  data: async ({ objects }) => ({ posts: await objects(post).count() }),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L633)

### RegisteredAdminModel

A model in the admin registry: its table plus the config with defaults filled in.

```ts
interface RegisteredAdminModel<T extends PgTable = PgTable> {
    slug: string;
    tableName: string;
    table: T;
    config: Required<Pick<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon'>> & Omit<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon' | 'slug'>;
}
```

`import { RegisteredAdminModel } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug` | `string` |  | URL segment (`/admin/<slug>`). |
| `tableName` | `string` |  | SQL table name. |
| `table` | `T` |  | The Drizzle table. |
| `config` | `Required<Pick<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon'>> & Omit<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon' | 'slug'>` |  | The registered config, with `label`, `labelPlural`, `group`, `perPage` and `icon` resolved. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L380)

### RegisteredAdminPage

A page in the admin registry.

```ts
interface RegisteredAdminPage extends AdminPageConfig {
    path: string;
    icon: string;
    order: number;
}
```

`import { RegisteredAdminPage } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | The normalised path (no leading `/` or `admin/`). |
| `icon` | `string` | `'i-lucide-file'` | The resolved icon. |
| `order` | `number` | `0` | The resolved order. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L512)

### RegisteredDashboardCard

A dashboard card in the admin registry.

```ts
interface RegisteredDashboardCard extends AdminDashboardCard {
    size: AdminCardSize;
    order: number;
}
```

`import { RegisteredDashboardCard } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `size` | `AdminCardSize` | `'sm'` | The resolved size. |
| `order` | `number` | `0` | The resolved order. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L551)

### reservedAdminComponentReferences

References (widgets, computed columns, panels, dashboard cards) that name one of the admin's own
components instead of an `app/admin/` one. `Extension` is the plainest case: `<AdminExtension>`
is the component that renders extensions, so it would render itself. `taken`: as for
`adminComponentClashes`.

```ts
function reservedAdminComponentReferences(references: readonly AdminComponentReference[], taken: Iterable<string>): string[];
```

`import { reservedAdminComponentReferences } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L177)

### tabularInline

Typed `inlines` entry: field names are checked against the child table.

```ts
function tabularInline<C extends PgTable>(table: C, config: Omit<AdminInline<C>, 'table'>): AdminInline;
```

`import { tabularInline } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L283)

## `@knit-framework/core/admin/types`

### AdminActionFlag

What a history entry records: a create, a change, a delete or an action run.

```ts
type AdminActionFlag = 'add' | 'change' | 'delete' | 'action';
```

`import { AdminActionFlag } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L470)

### AdminActionInput

An input collected (in a modal) before running an object action.

```ts
interface AdminActionInput {
    key: string;
    label: string;
    type: AdminActionInputType;
    required?: boolean;
    help?: string;
    placeholder?: string;
    minLength?: number;
}
```

`import { AdminActionInput } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` |  | Key of the value in the handler's `input`. |
| `label` | `string` |  | Field label. |
| `type` | `AdminActionInputType` |  | Control type. |
| `required?` | `boolean` |  | The modal can't be submitted while the input is empty. |
| `help?` | `string` |  | Help text under the input. |
| `placeholder?` | `string` |  | Placeholder text. |
| `minLength?` | `number` |  | Minimum length for text/password inputs. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L138)

### AdminActionInputType

The control used for an object action input.

```ts
type AdminActionInputType = 'text' | 'password' | 'textarea' | 'number' | 'boolean' | 'datetime';
```

`import { AdminActionInputType } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L135)

### AdminActionMeta

A bulk action, as the UI shows it.

```ts
interface AdminActionMeta {
    name: string;
    label: string;
    icon?: string | undefined;
    color: AdminColor;
    confirm?: string | undefined;
}
```

`import { AdminActionMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Action identifier, used in its endpoint URL. |
| `label` | `string` |  | Menu or button label. |
| `icon?` | `string | undefined` |  | Iconify icon name. |
| `color` | `AdminColor` |  | Button color. |
| `confirm?` | `string | undefined` |  | Confirmation text; `undefined` runs the action immediately. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L121)

### AdminActionResponse

Response of a bulk or object action.

```ts
interface AdminActionResponse {
    message: string;
    params?: Record<string, string | number>;
    key?: string;
    redirect?: string;
}
```

`import { AdminActionResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `message` | `string` |  | Message shown as a toast (English, or the action's own text). |
| `params?` | `Record<string, string | number>` |  | Values for the translated message, when the action's handler returned some (bulk actions always send `count`). |
| `key?` | `string` |  | Which translation to use under the action's key: `done` unless the handler chose another. |
| `redirect?` | `string` |  | Navigate here afterwards (object actions only). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L458)

### AdminBulkDeleteResponse

Response of a bulk delete.

```ts
interface AdminBulkDeleteResponse {
    deleted: number;
}
```

`import { AdminBulkDeleteResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `deleted` | `number` |  | Number of rows deleted. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L446)

### AdminBulkRestoreResponse

Response of `POST /api/_admin/:model/_restore`.

```ts
interface AdminBulkRestoreResponse {
    restored: number;
}
```

`import { AdminBulkRestoreResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `restored` | `number` |  | Number of rows taken out of the trash. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L452)

### AdminCardDataResponse

Response of `GET /api/_admin/_cards/<name>`: what the card's `data` loader returned.

```ts
interface AdminCardDataResponse {
    data: unknown;
}
```

`import { AdminCardDataResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `data` | `unknown` |  | The loader's result (JSON). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L432)

### AdminCardSize

Width of a dashboard card on wide screens: a quarter, half or the whole row.

```ts
type AdminCardSize = 'sm' | 'md' | 'lg';
```

`import { AdminCardSize } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L392)

### AdminChangeMessage

JSON stored in `admin_log_entry.change_message`.

```ts
interface AdminChangeMessage {
    fields?: string[];
    action?: string;
    inlines?: Record<string, {
        added: number;
        changed: number;
        deleted: number;
    }>;
    manyToMany?: string[];
    note?: string;
    trashed?: true;
    restored?: true;
    permanent?: true;
}
```

`import { AdminChangeMessage } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `fields?` | `string[]` |  | Changed field keys (`change`) or initial fields (`add`). |
| `action?` | `string` |  | Admin action name (`action`). |
| `inlines?` | `Record<string, { added: number, changed: number, deleted: number }>` |  | Inline child changes: `{ [inlineLabel]: { added, changed, deleted } }`. |
| `manyToMany?` | `string[]` |  | Many-to-many sets that were replaced. |
| `note?` | `string` |  | Free-form note, e.g. an action's result message. |
| `trashed?` | `true` |  | `delete` of a soft-delete model: the row was moved to the trash. |
| `restored?` | `true` |  | `change`: the row was taken out of the trash. |
| `permanent?` | `true` |  | `delete`: the row was deleted for good from the trash. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L473)

### AdminChoice

One option of a select (`GET /api/_admin/:model/_choices`, filter options).

```ts
interface AdminChoice {
    value: string | number;
    label: string;
}
```

`import { AdminChoice } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string | number` |  | The stored value (a primary key for relations). |
| `label` | `string` |  | Text shown for it. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L352)

### AdminColor

Semantic Nuxt UI colors usable for admin buttons.

```ts
type AdminColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral';
```

`import { AdminColor } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L52)

### adminComponentName

The registered name of an `app/admin/` component: `ColorPicker` → `AdminColorPicker`. A name that
already starts with `Admin` (e.g. from `app/admin/AdminStats.vue`) is kept as it is.

```ts
function adminComponentName(name: string): string;
```

`import { adminComponentName } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L47)

### AdminComponentRef

A reference to an `app/admin/` component, as the UI receives it.

```ts
interface AdminComponentRef {
    name: string;
    props?: Record<string, unknown> | undefined;
}
```

`import { AdminComponentRef } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Component name without the `Admin` prefix (see `adminComponentName`). |
| `props?` | `Record<string, unknown> | undefined` |  | Extra props for the component. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L36)

### AdminComputedColumnMeta

A computed list column (`listDisplay: [{ name, value }]`), as the UI renders it.

```ts
interface AdminComputedColumnMeta {
    name: string;
    label: string;
    component?: AdminComponentRef | undefined;
}
```

`import { AdminComputedColumnMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Key of the column; its values are in the list response's `computed`. |
| `label` | `string` |  | Column header. |
| `component?` | `AdminComponentRef | undefined` |  | Renders the value instead of the default text (gets `value`, `row` and `column`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L221)

### AdminCustomWidget

A widget rendered by your own Vue component from a layer's `app/admin/` folder, e.g.
`{ component: 'ColorPicker' }` for `app/admin/ColorPicker.vue` (registered as `<AdminColorPicker>`).
In forms it gets `v-model`, `field` and `disabled`; in list cells `value` and `field`. `props` are passed to both.

```ts
interface AdminCustomWidget {
    component: string;
    props?: Record<string, unknown>;
    cell?: string | false;
}
```

`import { AdminCustomWidget } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `component` | `string` |  | Component name without the `Admin` prefix: the file name in `app/admin/`, e.g. `ColorPicker`. |
| `props?` | `Record<string, unknown>` |  | Extra props for the component. |
| `cell?` | `string | false` | `the 'component'` | The component for list cells: another name, or `false` for the default text. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L23)

### AdminDateHierarchy

The date drill-down bar's state, returned with a list.

```ts
interface AdminDateHierarchy {
    field: string;
    level: AdminDateLevel;
    selected: {
        year?: number;
        month?: number;
        day?: number;
    };
    buckets: {
        value: number;
        count: number;
    }[];
}
```

`import { AdminDateHierarchy } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | `string` |  | The `dateHierarchy` field. |
| `level` | `AdminDateLevel` |  | Granularity of `buckets`; the drill-down stops at `day`. |
| `selected` | `{ year?: number, month?: number, day?: number }` |  | Currently selected parts, e.g. `{ year: 2026, month: 11 }`. |
| `buckets` | `{ value: number, count: number }[]` |  | The years, months or days that have rows, with their row counts. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L312)

### AdminDateLevel

A level of the date drill-down.

```ts
type AdminDateLevel = 'year' | 'month' | 'day';
```

`import { AdminDateLevel } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L309)

### AdminFieldMeta

One field of an admin model, as the UI renders it.

```ts
interface AdminFieldMeta {
    key: string;
    column: string;
    label: string;
    widget: AdminWidget;
    required: boolean;
    nullable: boolean;
    readonly: boolean;
    primary: boolean;
    maxLength?: number | undefined;
    enumValues?: string[] | undefined;
    relation?: AdminRelationMeta | undefined;
    help?: string | undefined;
    prepopulateFrom?: string | undefined;
    component?: AdminComponentRef | undefined;
    cellComponent?: AdminComponentRef | undefined;
}
```

`import { AdminFieldMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` |  | JS property name on the row. |
| `column` | `string` |  | SQL column name. |
| `label` | `string` |  | Form label, humanized from the key (`categoryId` → `Category`). |
| `widget` | `AdminWidget` |  | Form widget: the config's `widgets` entry, else inferred from the column. |
| `required` | `boolean` |  | Must be supplied on create. |
| `nullable` | `boolean` |  | The column accepts `null`. |
| `readonly` | `boolean` |  | Shown but not editable: listed in `readonlyFields`, generated, or a primary key with a default. |
| `primary` | `boolean` |  | The primary key column. |
| `maxLength?` | `number | undefined` |  | Maximum length of a `varchar` column. |
| `enumValues?` | `string[] | undefined` |  | Allowed values of an enum column. |
| `relation?` | `AdminRelationMeta | undefined` |  | Set for foreign-key fields. |
| `help?` | `string | undefined` |  | Help text shown under the form field (config `help`). |
| `prepopulateFrom?` | `string | undefined` |  | Auto-fill this field from another field while creating (config `prepopulatedFields`). |
| `component?` | `AdminComponentRef | undefined` |  | A custom widget component (config `widgets: { field: { component } }`); `widget` is then the inferred fallback. |
| `cellComponent?` | `AdminComponentRef | undefined` |  | The component for list cells, when the custom widget renders them too. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L65)

### AdminFieldsetMeta

A change-form section, as the UI renders it.

```ts
interface AdminFieldsetMeta {
    title: string;
    description?: string | undefined;
    fields: string[];
    collapsible: boolean;
    collapsed: boolean;
}
```

`import { AdminFieldsetMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` |  | Section heading (empty for the default single section). |
| `description?` | `string | undefined` |  | Text shown under the heading. |
| `fields` | `string[]` |  | Field keys in this section, in order. |
| `collapsible` | `boolean` |  | The section can be collapsed. |
| `collapsed` | `boolean` |  | Starts collapsed (only with `collapsible`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L162)

### AdminFilterMeta

A `listFilter` entry, resolved for the UI.

```ts
interface AdminFilterMeta {
    field: string;
    label: string;
    type: AdminFilterType;
    options?: AdminChoice[];
    relationModel?: string;
    nullable: boolean;
}
```

`import { AdminFilterMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | `string` |  | Field key being filtered. |
| `label` | `string` |  | Filter label. |
| `type` | `AdminFilterType` |  | Kind of filter. |
| `options?` | `AdminChoice[]` |  | Static options (`boolean` and `choices`). Relation options come from the target's `_choices`. |
| `relationModel?` | `string` |  | Target model slug for `relation` filters. |
| `nullable` | `boolean` |  | Offer an "is empty" option. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L105)

### AdminFilterType

How a list filter offers its options: yes/no (`boolean`), fixed enum values (`choices`), rows
of the related model (`relation`), distinct column values (`values`) or date presets (`date`).

```ts
type AdminFilterType = 'boolean' | 'choices' | 'relation' | 'values' | 'date';
```

`import { AdminFilterType } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L102)

### AdminFormContext

Change-form data beyond the row itself.

```ts
interface AdminFormContext {
    siteUrl: string | null;
    objectActions: string[];
    inlines: Record<string, AdminRow[]>;
    manyToMany: Record<string, (string | number)[]>;
    access?: AdminRowAccess;
}
```

`import { AdminFormContext } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `siteUrl` | `string | null` |  | The row's `viewOnSite` URL, or `null`. |
| `objectActions` | `string[]` |  | Object actions currently available for this row (their `visible` check passed). |
| `inlines` | `Record<string, AdminRow[]>` |  | Existing child rows per inline. |
| `manyToMany` | `Record<string, (string | number)[]>` |  | Selected target ids per many-to-many. |
| `access?` | `AdminRowAccess` |  | What the user may do with this row under the model's row-level policy; absent without one. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L546)

### AdminIndexCard

A dashboard card (`registerDashboardCard`) the user may see.

```ts
interface AdminIndexCard {
    name: string;
    component: AdminComponentRef;
    title?: string | undefined;
    size: AdminCardSize;
    hasData: boolean;
}
```

`import { AdminIndexCard } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Card identifier: its data is at `GET /api/_admin/_cards/<name>`. |
| `component` | `AdminComponentRef` |  | The card's component. |
| `title?` | `string | undefined` |  | Card heading; without one the component renders its own frame. |
| `size` | `AdminCardSize` |  | Width on wide screens. |
| `hasData` | `boolean` |  | The card has a `data` loader (fetch it from its endpoint). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L395)

### AdminIndexGroup

A sidebar group: its models and custom pages.

```ts
interface AdminIndexGroup {
    name: string;
    models: AdminIndexModel[];
    pages: AdminIndexPage[];
}
```

`import { AdminIndexGroup } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Group name, as configured (English). |
| `models` | `AdminIndexModel[]` |  | Models the user may view. |
| `pages` | `AdminIndexPage[]` |  | Custom pages the user may open. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L409)

### AdminIndexModel

One model on the admin dashboard.

```ts
interface AdminIndexModel {
    slug: string;
    icon: string;
    label: string;
    labelPlural: string;
    count: number;
    unmigrated?: boolean;
    permissions: AdminPermissions;
    access: import('./auth').AdminModelAccess;
}
```

`import { AdminIndexModel } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug` | `string` |  | URL segment (`/admin/<slug>`). |
| `icon` | `string` |  | Iconify icon name. |
| `label` | `string` |  | Singular label. |
| `labelPlural` | `string` |  | Plural label. |
| `count` | `number` |  | Number of rows. |
| `unmigrated?` | `boolean` |  | The table doesn't exist yet (no migration for a newly registered model); `count` is 0. |
| `permissions` | `AdminPermissions` |  | Which writes the signed-in user may make. |
| `access` | `import('./auth').AdminModelAccess` |  | Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L360)

### AdminIndexPage

A custom admin page (`registerAdminPage`) in the sidebar.

```ts
interface AdminIndexPage {
    path: string;
    to: string;
    label: string;
    icon: string;
}
```

`import { AdminIndexPage } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Path under `/admin`, e.g. `blog-insights` for `/admin/blog-insights`. |
| `to` | `string` |  | Where the link goes (`/admin/<path>`). |
| `label` | `string` |  | Link text. |
| `icon` | `string` |  | Iconify icon name. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L380)

### AdminIndexResponse

The admin dashboard (`GET /api/_admin`): the models and pages the user may see, by sidebar group, and the dashboard cards.

```ts
interface AdminIndexResponse {
    groups: AdminIndexGroup[];
    cards: AdminIndexCard[];
    deniedPages?: string[];
}
```

`import { AdminIndexResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `groups` | `AdminIndexGroup[]` |  | Sidebar groups with their models and pages. |
| `cards` | `AdminIndexCard[]` |  | Dashboard cards, in display order. |
| `deniedPages?` | `string[]` |  | Paths (under `/admin/`) of registered pages the user lacks the permission for. They are not in `groups`; the admin's route middleware refuses them. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L419)

### AdminInlineFormRow

Client-side state of one inline row on the change form.

```ts
interface AdminInlineFormRow {
    key: string;
    pk?: string | number;
    values: Record<string, unknown>;
    deleted: boolean;
}
```

`import { AdminInlineFormRow } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` |  | Stable key for rendering. |
| `pk?` | `string | number` |  | Primary key of an existing child row; absent for new rows. |
| `values` | `Record<string, unknown>` |  | Form-widget values (see `adminToFormValue`). |
| `deleted` | `boolean` |  | Existing row marked for deletion on save. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L560)

### AdminInlineMeta

An inline (child rows edited on the parent's change form), as the UI renders it.

```ts
interface AdminInlineMeta {
    name: string;
    label: string;
    model: string | null;
    primaryKey: string;
    fkField: string;
    fields: AdminFieldMeta[];
    extra: number;
    displayField: string;
}
```

`import { AdminInlineMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Stable key used in payloads (the child table name unless configured). |
| `label` | `string` |  | Section title. |
| `model` | `string | null` |  | Admin slug of the child model when registered (for "open" links). |
| `primaryKey` | `string` |  | JS key of the child table's primary key. |
| `fkField` | `string` |  | Child field pointing at the parent. |
| `fields` | `AdminFieldMeta[]` |  | Editable child fields, in display order (the FK and primary key are omitted). |
| `extra` | `number` |  | Blank rows offered for new children. |
| `displayField` | `string` |  | Child field used to label a row. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L176)

### AdminInlineRow

One inline child row in a save payload.

```ts
interface AdminInlineRow {
    pk?: string | number | undefined;
    values: Record<string, unknown>;
}
```

`import { AdminInlineRow } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `pk?` | `string | number | undefined` |  | Primary key of an existing child row; absent for new rows. |
| `values` | `Record<string, unknown>` |  | The child's field values. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L530)

### AdminListResponse

One page of a model's list (`GET /api/_admin/:model`).

```ts
interface AdminListResponse {
    items: AdminRow[];
    total: number;
    page: number;
    perPage: number;
    labels: Record<string, Record<string, string>>;
    dateHierarchy: AdminDateHierarchy | null;
    access?: Record<string, AdminRowAccess>;
    siteUrls: Record<string, string>;
    computed: Record<string, Record<string, unknown>>;
}
```

`import { AdminListResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `AdminRow[]` |  | Rows on this page. |
| `total` | `number` |  | Rows matching the search and filters, across every page. |
| `page` | `number` |  | This page's number (1-based). |
| `perPage` | `number` |  | Page size used. |
| `labels` | `Record<string, Record<string, string>>` |  | Display labels for relation columns: `{ [fieldKey]: { [id]: label } }`. |
| `dateHierarchy` | `AdminDateHierarchy | null` |  | The date drill-down, or `null` when the model has no `dateHierarchy`. |
| `access?` | `Record<string, AdminRowAccess>` |  | Per-row permissions, `{ [primaryKey]: { change, delete } }`, when the model has a row-level policy that applies to this user; absent otherwise (the model-level permissions decide). |
| `siteUrls` | `Record<string, string>` |  | `viewOnSite` URLs by primary key, when configured. |
| `computed` | `Record<string, Record<string, unknown>>` |  | Computed column values by primary key, then column name: `{ [id]: { comments: 3 } }`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L327)

### AdminLogEntry

One admin history entry, as the history endpoints return it.

```ts
interface AdminLogEntry {
    id: number;
    actionTime: string;
    userId: string | null;
    userLabel: string | null;
    model: string;
    modelLabel: string;
    objectId: string;
    objectRepr: string;
    actionFlag: AdminActionFlag;
    changeMessage: AdminChangeMessage | null;
    changes?: Record<string, [
        unknown,
        unknown
    ]>;
    source?: 'history';
}
```

`import { AdminLogEntry } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `number` |  | Entry id. |
| `actionTime` | `string` |  | When it happened (ISO 8601). |
| `userId` | `string | null` |  | The acting user, or `null` if unknown or deleted. |
| `userLabel` | `string | null` |  | The acting user's name or email. |
| `model` | `string` |  | Admin slug of the model. |
| `modelLabel` | `string` |  | The model's label (the slug when it is no longer registered). |
| `objectId` | `string` |  | Primary key of the object. |
| `objectRepr` | `string` |  | How the object was shown when the entry was written. |
| `actionFlag` | `AdminActionFlag` |  | What happened. |
| `changeMessage` | `AdminChangeMessage | null` |  | Details: changed fields, action name, inline counts. |
| `changes?` | `Record<string, [unknown, unknown]>` |  | Field-level changes from the model's change history (`defineModelMeta(table, { history })`): `{ field: [before, after] }`. Present on an object's history page for models that record it. |
| `source?` | `'history'` |  | `history`: the entry comes from the model's change history only (a write made outside the admin). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L493)

### AdminLogResponse

Response of the history endpoint (`GET /api/_admin/_log`).

```ts
interface AdminLogResponse {
    entries: AdminLogEntry[];
}
```

`import { AdminLogResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `entries` | `AdminLogEntry[]` |  | Entries, newest first. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L524)

### AdminManyToManyMeta

A many-to-many field, as the UI renders it.

```ts
interface AdminManyToManyMeta {
    name: string;
    label: string;
    target: string;
    help?: string | undefined;
}
```

`import { AdminManyToManyMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Stable key used in payloads (the join table name unless configured). |
| `label` | `string` |  | Field label. |
| `target` | `string` |  | Admin slug of the target model (options come from its `_choices`). |
| `help?` | `string | undefined` |  | Help text under the field. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L196)

### AdminModelAccess

Effective admin permissions of one user on one model.

```ts
interface AdminModelAccess {
    view: boolean;
    add: boolean;
    change: boolean;
    delete: boolean;
}
```

`import { AdminModelAccess } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `view` | `boolean` |  | May list and open the model's rows (also true with `change`). |
| `add` | `boolean` |  | May create rows. |
| `change` | `boolean` |  | May edit rows and run the model's actions. |
| `delete` | `boolean` |  | May delete rows. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L62)

### AdminModelMeta

Everything the admin UI needs to render one model (`GET /api/_admin/:model/_meta`).

```ts
interface AdminModelMeta {
    slug: string;
    icon: string;
    label: string;
    labelPlural: string;
    group: string;
    primaryKey: string;
    displayField: string;
    perPage: number;
    ordering: string[];
    listDisplay: string[];
    computedColumns: AdminComputedColumnMeta[];
    panels: AdminPanelMeta[];
    searchFields: string[];
    permissions: AdminPermissions;
    access: import('./auth').AdminModelAccess;
    fields: AdminFieldMeta[];
    fieldsets: AdminFieldsetMeta[];
    listFilter: AdminFilterMeta[];
    dateHierarchy: string | null;
    softDelete: string | null;
    canHardDelete: boolean;
    fullTextSearch: boolean;
    ownerField: string | null;
    listEditable: string[];
    actions: AdminActionMeta[];
    objectActions: AdminObjectActionMeta[];
    inlines: AdminInlineMeta[];
    manyToMany: AdminManyToManyMeta[];
    viewOnSite: boolean;
}
```

`import { AdminModelMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug` | `string` |  | URL segment (`/admin/<slug>`). |
| `icon` | `string` |  | Iconify icon name, e.g. `i-lucide-file-text`. |
| `label` | `string` |  | Singular label. |
| `labelPlural` | `string` |  | Plural label. |
| `group` | `string` |  | Sidebar group. |
| `primaryKey` | `string` |  | JS key of the primary key. |
| `displayField` | `string` |  | Field used to label a row. |
| `perPage` | `number` |  | List page size. |
| `ordering` | `string[]` |  | Default list order (`-field` is descending). Default: newest primary key first. |
| `listDisplay` | `string[]` |  | Columns shown in the list: field keys and computed column names, in order. |
| `computedColumns` | `AdminComputedColumnMeta[]` |  | The computed columns among `listDisplay`. |
| `panels` | `AdminPanelMeta[]` |  | Edit-page panels. |
| `searchFields` | `string[]` |  | Fields the search box matches. |
| `permissions` | `AdminPermissions` |  | Which writes the signed-in user may make. |
| `access` | `import('./auth').AdminModelAccess` |  | Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). |
| `fields` | `AdminFieldMeta[]` |  | Every non-excluded field, in `fields` order (then table order). |
| `fieldsets` | `AdminFieldsetMeta[]` |  | Change-form sections; one untitled section with every field when `fieldsets` isn't configured. |
| `listFilter` | `AdminFilterMeta[]` |  | List filters. |
| `dateHierarchy` | `string | null` |  | Date field used for the year → month → day drill-down. |
| `softDelete` | `string | null` |  | The soft-delete field when the model has soft delete (`defineModelMeta(table, { softDelete })`): deleting moves rows to a trash. `null` otherwise. |
| `canHardDelete` | `boolean` |  | The signed-in user may delete rows of a soft-delete model for good (`<app>.hard_delete_<model>`). |
| `fullTextSearch` | `boolean` |  | The model has a full-text search vector: the search box matches it, best matches first. |
| `ownerField` | `string | null` |  | The owner field of the model's row-level policy (`assignOwner`), for the list's "Mine" toggle; `null` without one. |
| `listEditable` | `string[]` |  | Fields edited in place in the list. |
| `actions` | `AdminActionMeta[]` |  | Bulk actions. |
| `objectActions` | `AdminObjectActionMeta[]` |  | Change-form buttons. |
| `inlines` | `AdminInlineMeta[]` |  | Inlines on the change form. |
| `manyToMany` | `AdminManyToManyMeta[]` |  | Many-to-many fields on the change form. |
| `viewOnSite` | `boolean` |  | The model has a `viewOnSite` function. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L244)

### AdminObjectActionMeta

An object action (a change-form button), as the UI shows it.

```ts
interface AdminObjectActionMeta extends AdminActionMeta {
    inputs: AdminActionInput[];
}
```

`import { AdminObjectActionMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `inputs` | `AdminActionInput[]` |  | Inputs asked for in a modal before running; empty when none. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L156)

### AdminPanelMeta

An edit-page panel (`panels: [{ component, position }]`), as the UI renders it.

```ts
interface AdminPanelMeta {
    component: AdminComponentRef;
    position: AdminPanelPosition;
    title?: string | undefined;
}
```

`import { AdminPanelMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `component` | `AdminComponentRef` |  | The panel's component (gets `row`, `meta` and `refresh`). |
| `position` | `AdminPanelPosition` |  | Where it goes. |
| `title?` | `string | undefined` |  | Card heading; without one the component renders its own frame. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L234)

### AdminPanelPosition

Where an edit-page panel goes: the right-hand column, or under the form.

```ts
type AdminPanelPosition = 'sidebar' | 'below';
```

`import { AdminPanelPosition } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L231)

### AdminPermissions

Which writes a model allows (the config's `permissions`, narrowed to the user in API responses).

```ts
interface AdminPermissions {
    create: boolean;
    update: boolean;
    delete: boolean;
}
```

`import { AdminPermissions } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `create` | `boolean` |  | Rows can be created. |
| `update` | `boolean` |  | Rows can be edited. |
| `delete` | `boolean` |  | Rows can be deleted. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L208)

### AdminRelatedPayload

Inline and many-to-many changes sent with a create or update from the change form.

```ts
interface AdminRelatedPayload {
    inlines?: Record<string, {
        rows: AdminInlineRow[];
        deleted: (string | number)[];
    }> | undefined;
    manyToMany?: Record<string, (string | number)[]> | undefined;
}
```

`import { AdminRelatedPayload } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `inlines?` | `Record<string, { rows: AdminInlineRow[], deleted: (string | number)[] }> | undefined` |  | Per inline name: rows to create or update, and primary keys of rows to delete. |
| `manyToMany?` | `Record<string, (string | number)[]> | undefined` |  | Per many-to-many name: the full set of selected target ids (replaces the current set). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L572)

### AdminRelationMeta

The table a foreign-key field points at.

```ts
interface AdminRelationMeta {
    model: string | null;
    table: string;
    numeric: boolean;
}
```

`import { AdminRelationMeta } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `model` | `string | null` |  | Admin slug of the referenced model, or `null` if it isn't registered. |
| `table` | `string` |  | SQL name of the referenced table. |
| `numeric` | `boolean` |  | The foreign-key column holds numbers (vs. strings). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L55)

### AdminRow

A row as the admin API sends it: field key to JSON value.

```ts
type AdminRow = Record<string, unknown>;
```

`import { AdminRow } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L324)

### AdminRowAccess

What the current user may do with one row, under the model's row-level policy.

```ts
interface AdminRowAccess {
    change: boolean;
    delete: boolean;
}
```

`import { AdminRowAccess } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `change` | `boolean` |  | May change it. |
| `delete` | `boolean` |  | May delete it. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L538)

### AdminValidationIssue

One field-level problem in a 422 response's `data.issues`.

```ts
interface AdminValidationIssue {
    path: string;
    message: string;
}
```

`import { AdminValidationIssue } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Field key (`''` for a row-level error). |
| `message` | `string` |  | Human-readable message. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L438)

### AdminWidget

Admin metadata contract shared by the Nitro endpoints and the `/admin` UI.

```ts
type AdminWidget = 'text' | 'textarea' | 'number' | 'boolean' | 'datetime' | 'date' | 'select' | 'relation' | 'rawId' | 'json' | 'file';
```

`import { AdminWidget } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L5)

## See also

- [API reference](index.md)
