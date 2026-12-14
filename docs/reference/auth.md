# Auth and permissions

The BetterAuth instance, sessions, access checks, permission management and API tokens. For concepts and examples, read the [guide](../auth.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/auth`

### ADMIN_ROLE

BetterAuth role that makes a user a superuser: every permission, full admin access.

```ts
const ADMIN_ROLE: "admin"
```

`import { ADMIN_ROLE } from '@knit-framework/core/auth'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L10)

### AuthSession

A signed-in session: `{ user, session, access }`, where `access` holds the user's effective permissions.

```ts
type AuthSession = KnitAuth['$Infer']['Session'];
```

`import { AuthSession } from '@knit-framework/core/auth'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/auth.ts#L277)

### CLIENT_IP_HEADER

Request header the Nitro auth route sets to the client IP (used by rate limiting).

```ts
const CLIENT_IP_HEADER: "x-knit-client-ip"
```

`import { CLIENT_IP_HEADER } from '@knit-framework/core/auth'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/auth.ts#L20)

### hasRole

BetterAuth stores multiple roles as a comma-separated string.

```ts
function hasRole(role: string | null | undefined, wanted: string): boolean;
```

`import { hasRole } from '@knit-framework/core/auth'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L33)

### KnitAuth

The Better Auth instance Knit configures, as returned by `useAuth()` on the server.

```ts
type KnitAuth = ReturnType<typeof createAuth<Record<string, unknown>>>;
```

`import { KnitAuth } from '@knit-framework/core/auth'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/auth.ts#L275)

### signUpAllowed

> **Experimental.** May change in a minor release; the changelog says when it does.

Whether visitors may create their own account: only with the account pages on
(`knit.accounts.enabled`) and `knit.accounts.allowSignup: true`. The same rule closes
`/accounts/signup`, BetterAuth's `POST /api/auth/sign-up/email` and sign-up through social and
OpenID Connect providers (they then sign in existing users only). The admin's Add user, the
setup wizard and `pnpm manage createsuperuser` are not affected.

```ts
function signUpAllowed(accounts: SignUpSettings | undefined): boolean;
```

`import { signUpAllowed } from '@knit-framework/core/auth'`

| Parameter | Type | Description |
| --- | --- | --- |
| `accounts` | `SignUpSettings | undefined` | `knit.accounts` from the app config. |

**Example**

```ts
signUpAllowed(useAppConfig().knit?.accounts) // false unless both are on
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/sign-in.ts#L86)

### SignUpSettings

> **Experimental.** May change in a minor release; the changelog says when it does.

The account settings that decide sign-up (`app.config.ts` → `knit.accounts`).

```ts
interface SignUpSettings {
    enabled?: boolean | undefined;
    allowSignup?: boolean | undefined;
}
```

`import { SignUpSettings } from '@knit-framework/core/auth'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled?` | `boolean | undefined` |  | The account pages under `/accounts`. Default: `true`. |
| `allowSignup?` | `boolean | undefined` |  | Visitors may create their own account. Default: `false`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/sign-in.ts#L69)

### STAFF_ROLE

BetterAuth role that lets a user enter the admin, limited by their permissions.

```ts
const STAFF_ROLE: "staff"
```

`import { STAFF_ROLE } from '@knit-framework/core/auth'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L12)

## `@knit-framework/core/auth/types`

### accessCanEnterAdmin

Superusers, and staff holding at least one permission, may enter the admin.

```ts
function accessCanEnterAdmin(access: AuthAccess | null | undefined): boolean;
```

`import { accessCanEnterAdmin } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L56)

### accessHasPerm

True if the permission is held; superusers hold every permission.

```ts
function accessHasPerm(access: AuthAccess | null | undefined, perm: KnitPermissionInput): boolean;
```

`import { accessHasPerm } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L45)

### accessHasPerms

True only if every permission is held.

```ts
function accessHasPerms(access: AuthAccess | null | undefined, perms: readonly KnitPermissionInput[]): boolean;
```

`import { accessHasPerms } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L51)

### ADMIN_ROLE

BetterAuth role that makes a user a superuser: every permission, full admin access.

```ts
const ADMIN_ROLE: "admin"
```

`import { ADMIN_ROLE } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L10)

### adminModelAccess

The user's access to one admin model; `change` implies `view`.

```ts
function adminModelAccess(access: AuthAccess | null | undefined, tableName: string): AdminModelAccess;
```

`import { adminModelAccess } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L119)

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

`import { AdminModelAccess } from '@knit-framework/core/auth/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `view` | `boolean` |  | May list and open the model's rows (also true with `change`). |
| `add` | `boolean` |  | May create rows. |
| `change` | `boolean` |  | May edit rows and run the model's actions. |
| `delete` | `boolean` |  | May delete rows. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L62)

### AuthAccess

A user's effective access, computed on the server and exposed on the session as `access`.

```ts
interface AuthAccess {
    isSuperuser: boolean;
    isStaff: boolean;
    permissions: string[];
}
```

`import { AuthAccess } from '@knit-framework/core/auth/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `isSuperuser` | `boolean` |  | Role `admin` (and not banned): implicitly holds every permission. |
| `isStaff` | `boolean` |  | Role `staff` (or superuser): may enter the admin, limited by permissions. |
| `permissions` | `string[]` |  | Effective permissions as `<app>.<codename>` strings, from direct grants and groups. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L20)

### getAppLabels

The app labels registered with `setAppLabels`, longest first.

```ts
function getAppLabels(): readonly string[];
```

`import { getAppLabels } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L87)

### hardDeletePermission

`'blog_post'` → `blog.hard_delete_post`: the permission `useModel(table).hardDelete()` needs for a
soft-delete model (created at startup for every registered soft-delete model).

```ts
function hardDeletePermission(tableName: string): string;
```

`import { hardDeletePermission } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L113)

### hasRole

BetterAuth stores multiple roles as a comma-separated string.

```ts
function hasRole(role: string | null | undefined, wanted: string): boolean;
```

`import { hasRole } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L33)

### hasSessionCookie

Whether a `Cookie` header carries a BetterAuth session cookie. Without one nobody is signed in,
so the session needs no lookup.

```ts
function hasSessionCookie(cookieHeader: string | null | undefined): boolean;
```

`import { hasSessionCookie } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L235)

### KnitAppLabel

Union of the project's app labels (`'auth' | 'blog' | …`); `string` outside a project.

```ts
type KnitAppLabel = 'auth' | 'blog' | … // string outside a project
```

`import { KnitAppLabel } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L44)

### KnitPermission

Every model permission of the project (`<label>.<view|add|change|delete>_<model>`), from the
table names of the merged schema. `string` outside a project.

```ts
type KnitPermission = 'blog.view_post' | 'blog.add_post' | … // string outside a project
```

`import { KnitPermission } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L100)

### KnitPermissionInput

What permission parameters accept: the known model permissions (for autocompletion) and any
other string, because custom permissions (`registerAdminModel(…, { customPermissions })`) are
only known at runtime.

```ts
type KnitPermissionInput = KnitPermission | (string & {});
```

`import { KnitPermissionInput } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L111)

### MODEL_ACTIONS

The four permissions Knit creates for every registered admin model.

```ts
const MODEL_ACTIONS: readonly ["view", "add", "change", "delete"]
```

`import { MODEL_ACTIONS } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L15)

### ModelAction

One of the default model permissions: `view`, `add`, `change` or `delete`.

```ts
type ModelAction = (typeof MODEL_ACTIONS)[number];
```

`import { ModelAction } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L17)

### modelIdentity

`blog_post` → `{ app: 'blog', model: 'post' }`. The app is the longest registered label the
table name starts with (`shop_orders_item` → `shop_orders` / `item`); without registered labels,
the part before the first `_`. Tables without a prefix belong to `general`.

```ts
function modelIdentity(tableName: string): {
    app: string;
    model: string;
};
```

`import { modelIdentity } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L96)

### modelPermission

`('blog_post', 'change')` → `blog.change_post`.

```ts
function modelPermission(tableName: string, action: ModelAction): string;
```

`import { modelPermission } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L104)

### NO_ACCESS

The access of an anonymous or banned user: no permissions, not staff, not superuser.

```ts
const NO_ACCESS: AuthAccess
```

`import { NO_ACCESS } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L30)

### PermissionInfo

One row of `auth_permission`, as returned by the permission endpoints.

```ts
interface PermissionInfo {
    id: number;
    app: string;
    model: string | null;
    codename: string;
    perm: string;
    name: string;
}
```

`import { PermissionInfo } from '@knit-framework/core/auth/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `number` |  | Row id. |
| `app` | `string` |  | App label, e.g. `blog`. |
| `model` | `string | null` |  | Model name within the app, e.g. `post`; `null` for app-wide permissions. |
| `codename` | `string` |  | e.g. `change_post`, `publish_post`. |
| `perm` | `string` |  | `<app>.<codename>` |
| `name` | `string` |  | Human description, e.g. "Can change post". |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L126)

### setAppLabels

Registers the project's app labels, one or more per layer, from
`knit: { app }` or the layer name. Done at startup on the server and in the browser; the build
checks that every table is named `<label>_<model>`.

```ts
function setAppLabels(labels: readonly string[]): void;
```

`import { setAppLabels } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L81)

### STAFF_ROLE

BetterAuth role that lets a user enter the admin, limited by their permissions.

```ts
const STAFF_ROLE: "staff"
```

`import { STAFF_ROLE } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L12)

### withRole

Adds or removes one role in BetterAuth's comma-separated role string.

```ts
function withRole(role: string | null | undefined, name: string, enabled: boolean): string;
```

`import { withRole } from '@knit-framework/core/auth/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L38)

## `@knit-framework/core/permissions`

### accessCanEnterAdmin

Superusers, and staff holding at least one permission, may enter the admin.

```ts
function accessCanEnterAdmin(access: AuthAccess | null | undefined): boolean;
```

`import { accessCanEnterAdmin } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L56)

### accessHasPerm

True if the permission is held; superusers hold every permission.

```ts
function accessHasPerm(access: AuthAccess | null | undefined, perm: KnitPermissionInput): boolean;
```

`import { accessHasPerm } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L45)

### accessHasPerms

True only if every permission is held.

```ts
function accessHasPerms(access: AuthAccess | null | undefined, perms: readonly KnitPermissionInput[]): boolean;
```

`import { accessHasPerms } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L51)

### addUserToGroup

Adds one group membership if missing.

```ts
async function addUserToGroup<T extends Record<string, unknown>>(db: Db<T>, userId: string, groupId: number): Promise<void>;
```

`import { addUserToGroup } from '@knit-framework/core/permissions'`

**Example**

```ts
await addUserToGroup(db, user.id, editors.id)
await userHasPerm(db, user, 'blog.publish_post') // true
```

**Example**

```ts
await addUserToGroup(db, user.id, editors.id)
await userHasPerm(db, user, 'blog.publish_post') // true
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L293)

### ADMIN_ROLE

BetterAuth role that makes a user a superuser: every permission, full admin access.

```ts
const ADMIN_ROLE: "admin"
```

`import { ADMIN_ROLE } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L10)

### adminModelAccess

The user's access to one admin model; `change` implies `view`.

```ts
function adminModelAccess(access: AuthAccess | null | undefined, tableName: string): AdminModelAccess;
```

`import { adminModelAccess } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L119)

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

`import { AdminModelAccess } from '@knit-framework/core/permissions'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `view` | `boolean` |  | May list and open the model's rows (also true with `change`). |
| `add` | `boolean` |  | May create rows. |
| `change` | `boolean` |  | May edit rows and run the model's actions. |
| `delete` | `boolean` |  | May delete rows. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L62)

### AuthAccess

A user's effective access, computed on the server and exposed on the session as `access`.

```ts
interface AuthAccess {
    isSuperuser: boolean;
    isStaff: boolean;
    permissions: string[];
}
```

`import { AuthAccess } from '@knit-framework/core/permissions'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `isSuperuser` | `boolean` |  | Role `admin` (and not banned): implicitly holds every permission. |
| `isStaff` | `boolean` |  | Role `staff` (or superuser): may enter the admin, limited by permissions. |
| `permissions` | `string[]` |  | Effective permissions as `<app>.<codename>` strings, from direct grants and groups. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L20)

### hasRole

BetterAuth stores multiple roles as a comma-separated string.

```ts
function hasRole(role: string | null | undefined, wanted: string): boolean;
```

`import { hasRole } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L33)

### listPermissions

Every permission row, ordered by app, model and codename.

```ts
async function listPermissions<T extends Record<string, unknown>>(db: Db<T>): Promise<PermissionInfo[]>;
```

`import { listPermissions } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L142)

### MODEL_ACTIONS

The four permissions Knit creates for every registered admin model.

```ts
const MODEL_ACTIONS: readonly ["view", "add", "change", "delete"]
```

`import { MODEL_ACTIONS } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L15)

### ModelAction

One of the default model permissions: `view`, `add`, `change` or `delete`.

```ts
type ModelAction = (typeof MODEL_ACTIONS)[number];
```

`import { ModelAction } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L17)

### modelIdentity

`blog_post` → `{ app: 'blog', model: 'post' }`. The app is the longest registered label the
table name starts with (`shop_orders_item` → `shop_orders` / `item`); without registered labels,
the part before the first `_`. Tables without a prefix belong to `general`.

```ts
function modelIdentity(tableName: string): {
    app: string;
    model: string;
};
```

`import { modelIdentity } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L96)

### modelPermission

`('blog_post', 'change')` → `blog.change_post`.

```ts
function modelPermission(tableName: string, action: ModelAction): string;
```

`import { modelPermission } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L104)

### NO_ACCESS

The access of an anonymous or banned user: no permissions, not staff, not superuser.

```ts
const NO_ACCESS: AuthAccess
```

`import { NO_ACCESS } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L30)

### parsePerm

Splits `blog.publish_post` into its app label and codename.

```ts
function parsePerm(perm: string): {
    app: string;
    codename: string;
};
```

`import { parsePerm } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L73)

### PermissionDefinition

A permission to create in `auth_permission`, as computed by `permissionDefinitions`.

```ts
interface PermissionDefinition {
    app: string;
    model: string | null;
    codename: string;
    name: string;
}
```

`import { PermissionDefinition } from '@knit-framework/core/permissions'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `app` | `string` |  | App label, e.g. `blog`. |
| `model` | `string | null` |  | Model name within the app, e.g. `post`; `null` for app-wide permissions. |
| `codename` | `string` |  | e.g. `change_post`, `publish_post`. |
| `name` | `string` |  | Human description, e.g. "Can change post". |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L61)

### permissionIds

Resolves `<app>.<codename>` strings to permission ids; throws on unknown permissions.

```ts
async function permissionIds<T extends Record<string, unknown>>(db: Db<T>, perms: readonly string[]): Promise<number[]>;
```

`import { permissionIds } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L217)

### PermissionInfo

One row of `auth_permission`, as returned by the permission endpoints.

```ts
interface PermissionInfo {
    id: number;
    app: string;
    model: string | null;
    codename: string;
    perm: string;
    name: string;
}
```

`import { PermissionInfo } from '@knit-framework/core/permissions'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `number` |  | Row id. |
| `app` | `string` |  | App label, e.g. `blog`. |
| `model` | `string | null` |  | Model name within the app, e.g. `post`; `null` for app-wide permissions. |
| `codename` | `string` |  | e.g. `change_post`, `publish_post`. |
| `perm` | `string` |  | `<app>.<codename>` |
| `name` | `string` |  | Human description, e.g. "Can change post". |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L126)

### PermissionSubject

The subset of a BetterAuth user that decides access.

```ts
interface PermissionSubject {
    id: string;
    role?: string | null | undefined;
    banned?: boolean | null | undefined;
}
```

`import { PermissionSubject } from '@knit-framework/core/permissions'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` |  | The user's id. |
| `role?` | `string | null | undefined` |  | Better Auth role string (comma-separated roles); `admin` makes a superuser, `staff` a staff user. |
| `banned?` | `boolean | null | undefined` |  | Banned users have no access at all. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L51)

### removeUserFromGroup

Removes one group membership.

```ts
async function removeUserFromGroup<T extends Record<string, unknown>>(db: Db<T>, userId: string, groupId: number): Promise<void>;
```

`import { removeUserFromGroup } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L298)

### resolveAccess

The user's effective access.
Banned users have no access at all.

```ts
async function resolveAccess<T extends Record<string, unknown>>(db: Db<T>, subject: PermissionSubject | null | undefined): Promise<AuthAccess>;
```

`import { resolveAccess } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L179)

### setGroupPermissions

Replaces a group's permissions with `ids` (in one transaction).

```ts
async function setGroupPermissions<T extends Record<string, unknown>>(db: Db<T>, groupId: number, ids: readonly number[]): Promise<void>;
```

`import { setGroupPermissions } from '@knit-framework/core/permissions'`

| Parameter | Type | Description |
| --- | --- | --- |
| `db` | `Db<T>` |  |
| `groupId` | `number` |  |
| `ids` | `readonly number[]` | Permission ids; resolve `<app>.<codename>` strings with `permissionIds`. |

**Example**

```ts
const [editors] = await db.insert(authGroup).values({ name: 'Editors' }).returning()
await setGroupPermissions(db, editors.id, await permissionIds(db, ['blog.change_post', 'blog.publish_post']))
```

**Example**

```ts
const [editors] = await db.insert(authGroup).values({ name: 'Editors' }).returning()
await setGroupPermissions(db, editors.id, await permissionIds(db, ['blog.change_post', 'blog.publish_post']))
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L243)

### setUserGroups

Replaces a user's groups.

```ts
async function setUserGroups<T extends Record<string, unknown>>(db: Db<T>, userId: string, groupIds: readonly number[]): Promise<void>;
```

`import { setUserGroups } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L271)

### setUserPermissions

Replaces a user's direct permissions.

```ts
async function setUserPermissions<T extends Record<string, unknown>>(db: Db<T>, userId: string, ids: readonly number[]): Promise<void>;
```

`import { setUserPermissions } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L257)

### STAFF_ROLE

BetterAuth role that lets a user enter the admin, limited by their permissions.

```ts
const STAFF_ROLE: "staff"
```

`import { STAFF_ROLE } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L12)

### syncPermissions

Creates missing `auth_permission` rows for every registered admin model and refreshes names.
Stale permissions are kept.

```ts
async function syncPermissions<T extends Record<string, unknown>>(db: Db<T>, models: readonly RegisteredAdminModel[]): Promise<{
    created: number;
    total: number;
}>;
```

`import { syncPermissions } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L123)

### userHasPerm

True if the user holds the permission.

```ts
async function userHasPerm<T extends Record<string, unknown>>(db: Db<T>, subject: PermissionSubject | null | undefined, perm: string): Promise<boolean>;
```

`import { userHasPerm } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L193)

### userHasPerms

True only if the user holds every permission.

```ts
async function userHasPerms<T extends Record<string, unknown>>(db: Db<T>, subject: PermissionSubject | null | undefined, perms: readonly string[]): Promise<boolean>;
```

`import { userHasPerms } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/permissions/index.ts#L205)

### withRole

Adds or removes one role in BetterAuth's comma-separated role string.

```ts
function withRole(role: string | null | undefined, name: string, enabled: boolean): string;
```

`import { withRole } from '@knit-framework/core/permissions'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/auth.ts#L38)

## `@knit-framework/core/api-tokens`

### createApiToken

> **Experimental.** May change in a minor release; the changelog says when it does.

Creates a token for a user and returns it. The token itself is returned once and never stored:
show it to the user now.

```ts
async function createApiToken(db: Db, input: CreateApiTokenInput): Promise<{
    token: string;
    row: ApiTokenRow;
}>;
```

`import { createApiToken } from '@knit-framework/core/api-tokens'`

**Example**

```ts
const { token } = await createApiToken(db, { userId: bot.id, name: 'Nightly import', permissions: ['blog.add_post'] })
```

**Example**

```ts
const { token } = await createApiToken(db, { userId: bot.id, name: 'Nightly import', permissions: ['blog.add_post'] })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/api-tokens.ts#L99)

### CreateApiTokenInput

> **Experimental.** May change in a minor release; the changelog says when it does.

What `createApiToken()` takes.

```ts
interface CreateApiTokenInput {
    userId: string;
    name: string;
    permissions?: readonly string[] | null | undefined;
    expiresAt?: Date | null | undefined;
    maxLifetimeDays?: number | undefined;
}
```

`import { CreateApiTokenInput } from '@knit-framework/core/api-tokens'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `userId` | `string` |  | The user the token acts as. |
| `name` | `string` |  | A label to tell tokens apart ("CI", "Mobile app"). |
| `permissions?` | `readonly string[] | null | undefined` |  | Narrow the token to these permissions (`blog.view_post`); omit for everything its user may do. |
| `expiresAt?` | `Date | null | undefined` |  | When the token stops working; omit for no expiry (unless `maxLifetimeDays` sets one). |
| `maxLifetimeDays?` | `number | undefined` |  | The longest lifetime allowed, in days (`knit.auth.apiTokens.maxLifetime`); 0 is no limit. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/api-tokens.ts#L45)

### listApiTokens

> **Experimental.** May change in a minor release; the changelog says when it does.

A user's tokens that still work or have expired (revoked ones are left out), newest first.

```ts
async function listApiTokens(db: Db, userId: string): Promise<ApiTokenRow[]>;
```

`import { listApiTokens } from '@knit-framework/core/api-tokens'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/api-tokens.ts#L127)

### revokeApiToken

> **Experimental.** May change in a minor release; the changelog says when it does.

Revokes a token: it stops working at once for writes, and within half a minute for reads.
With `userId`, only that user's token. Returns whether a token was revoked.

```ts
async function revokeApiToken(db: Db, id: string, userId?: string): Promise<boolean>;
```

`import { revokeApiToken } from '@knit-framework/core/api-tokens'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/api-tokens.ts#L136)

## See also

- [API reference](index.md)
