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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L69)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L59)

### AdminActionError

Throw from an action handler to show `message` to the admin (HTTP 400) instead of a server error.

```ts
class AdminActionError extends Error {
    override name;
}
```

`import { AdminActionError } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L38)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L43)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L23)

### adminConfigProblems

Problems with field names in `config`, e.g. `listDisplay: unknown field "in_stock" (did you mean "inStock"?)`.

```ts
function adminConfigProblems<T extends PgTable>(table: T, config: AdminModelConfig<T>): string[];
```

`import { adminConfigProblems } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/checks.ts#L18)

### AdminCustomPermission

Extra permission beyond view/add/change/delete, e.g. `'publish_post'` → `blog.publish_post`.

```ts
type AdminCustomPermission = string | {
    codename: string;
    name?: string;
};
```

`import { AdminCustomPermission } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L21)

### AdminDatabase

Drizzle database handed to action handlers (the project's `useDB()` instance).

```ts
type AdminDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
```

`import { AdminDatabase } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L35)

### AdminField

JS property names of a table's selected row (not SQL column names).

```ts
type AdminField<T extends PgTable> = Extract<keyof T['$inferSelect'], string>;
```

`import { AdminField } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L15)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L137)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L154)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/log.ts#L11)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L173)

### AdminModelConfig

Options for `registerAdminModel`. Field names are type-checked against the table.

```ts
interface AdminModelConfig<T extends PgTable = PgTable> {
    slug?: string;
    label?: string;
    labelPlural?: string;
    group?: string;
    listDisplay?: AdminField<T>[];
    searchFields?: AdminField<T>[];
    ordering?: AdminOrdering<T>[];
    readonlyFields?: AdminField<T>[];
    exclude?: AdminField<T>[];
    displayField?: AdminField<T>;
    perPage?: number;
    icon?: string;
    help?: Partial<Record<AdminField<T>, string>>;
    prepopulatedFields?: Partial<Record<AdminField<T>, AdminField<T>>>;
    widgets?: Partial<Record<AdminField<T>, AdminWidget>>;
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
}
```

`import { AdminModelConfig } from '@knit-framework/core/admin'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug?` | `string` |  | URL segment, e.g. `/admin/<slug>`. Defaults to the SQL table name. |
| `label?` | `string` |  | Singular human label. Defaults to a title-cased table name. |
| `labelPlural?` | `string` |  | Plural human label. Defaults to `label + "s"`. |
| `group?` | `string` |  | Sidebar group. Defaults to the table-name prefix before `_`. |
| `listDisplay?` | `AdminField<T>[]` |  | Columns shown in the list view. Defaults to all non-excluded fields. |
| `searchFields?` | `AdminField<T>[]` |  | Fields matched with ILIKE by the list view search box. |
| `ordering?` | `AdminOrdering<T>[]` |  | Default ordering; prefix with `-` for descending. |
| `readonlyFields?` | `AdminField<T>[]` |  | Shown but not editable in forms. |
| `exclude?` | `AdminField<T>[]` |  | Hidden from list and forms entirely. |
| `displayField?` | `AdminField<T>` |  | Field used to represent a row, e.g. in foreign-key selects. |
| `perPage?` | `number` | `25` | Page size for the list view. |
| `icon?` | `string` |  | Iconify icon for navigation, e.g. `i-lucide-file-text`. Defaults to `i-lucide-table-2`. |
| `help?` | `Partial<Record<AdminField<T>, string>>` |  | Help text rendered under each form field. |
| `prepopulatedFields?` | `Partial<Record<AdminField<T>, AdminField<T>>>` |  | Fill a field from another while creating, slugified. |
| `widgets?` | `Partial<Record<AdminField<T>, AdminWidget>>` |  | Override the form widget inferred from the column type. |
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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L201)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L114)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L88)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L108)

### AdminOrdering

A field name for ascending order, or `-field` for descending.

```ts
type AdminOrdering<T extends PgTable> = AdminField<T> | `-${AdminField<T>}`;
```

`import { AdminOrdering } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L18)

### getAdminModel

The registered admin model with this slug, or `undefined`.

```ts
function getAdminModel(slug: string): RegisteredAdminModel | undefined;
```

`import { getAdminModel } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L376)

### getAdminModels

Every registered admin model, in registration order.

```ts
function getAdminModels(): RegisteredAdminModel[];
```

`import { getAdminModels } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L371)

### logAdminEntries

Inserts history entries. Failures are logged, never thrown: history must not break a write.

```ts
async function logAdminEntries(db: AdminDatabase, entries: AdminLogInput[]): Promise<void>;
```

`import { logAdminEntries } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/log.ts#L64)

### manyToMany

Typed `manyToMany` entry: field names are checked against the join table.

```ts
function manyToMany<J extends PgTable>(through: J, config: Omit<AdminManyToMany<J>, 'through'>): AdminManyToMany;
```

`import { manyToMany } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L196)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L343)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L273)

### tabularInline

Typed `inlines` entry: field names are checked against the child table.

```ts
function tabularInline<C extends PgTable>(table: C, config: Omit<AdminInline<C>, 'table'>): AdminInline;
```

`import { tabularInline } from '@knit-framework/core/admin'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/admin/registry.ts#L191)

## `@knit-framework/core/admin/types`

### AdminActionFlag

What a history entry records: a create, a change, a delete or an action run.

```ts
type AdminActionFlag = 'add' | 'change' | 'delete' | 'action';
```

`import { AdminActionFlag } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L337)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L101)

### AdminActionInputType

The control used for an object action input.

```ts
type AdminActionInputType = 'text' | 'password' | 'textarea' | 'number' | 'boolean' | 'datetime';
```

`import { AdminActionInputType } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L98)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L84)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L325)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L319)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L340)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L277)

### AdminColor

Semantic Nuxt UI colors usable for admin buttons.

```ts
type AdminColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral';
```

`import { AdminColor } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L19)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L239)

### AdminDateLevel

A level of the date drill-down.

```ts
type AdminDateLevel = 'year' | 'month' | 'day';
```

`import { AdminDateLevel } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L236)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L32)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L125)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L68)

### AdminFilterType

How a list filter offers its options: yes/no (`boolean`), fixed enum values (`choices`), rows
of the related model (`relation`), distinct column values (`values`) or date presets (`date`).

```ts
type AdminFilterType = 'boolean' | 'choices' | 'relation' | 'values' | 'date';
```

`import { AdminFilterType } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L65)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L400)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L285)

### AdminIndexResponse

The admin dashboard (`GET /api/_admin`): the models the user may view, by sidebar group.

```ts
interface AdminIndexResponse {
    groups: {
        name: string;
        models: AdminIndexModel[];
    }[];
}
```

`import { AdminIndexResponse } from '@knit-framework/core/admin/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `groups` | `{ name: string, models: AdminIndexModel[] }[]` |  | Sidebar groups with their models. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L305)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L414)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L139)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L384)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L254)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L354)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L378)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L159)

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
    searchFields: string[];
    permissions: AdminPermissions;
    access: import('./auth').AdminModelAccess;
    fields: AdminFieldMeta[];
    fieldsets: AdminFieldsetMeta[];
    listFilter: AdminFilterMeta[];
    dateHierarchy: string | null;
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
| `listDisplay` | `string[]` |  | Columns shown in the list. |
| `searchFields` | `string[]` |  | Fields the search box matches. |
| `permissions` | `AdminPermissions` |  | Which writes the signed-in user may make. |
| `access` | `import('./auth').AdminModelAccess` |  | Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). |
| `fields` | `AdminFieldMeta[]` |  | Every non-excluded field, in `fields` order (then table order). |
| `fieldsets` | `AdminFieldsetMeta[]` |  | Change-form sections; one untitled section with every field when `fieldsets` isn't configured. |
| `listFilter` | `AdminFilterMeta[]` |  | List filters. |
| `dateHierarchy` | `string | null` |  | Date field used for the year → month → day drill-down. |
| `ownerField` | `string | null` |  | The owner field of the model's row-level policy (`assignOwner`), for the list's "Mine" toggle; `null` without one. |
| `listEditable` | `string[]` |  | Fields edited in place in the list. |
| `actions` | `AdminActionMeta[]` |  | Bulk actions. |
| `objectActions` | `AdminObjectActionMeta[]` |  | Change-form buttons. |
| `inlines` | `AdminInlineMeta[]` |  | Inlines on the change form. |
| `manyToMany` | `AdminManyToManyMeta[]` |  | Many-to-many fields on the change form. |
| `viewOnSite` | `boolean` |  | The model has a `viewOnSite` function. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L184)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L119)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L171)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L426)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L22)

### AdminRow

A row as the admin API sends it: field key to JSON value.

```ts
type AdminRow = Record<string, unknown>;
```

`import { AdminRow } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L251)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L392)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L311)

### AdminWidget

Admin metadata contract shared by the Nitro endpoints and the `/admin` UI.

```ts
type AdminWidget = 'text' | 'textarea' | 'number' | 'boolean' | 'datetime' | 'date' | 'select' | 'relation' | 'rawId' | 'json' | 'file';
```

`import { AdminWidget } from '@knit-framework/core/admin/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/admin.ts#L5)

## See also

- [API reference](index.md)
