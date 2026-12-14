# Auth & permissions

Users, staff and superusers, groups and permissions, sign-in options (providers, two-factor, passkeys), and the `/accounts/*` pages.

BetterAuth is mounted at `/api/auth/*` with email/password sign-in, email verification, password reset, rate limiting, social and OpenID Connect providers, two-factor authentication, passkeys and the `admin()` plugin.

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
  signInWith, signInWithPasskey, verifyTotp, verifyBackupCode,
  enableTwoFactor, confirmTwoFactor, disableTwoFactor, generateBackupCodes,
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
| `/accounts/security` | Two-factor authentication, passkeys, connected accounts, signing out other sessions |
| `/accounts/two-factor` | The code step after the password, for accounts with two-factor authentication |
| `/accounts/organizations`, `/accounts/invitations/<id>` | Organizations and their members, and accepting an invitation, while [organizations](organizations.md) are on |

```ts
// app/app.config.ts
export default defineAppConfig({
  knit: { accounts: { enabled: true, loginRedirect: '/accounts/profile', logoutRedirect: '/', allowSignup: false } },
})
```

### Sign-up

`knit.accounts.allowSignup` decides whether visitors can create their own account. It is `false` unless your app's `app/app.config.ts` sets it; new projects write the choice there (`true` with the example apps, whose blog comments are for signed-in visitors).

```ts
// apps/web/app/app.config.ts
export default defineAppConfig({
  knit: { accounts: { allowSignup: true } }, // anyone can create an account at /accounts/signup
})
```

With `allowSignup: false`, every way to create one's own account is closed, not only the page:

- `/accounts/signup` answers 404 and the sign-in page doesn't link to it;
- BetterAuth's `POST /api/auth/sign-up/email` refuses the request;
- social and OpenID Connect [providers](#providers) sign in existing users only: a new address comes back with `?error=signup_disabled` and no user is created;
- an [organization invitation](organizations.md) to an address without an account can't be accepted until that person has one.

`enabled: false` (no account pages) closes sign-up too, whatever `allowSignup` says. With sign-up closed, add people in the admin: **Add user** on the users list sets a password or emails them a link to choose one ([Users](admin.md#users)). That, the setup wizard and `pnpm manage createsuperuser` are not affected by these settings: they go through BetterAuth's admin API, not sign-up. `pnpm manage check --deploy` warns while sign-up is open, and says so when nothing on the site needs a signed-in user.

Sign-up sends a verification email. Set `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=true` to block sign-in until the address is verified. Rate limiting is on: 100 requests a minute per IP, 3 per 10 s on sign-in, sign-up and change-password, and 3 a minute for password-reset and verification emails.

## Session cache

Reading the session used to cost three queries on every request. For a short time
(`NUXT_KNIT_AUTH_SESSION_CACHE`, 60 seconds by default) Knit now answers reads from a signed cookie
and remembered permissions instead:

| Request | Session comes from |
| --- | --- |
| A visitor without a session cookie | Nothing is looked up, on the server or in the browser. |
| Pages and `GET` requests of a signed-in user | The cookie cache; the database when it has run out. |
| Writes (`POST`, `PUT`, `PATCH`, `DELETE`) | The database, always. |
| The admin API and `/api/_knit/*` | The database, always. |
| Realtime connections (the periodic access check) | The database, always. |

What this means:

- A ban, a revoked session, a new role or changed permissions stop **writes and the admin at once**, and
  reach the user's pages and `GET` requests within the cache time.
- A user sees their own changes at once: every write drops their cache cookie, so their next read asks
  the database.
- A `GET` endpoint that must never act on a stale session (it shows something only a current superuser
  may see, say) can ask for it: `useServerAuth().api.getSession({ headers: event.headers, query: { disableCookieCache: true } })`.
- `NUXT_KNIT_AUTH_SESSION_CACHE=0` turns the cache off: every read asks the database.

The cookie (`better-auth.session_data`) is signed, not encrypted: it holds the session and user rows as
the browser would get them from `/api/auth/get-session` anyway.

## Sign-in options

Besides email and password, Knit signs people in with social providers, one generic OpenID Connect provider and passkeys, and adds two-factor authentication. Everything is set with environment variables (group **Sign-in** in [Configuration](configuration.md)); the sign-in pages ask `GET /api/_knit/auth/options` what is on and only show those buttons. `pnpm -s manage describe --section settings` lists the enabled methods.

### Providers

A built-in provider is on when both its client id and secret are set: `github`, `google`, `microsoft`, `discord`, `gitlab` and `apple`. Register this callback URL at the provider, with your public URL in front:

```text
<site>/api/auth/callback/<provider>      e.g. https://example.com/api/auth/callback/github
```

**GitHub:** create an OAuth app (GitHub → Settings → Developer settings → OAuth Apps), with the callback URL `https://example.com/api/auth/callback/github`.

```bash
NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_ID=Iv1.0123456789abcdef
NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_SECRET=…
```

**Google:** create an OAuth client ID of type "Web application" in the Google Cloud console, with the authorized redirect URI `https://example.com/api/auth/callback/google`.

```bash
NUXT_KNIT_AUTH_PROVIDERS_GOOGLE_CLIENT_ID=0123-abc.apps.googleusercontent.com
NUXT_KNIT_AUTH_PROVIDERS_GOOGLE_CLIENT_SECRET=…
```

**Any OpenID Connect provider** (Keycloak, Authentik, Okta, Entra ID, Zitadel, …): register a client with the redirect URI `https://example.com/api/auth/callback/oidc` and point Knit at the provider's discovery document. The button reads "Continue with" and the label.

```bash
NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL=https://id.example.com/realms/acme/.well-known/openid-configuration
NUXT_KNIT_AUTH_OIDC_CLIENT_ID=knit-web
NUXT_KNIT_AUTH_OIDC_CLIENT_SECRET=…          # empty for a public client (PKCE is always used)
NUXT_KNIT_AUTH_OIDC_LABEL=Acme SSO
```

Setting one half of a pair stops startup with [`KNIT_E1002`](errors/KNIT_E1002.md). Set `NUXT_BETTER_AUTH_URL` in production so the callback URL BetterAuth sends matches the one you registered. Sign-in uses the redirect flow; the CSP allows the profile pictures of the enabled providers (GitHub's, Google's, Discord's, GitLab's avatar hosts). A provider that isn't configured answers `404` ([`KNIT_E1909`](errors/KNIT_E1909.md)). With sign-up closed (`allowSignup: false`, see [Sign-up](#sign-up)), providers sign in existing users only.

In your own pages: `const { data: options } = await useSignInOptions()` and `useAuth().signInWith('github', '/dashboard')`, or `useSignInButtons(options, '/dashboard')` for ready-made `<UAuthForm :providers>` buttons.

### Connected accounts

A provider sign-in joins an existing account with the same email address only when the provider says the address is verified *and* the account has verified it too; otherwise it is refused (`?error=account_not_linked`). So nobody takes over an account by registering its email elsewhere, or by registering it here before its owner does. Signed-in users connect and disconnect providers at `/accounts/security`: there the provider account may use another address (a work GitHub account, say), and the last way to sign in can't be removed.

### Two-factor authentication

Authenticator-app codes (TOTP) with backup codes. Users turn it on at `/accounts/security`: scan the QR code, confirm a code, keep the backup codes (shown once). At sign-in, the password step is followed by `/accounts/two-factor` (or the code step of `/admin/login`), with "trust this device for 30 days". Social and passkey sign-ins don't ask for the code: the provider or the passkey is the stronger factor.

| `NUXT_KNIT_AUTH_TWO_FACTOR` | Meaning |
| --- | --- |
| `off` | Nobody can turn it on. Users who enrolled earlier still get the code step, and can turn it off. |
| `optional` (default) | Anyone may turn it on. |
| `staff` | Staff and superusers must enrol before they use the admin, and sign in with their password and code, or a passkey: a provider sign-in (which never asks for the code) is refused for them. |

**Admin enforcement:** with `staff`, a staff user without two-factor who opens `/admin` is sent to `/accounts/security?enrol=1`, and every admin API request (`/api/_admin/**` and the users and groups screens, through `requireAdminAccess`) answers `403` with [`KNIT_E1908`](errors/KNIT_E1908.md). `pnpm manage check --deploy` recommends `staff` for production. An admin can turn off a user's two-factor with the **Reset two-factor** action on the user (recorded in its history), for a lost phone without backup codes.

### Passkeys

On by default (`NUXT_KNIT_AUTH_PASSKEYS=false` turns them off). Signed-in users add, rename and remove passkeys at `/accounts/security`; the sign-in pages get a "Sign in with a passkey" button. The relying party is the host of `NUXT_KNIT_SITE_URL`, else `NUXT_BETTER_AUTH_URL`; without either (development) it is `localhost` and the request's origin, so try passkeys at `http://localhost:3000`. Changing the site's domain makes existing passkeys unusable. Admins can delete a user's passkeys with the **Remove passkeys** action.

### The admin user screen

`/admin/auth/users/<id>` shows how a user signs in (password, connected providers), whether two-factor is on and how many passkeys they have, with the **Reset two-factor** and **Remove passkeys** actions, and the [organizations](organizations.md) they belong to with their role in each.

### Testing

`createTestClient().signIn(email, password, { totp })` completes the code step: pass the `otpauth://` URI (or secret) the test got when it enrolled; `totpCode(secret)` gives the current code. `{ backupCode }` works too.

```ts
const enable = await client.post<{ totpURI: string }>('/api/auth/two-factor/enable', { password })
await client.post('/api/auth/two-factor/verify-totp', { code: totpCode(enable.data.totpURI) })
await client.signOut()
await client.signIn(email, password, { totp: enable.data.totpURI })
```

### API tokens

Scripts, mobile apps and other servers sign in with a token instead of a session: `Authorization: Bearer knit_…`. Off by default (`NUXT_KNIT_AUTH_API_TOKENS_ENABLED=true`); users create and revoke tokens on `/accounts/security`. See [API tokens](api-tokens.md).

### Organizations

Users can create organizations, invite members by email and switch the active one; a model's policy then shows each user only their organization's rows. Off by default: `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`. See [Organizations](organizations.md).

## See also

- [Organizations](organizations.md)
- [Email](email.md)
- [Admin](admin.md)
- [Testing](testing.md)
- [Security](security.md)
