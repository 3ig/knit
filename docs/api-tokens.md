# API tokens

Keys for scripts, mobile apps and other servers to call your resources and endpoints without a browser session.

A token acts as one user: it can do what that user can do, or less. It is sent as `Authorization: Bearer knit_…`, is shown once when it is created, and only its SHA-256 hash is stored. Tokens are off until you turn them on.

## Turn it on

```ini
NUXT_KNIT_AUTH_API_TOKENS_ENABLED=true
```

Tokens live in the `knit_api_token` table. After upgrading to a version with tokens, run `pnpm manage makemigrations` and `pnpm manage migrate` once.

| Setting | Default | Meaning |
| --- | --- | --- |
| `NUXT_KNIT_AUTH_API_TOKENS_ENABLED` | `false` | Accept tokens, and show the "API tokens" section on the account page. |
| `NUXT_KNIT_AUTH_API_TOKENS_CREATE` | `authenticated` | Who may create tokens for themselves on the account page: every signed-in user, or `staff` only. |
| `NUXT_KNIT_AUTH_API_TOKENS_MAX_LIFETIME` | `0` | The longest a token may live, in days. A token created without an expiry gets this one. `0`: tokens may live forever. |

## Create a token

- **On the account page.** `/accounts/security` has an "API tokens" section: a name, an optional expiry in days and, optionally, a subset of the user's permissions. The token is shown once, with a copy button.
- **From the command line**, for a server or CI job:

  ```bash
  pnpm manage createtoken bot@example.com --name "Nightly import" --expires 90 --permission blog.add_post,blog.change_post
  ```

  The token is printed on stdout and nothing else is, so `TOKEN=$(pnpm --silent manage createtoken …)` works.

Give a script its own user (`pnpm manage createsuperuser`, or a normal user in a group) instead of borrowing a person's account: revoking the token, or banning the user, then stops the script and nobody else.

## Use it

```bash
curl -H "Authorization: Bearer $TOKEN" https://example.com/api/r/posts
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Hello","slug":"hello"}' https://example.com/api/r/posts
```

A request with a token is authenticated by the token alone: cookies sent with it are ignored. Everything that reads the session sees the token's user: resource and endpoint permissions, `requireAuth()`, `requirePermission()`, `useModel(table).as(event)` and row-level policies. Your own handlers need no changes. `event.context.authToken` holds the token's row when a request came with one.

| Situation | Response |
| --- | --- |
| Unknown, revoked or expired token; banned user; tokens turned off | 401 |
| The token's user (or the token's permission list) lacks the permission | 403 |
| A token on the admin API (`/api/_admin/**`), on `/api/auth/**`, on realtime, or on the token endpoints themselves | 401 |

Tokens cannot manage tokens, sign in to the admin or open realtime channels: those stay with a person in a browser.

## Permissions

A token without a permission list can do everything its user can. With a list, it can do only what is both on the list and held by the user, and it is never a superuser, even when the user is one. Take a permission away from the user and the token loses it too.

Organizations: a token has no active organization, so a policy written with `inActiveOrganization()` gives it no rows. Give such a script a staff user, or a permission the policy lets through.

## Revoke

A user revokes their own tokens on the account page. Staff with the `knit.view_api_token` and `knit.change_api_token` permissions see every token under **Admin → API tokens** (name, user, first characters, last use) and revoke with the "Revoke selected" action. Deleting a user deletes their tokens.

A revoked token is refused at once for writes. Reads are answered from a 30-second cache per server process, so on another instance a read may still pass for up to 30 seconds.

## What a token request skips

- **CSRF.** A browser cannot attach an `Authorization` header to a cross-site request without a preflight, so the origin check does not apply to token requests.
- **The session cache.** It only concerns cookies.

[Rate limits](security.md#rate-limiting) do apply, counted per token.

## OpenAPI

With tokens on, the OpenAPI document (`/api/r/openapi.json`) lists a `bearerAuth` security scheme beside `cookieAuth`, so generated SDKs take a token.

## Testing

`createTestClient()` sends a token with every request:

```ts
import { createTestClient } from '@knit-framework/core/testing'

const created = await user.post<{ token: string }>('/api/_knit/tokens', { name: 'test', permissions: ['blog.view_post'] })
const script = createTestClient(url('/'), { token: created.data.token })

expect((await script.get('/api/r/posts')).status).toBe(200)
expect((await script.post('/api/r/posts', { title: 'No', slug: 'no' })).status).toBe(403)
```

Set `NUXT_KNIT_AUTH_API_TOKENS_ENABLED=true` before `setup()`. In a unit test, `createApiToken(db, { userId, name })` from `@knit-framework/core/api-tokens` makes one directly.

## See also

- [Auth & permissions](auth.md)
- [Resources & forms](resources.md)
- [Custom endpoints](endpoints.md)
- [Security](security.md)
