# Auth & permissions

Users, staff and superusers, groups and permissions, and the `/accounts/*` pages.

BetterAuth is mounted at `/api/auth/*` with email/password sign-in, email verification, password reset, rate limiting and the `admin()` plugin.

## Users, staff and superusers

| Role (`auth_user.role`) | Known as | Can do |
| --- | --- | --- |
| `admin` | Superuser | Everything. Implicitly holds every permission. |
| `staff` | Staff | Enter `/admin`, limited to their permissions (needs at least one). |
| anything else (`user`) | User | Use the site; permissions still apply to your own checks. |

Banned users have no permissions at all. Set staff/superuser status, groups and per-user permissions at **`/admin/auth/users`**.

**Server** (auto-imported in any layer's `server/`):

```ts
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)      // 401 if signed out, 403 if banned
  // await requireSuperuser(event)              // 403 unless role "admin" (alias: requireAdmin)
  // await requireStaff(event)                  // 403 unless staff or superuser
  // await requireAdminAccess(event)            // superuser, or staff with any permission
  // await requirePermission(event, 'blog.publish_post')   // 403 without the permission
  // await getAuthSession(event)                // session or null, cached per request
  // session.access                             // { isSuperuser, isStaff, permissions: string[] }
  // useServerAuth().api.listUsers({ ... })     // full BetterAuth server API
  return { hello: session.user.name }
})
```

**Client** (auto-imported composable):

```vue
<script setup lang="ts">
const {
  user, loggedIn, isSuperuser, isStaff, canAccessAdmin, permissions, can,
  signIn, signUp, signOut, requestPasswordReset, resetPassword, changePassword,
  sendVerificationEmail, verifyEmail, updateProfile, fetchSession, client,
} = useAuth()
await fetchSession()
</script>

<template>
  <UButton v-if="can('blog.publish_post')" label="Publish" />
</template>
```

`client` is the full BetterAuth Vue client, including `client.admin.*`. `isAdmin` means superuser. `can()` is for the UI only; the server always enforces.

**Route middleware:** `definePageMeta({ middleware: 'auth' })` sends signed-out visitors to `/accounts/login?redirect=…`; `middleware: 'guest'` sends signed-in users away from pages such as login.

## Groups & permissions

Permissions are addressed as `<app>.<codename>`, where the app is the layer's app label and the table name is `<label>_<model>` (`blog_post` → app `blog`, model `post`, so `blog.change_post`). The label is the layer name in snake_case, or `knit: { app: 'blog' }` in the layer's `nuxt.config.ts`; labels may contain `_` (`shop_orders_item` → `shop_orders.change_item`). At startup, Knit creates `view`, `add`, `change` and `delete` permissions for every registered admin model, plus each model's `customPermissions`. Permissions are granted to **groups** (`auth_group`, `auth_group_permissions`), groups to users (`auth_user_groups`), or directly to users (`auth_user_permissions`).

Manage them at **`/admin/auth`**: a permission matrix per group (`/admin/auth/groups/:id`) and per user (`/admin/auth/users/:id`). Groups are also a regular admin model. Non-superusers can only grant permissions they hold themselves, and only superusers can change superusers.

```ts
// layers/blog/admin.ts
registerAdminModel(post, { customPermissions: ['publish_post'] })

// layers/blog/server/api/posts/[id]/publish.post.ts
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'blog.publish_post')
  // …
})

// anywhere on the server: with a session (no query) or any user row (queries the database)
await hasPerm(session, 'blog.change_post')
await hasPerms(user, ['blog.view_post', 'blog.change_post'])
```

Framework-agnostic helpers (for scripts and the CLI) live in `@knit-framework/core/permissions`: `syncPermissions`, `resolveAccess`, `userHasPerm`, `userHasPerms`, `setGroupPermissions`, `setUserGroups`, `setUserPermissions`, `addUserToGroup`, `removeUserFromGroup`, `permissionIds`.

### Grant a permission in code

To give a group or user permissions from a seed, a command or a script, turn the names into ids with `permissionIds()`, then grant them. `setGroupPermissions()` replaces the group's whole list, so it is safe to run twice:

```ts
// layers/blog/server/database/seed.ts
import { eq } from 'drizzle-orm'
import { defineSeed } from '@knit-framework/core/commands'
import { addUserToGroup, permissionIds, setGroupPermissions } from '@knit-framework/core/permissions'
import { authGroup, user } from '@knit-framework/core/schema'

export default defineSeed(async ({ db }) => {
  await db.insert(authGroup).values({ name: 'Editors' }).onConflictDoNothing()
  const [editors] = await db.select().from(authGroup).where(eq(authGroup.name, 'Editors'))
  await setGroupPermissions(db, editors!.id, await permissionIds(db, ['blog.change_post', 'blog.publish_post']))

  const [bob] = await db.select().from(user).where(eq(user.email, 'bob@example.com'))
  if (bob) await addUserToGroup(db, bob.id, editors!.id)
})
```

Permission rows are created by the running server at startup, not by migrations. In a fresh database, start the server once before `pnpm manage seed`, or `permissionIds()` fails with [KNIT_E1903](errors/KNIT_E1903.md). `knit_describe` with `section: "models"` (or `pnpm -s manage describe --json --section models`) lists each model's `view`, `add`, `change` and `delete` permissions; custom ones are the `customPermissions` in its `admin.ts`.

### Test a denied request

Test permissions end to end with `createTestClient` from `@knit-framework/core/testing`: one client per user, and check one allowed and one denied request. Signed out and denied is a 401; signed in and denied is a 403:

```ts
expect((await admin.post('/api/r/shop-items', { name: 'Lamp' })).status).toBe(201)    // superuser
expect((await user.post('/api/r/shop-items', { name: 'Chair' })).status).toBe(403)    // signed in, no shop.add_item
expect((await anon.post('/api/r/shop-items', { name: 'Chair' })).status).toBe(401)    // signed out
```

[Testing: end-to-end tests](testing.md#end-to-end-tests) has the whole file, including creating the first admin and signing up a user.

### Typed permission names

Every place that takes a permission autocompletes the model permissions of your project, derived
from your tables and app labels:

```ts
await requirePermission(event, 'blog.change_post')    // autocompletes
const { can } = useAuth()
can(['blog.add_comment', 'blog.delete_comment'])
type Permission = Knit.Permission                     // 'blog.view_post' | 'blog.add_post' | …
type App = Knit.AppLabel                              // 'auth' | 'admin' | 'knit' | 'blog'
```

Custom permissions (`customPermissions` in the admin registration) are created at runtime, so any
other `app.codename` string still compiles.

## Account pages

With `knit.accounts.enabled` (the default), Knit serves the account pages, built with `UAuthForm`:

| Page | Purpose |
| --- | --- |
| `/accounts/login`, `/accounts/signup`, `/accounts/logout` | Sign in (offers "resend verification" when needed), sign up, sign out |
| `/accounts/password-reset` → email → `/accounts/password-reset/confirm?token=…` | Forgotten password |
| `/accounts/password` | Change password (optionally signing out other sessions) |
| `/accounts/verify-email` | Landing page for the verification link; resend a link |
| `/accounts/profile` | Name, verification status, permissions, links |

```ts
// app/app.config.ts
export default defineAppConfig({
  knit: { accounts: { enabled: true, loginRedirect: '/accounts/profile', logoutRedirect: '/', allowSignup: true } },
})
```

Sign-up sends a verification email. Set `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=true` to block sign-in until the address is verified. `allowSignup: false` also disables BetterAuth's sign-up endpoint. Rate limiting is on: 100 requests a minute per IP, 3 per 10 s on sign-in, sign-up and change-password, and 3 a minute for password-reset and verification emails.

## See also

- [Email](email.md)
- [Admin](admin.md)
- [Testing](testing.md)
- [Security](security.md)
