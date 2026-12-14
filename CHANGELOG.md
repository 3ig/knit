# Changelog

All notable changes to Knit are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.13.0] - 2026-12-14

Sign-up is closed unless you open it: `allowSignup` defaults to `false`, every sign-up path follows it, `check --deploy` reports it, and the admin can add users itself.

### Fixed

- `knit.accounts.enabled: false` now closes sign-up. It hid the account pages but left BetterAuth's `POST /api/auth/sign-up/email` and provider sign-up open. One rule (`signUpAllowed`) now decides sign-up for the server, the pages and `check --deploy`.

### Changed

- **Upgrade note:** `knit.accounts.allowSignup` defaults to `false`. Apps that rely on public sign-up must set `knit: { accounts: { allowSignup: true } }` in `apps/web/app/app.config.ts` ([upgrading](docs/upgrading.md)). New projects write the setting into that file: `false` for an empty project, `true` with the examples.

### Added

- **Add user in the admin.** The users list, the dashboard and `/admin/auth/users` have an Add user button: an email, staff or superuser status, and a password you set or an emailed link (valid 7 days) where the user chooses one. It works with sign-up closed, needs `auth.add_user`, and only superusers add superusers. New email template `welcomeEmail`.
- `addPage` admin option: the Add button opens a page of your own instead of the generic form, for models the generic form can't create.
- `pnpm manage check --deploy` reports sign-up: ⚠ while anyone can create an account (naming the app.config.ts setting that turns it off, and saying so when signed-in users have nothing to use), ✔ when it is closed.
- `signUpAllowed(accounts)` in `@knit-framework/core/auth`: the sign-up rule, for your own pages.
- `testAppConfig(config)` in `@knit-framework/core/testing`: overrides the app config of the e2e test server, e.g. to open sign-up in tests of a site that keeps it closed ([testing](docs/testing.md)).

## [0.12.0] - 2026-12-07

Large files: uploads stream to storage instead of filling the server's memory, files stream back with Range support so media can seek, and `<KnitFileInput>` shows the upload's progress.

### Fixed

- **Uploads stream to storage instead of being held in memory.** `POST /api/_knit/files` parsed the body with h3's `readMultipartFormData`, which builds a JavaScript array one byte at a time, and kept several more copies of the file: a 70 MB upload grew the server by more than 1 GB and could freeze a small server. The route now parses the multipart body as it arrives and streams each file to storage (the full streaming rewrite, not the interim `formData()` change), so memory stays flat: the same 70 MB upload now grows the process by almost nothing. Every rule and status code is unchanged (sign-in, the `uploads` rate limit, 413 for a declared or chunked body over `NUXT_KNIT_STORAGE_MAX_SIZE`, 415, 400, 201 with the files in upload order), and a request refused part-way now leaves nothing in storage, including the files of its earlier parts. **Upgrade note:** with the `s3` driver, files over 8 MiB are sent as multipart uploads, so the access key also needs `s3:AbortMultipartUpload` and `s3:ListMultipartUploadParts`.
- **Uploaded files are streamed and support `Range` requests.** `GET /api/_knit/files/<key>` read the whole file into memory for every request and ignored `Range`, so browsers could not seek in uploaded audio or video. It now streams from storage, sends `Accept-Ranges: bytes`, answers `bytes=a-b`, `bytes=a-` and `bytes=-n` with 206 and `Content-Range`, and a range past the end with 416. Apps that added their own media route to get seeking can drop it and link to `fileUrl(file)`.

### Added

- **Upload progress in `<KnitFileInput>`.** While a file uploads, the input shows how much is sent, the speed and the time left, with a cancel button; a failed upload can be retried with one click. A file the server would refuse (too large, a type that isn't allowed) is refused before it is sent, the drop zone shows the largest size the server accepts, and leaving the page mid-upload asks first. Stored audio and video get a player (with seeking, thanks to the Range support below), images a thumbnail. The admin's file fields use it too.
- **`useUpload()`**, the composable behind it, for upload UIs of your own: `upload(files)`, `cancel()`, `check(file)`, and a reactive `progress` (`loaded`, `total`, `percent`, `bytesPerSecond`, `secondsLeft`, `phase`). The limits it checks against come from a new public route, `GET /api/_knit/files/_limits`. `isAllowedType()` moved to `#knit/files-types` so the browser can use it; `@knit-framework/core/storage` still exports it (docs/files.md).
- **Streaming storage functions** in `@knit-framework/core/storage`, for both the `fs` and the `s3` driver: `saveFileStream(storage, { stream, name, type, uploadedBy })` writes from a stream, counting the size, and leaves no partial file or metadata if the stream fails; `openFile(storage, key, { start, end })` reads a file, or a byte range of it, as a stream. `saveFile` and `readFile` work as before (docs/files.md).

## [0.11.1] - 2026-12-04

### Fixed

- **`/admin` and other pages no longer fail with a 500 for a signed-in user when the session cookie is renewed.** In an app installed from npm, the page render forwarded the renewed session cookies through a bare `h3` import, which pnpm resolved to h3 v2 while the server runs h3 v1: "Cannot read properties of undefined (reading 'append')". It showed up for signed-in users whenever the session cache cookie had expired, for example on the first pages after a dev server restart. Knit's app code now writes the cookies without `h3`, and a test keeps it that way.
- **`pnpm manage upgrade` says to restart the dev server, the worker and the `knit` MCP server.** A process started before the upgrade keeps the old version's files, and the MCP tools then fail with `Cannot find module …/@knit-framework/cli@<old version>/…`.
- **Nuxt DevTools works under Knit's Content-Security-Policy.** In development with DevTools on, the policy now allows the Iconify API (and its fallback hosts) in `connect-src`, remote favicons in `img-src` and `https://icones.js.org` in `frame-src`, so the dock and sidebar show their icons and the Icônes tab loads. Before, every icon was a warning triangle unless the app set `NUXT_KNIT_SECURITY_CSP_EXTRA`. A dev server with `devtools: { enabled: false }` and production builds send the same policy as before; `cspExtra` still adds on top. Remove a `cspExtra` you added only for DevTools.

## [0.11.0] - 2026-12-04

Four gaps a real project hits early: the APIs take tokens, are rate limited and page without counting, and a mail server that is down no longer fails a request.

### Added

- **API tokens.** With `NUXT_KNIT_AUTH_API_TOKENS_ENABLED=true`, scripts, mobile apps and other servers call resources and endpoints with `Authorization: Bearer knit_…`. A token acts as a user and can be narrowed to some of that user's permissions; it is shown once and stored as a hash. Users create and revoke tokens on `/accounts/security`, staff see and revoke all of them in the admin, and `pnpm manage createtoken <email>` makes one for a server or CI. Tokens are refused on the admin API, the auth routes and realtime. `createTestClient(url, { token })` calls the API as a script would, and the OpenAPI document gains a `bearerAuth` scheme (docs/api-tokens.md).
- **Rate limiting for resources, endpoints and uploads.** Each caller (a token, a signed-in user, else an IP address) may make 120 writes and 30 uploads a minute by default; reads are unlimited unless you set `NUXT_KNIT_RATE_LIMIT_READS`. A resource or endpoint sets its own with `rateLimit: { max, window }`, and `assertRateLimit(event, name, rule)` limits a plain handler. Over the limit: 429 with `Retry-After` and `RateLimit-*` headers. Counts are kept in Postgres (`knit_rate_limit`), so limits hold across instances, and the sign-in limits now use the same store; `NUXT_KNIT_RATE_LIMIT_STORE=memory` keeps them per process (docs/security.md#rate-limiting).
- **Queued email.** `queueMail(message)` and `template.queue(to, props)` never fail the caller. With the database task backend the message becomes a `knit.send-mail` task that is tried up to five times; a waiting message is stored encrypted and removed once sent. With the default `immediate` backend it is sent in the request and a failure is logged (docs/email.md#mail-that-must-not-fail-the-request).
- **Cursor pagination.** `GET /api/r/<slug>?cursor=` returns `{ items, next, perPage }` and counts nothing; `pagination: 'cursor'` on a resource refuses numbered pages altogether. `useModel(table).paginateCursor()` does the same in your own code, and `useResource(slug).infinite()` gives a page a "load more" list (the example dashboard has one). Existing page responses are unchanged (docs/resources.md#cursor-pagination).
- **Admin lists for large tables.** `registerAdminModel(table, { count: false })` stops a list from counting its rows: it shows previous and next instead of numbered pages. The dashboard shows Postgres' estimate (marked ≈) for tables of 10,000 rows or more instead of counting them (docs/admin.md#large-tables).
- `pnpm manage describe` and the `knit` MCP server report each resource's pagination mode, page sizes, resolved ordering and search fields and its rate limits, each endpoint's rate limit, and the token and rate-limit settings. `pnpm manage openapi` includes the 429 responses and the bearer scheme like the server's document.

### Changed

- **Knit's own emails no longer fail the request.** Password reset, email verification and organization invitations are queued (see above): when the mail server is down, the request succeeds and the failure is logged, or retried by the worker with the database task backend. Before, the request returned a 500.
- The admin's "History entries" list no longer counts its rows (`count: false`).
- `AdminListResponse.total` is `null`, and `hasMore` is set, for a model with `count: false`; `AdminIndexModel.count` may be `null` and carries `approximate` for an estimate.
- **Upgrade note:** Knit has two new tables, `knit_api_token` and `knit_rate_limit`. `pnpm manage upgrade` generates the migration; by hand, run `pnpm manage makemigrations` and `pnpm manage migrate`. Until it is applied, rate limits let every request through and log an error. Writes to resources and endpoints are now limited to 120 a minute per caller and uploads to 30: raise `NUXT_KNIT_RATE_LIMIT_WRITES` / `NUXT_KNIT_RATE_LIMIT_UPLOADS`, give a busy route its own `rateLimit`, or set `NUXT_KNIT_RATE_LIMIT_ENABLED=false`. Behind a proxy, set `NUXT_BETTER_AUTH_TRUST_PROXY=true`, or all anonymous visitors share one limit. An end-to-end suite that writes more than 120 times a minute as one user sets `NUXT_KNIT_RATE_LIMIT_ENABLED=false`. Code that relied on a failed auth email turning into an error response must check the logs or the Tasks list instead.

## [0.10.0] - 2026-12-03

### Added

- **Run your tests on real Postgres.** With `KNIT_TEST_DATABASE_URL` set, `createTestDatabase()` creates a database of its own on that server for each call and drops it on `close()`; without it, tests use in-memory PGlite as before (docs/testing.md#the-same-tests-on-postgres).
- **`pnpm manage describe` and the `knit` MCP server know the newer features.** Each model lists its options (`ordering`, `searchFields`, soft delete, change history, search vector, which policy rules are set); the admin section lists custom pages and dashboard cards and shows the resolved labels, search fields and order; the settings include two-factor, organizations and the session cache.
- docs/permissions.md opens with one table of the four places a permission is written (model permissions, admin switches, resource and endpoint rules, row policies) and which check to use in your own code. `AGENTS.md` and `llms.txt` cover soft delete, the session cache and what counts as public API.
- `pnpm manage check` warns about a resource that is readable by everyone only because it sets no `list`/`retrieve` rule, or that is public without `fields` or `exclude` (every column, including ones added later, is then published). Write `'public'` and the fields to silence it.
- Knit's own CI now runs the suite on Postgres 17 and on Node 22 (the oldest supported), lints the repository (`pnpm lint`), and drives a browser through the admin (sign-in, list, change form, trash) and the account pages, failing on any console error.

### Changed

- **Reading the session no longer costs three queries per request.** A visitor without a session cookie triggers no session lookup at all, on the server or in the browser (a page's `await fetchSession()` no longer repeats the request while hydrating). For signed-in users, pages and `GET` requests read the session from a signed cookie and remembered permissions for up to 60 seconds (`NUXT_KNIT_AUTH_SESSION_CACHE`; `0` turns it off). Writes, the admin API, `/api/_knit/*` and realtime checks always ask the database, and a user's own write drops their cache, so they see their changes at once. **Upgrade note:** a ban, a revoked session or changed permissions now reach a user's pages and `GET` requests within 60 seconds instead of at once (writes and the admin are still stopped at once); set `NUXT_KNIT_AUTH_SESSION_CACHE=0` to keep the old behaviour. See docs/auth.md#session-cache.
- **Model settings are said once.** The admin now takes `label`/`labelPlural` and `ordering` from the model's `defineModelMeta` (`verboseName`, `verboseNamePlural`, `ordering`), as resources already did. `defineModelMeta` gains `searchFields`, the default for the admin search box and a resource's `?q=`. `registerAdminModel` and `defineResource` options still win, and both skip fields they hide. **Upgrade note:** an admin list of a model with `ordering` in its meta and none in `registerAdminModel` is now sorted by the model's order instead of newest first; set `ordering` in `registerAdminModel` to keep the old order.
- **The public API is marked.** 146 exports that are Knit's own plumbing (config parsing, registries, check helpers, CSP builders and the like) are tagged `@internal` and left the API reference, which went from 698 names to 552. They can still be imported, so nothing breaks, but they may change without notice. 32 young APIs (admin pages, cards, panels and computed columns, change history, the search vector, organizations) are marked **Experimental** in the reference and in `knit_reference`: they may change in a minor release. The reference index now states the count and what public means (docs/upgrading.md#what-counts-as-public).

### Fixed

- **A migration merged late was skipped for good.** `migrate` (and the server's auto-migrate) treated every migration older than the newest applied one as applied, so a branch's migration merged after a newer one never ran, and the app then failed on a missing column. A migration is now pending until it is recorded itself; late ones are applied in journal order with a warning. **Upgrade note:** if a database has such a skipped migration, the next `migrate` applies it; if you had applied its SQL by hand, record it first (docs/cli.md#migrations).
- `better-auth` and `@better-auth/passkey` are pinned to patch updates (`~1.7.29`): Knit owns the auth tables, so a BetterAuth minor that adds a column needs a Knit migration first. A new test compares core's auth tables with the schema BetterAuth and its plugins expect.

## [0.9.1] - 2026-12-03

Security and bug fixes from a review of 0.8 and 0.9. Upgrade soon: refused auth routes could be bypassed.

### Security

- **Refused auth routes could be reached with dot segments.** `/api/auth/./organization/create` created an organization while organizations were off, and `/api/auth/./admin/list-users` reached BetterAuth's admin routes, which Knit refuses since 0.7.1 (so staff two-factor and the admin history could be skipped by a superuser session). The same went for passkey and two-factor routes while those are off. Auth paths with `.` or `..` segments, `//`, a backslash or a needlessly percent-encoded character now answer 404. **Upgrade soon.**
- **The change history of a permanently deleted row ignored the row-level policy.** Any staff who could view the model could read it, with the field values, even for rows outside their scope. The admin's History page now answers 404 for a deleted row when the model's policy (`scope` or `view`) limits the user.
- **History and search no longer reveal hidden fields.** The admin's History page leaves out fields the model's admin registration excludes, and "History entries" hides such models' raw entries from staff. Secret-looking keys inside JSON values are redacted. The admin search and resources use the search vector only when every column it indexes is shown; otherwise `?q=` searches `searchFields`.
- **`hardDelete()` now removes the row's history**, and records the delete without field values, so "Delete permanently" erases the data. Keep the old entries with `history: { purgeOnHardDelete: false }`; `purgeHistory(db, table, id)` does the same for models without soft delete.
- The `softDelete` field can't be written through `create()`, `update()` or the `…FromInput()` forms (422), which skipped the `delete` rule, signals and history.
- **Admin:** lists showed related rows' display field (an author's email) to staff who may not view that model; such cells now show the id. Change forms left out inline rows and many-to-many selections the user may not see. `registerAdminPage({ permission })` now answers 403 for the page itself, not only hides the link. The organization admin pages answer 404 while organizations are off.
- **DevTools (dev only):** the Knit tab's cookie contained the dev bridge token and was given to any client that could reach the dev server (`--host`, Docker, a tunnel), which opened the mail outbox with its password-reset links. The cookie now holds a separate token that works only as the cookie, is set only for requests from this machine to `localhost`, and is refused under other host names (DNS rebinding). `NUXT_KNIT_DEV_ALLOWED_HOSTS` lists more hosts.
- `defineEndpoint()` routes under `server/routes/` get the CSRF check (only `/api/` paths did); `assertCsrf(event, { endpoint: true })` does it for plain handlers there.
- `search()` headlines are HTML-escaped: only the `<b>` highlighting is markup.
- **Organizations:** `NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE=admin` is refused (its admins could make owners, and the creator couldn't delete the organization); invitations are limited to 10 per minute per client; `?redirect=` targets with a backslash are refused.

### Fixed

- Saving an admin form whose many-to-many selection included a row the user can't see (in the trash, another organization's) failed after the row itself was saved, and could drop the link. Hidden links are kept, only newly added ones are checked, and the form checks its related rows before saving.
- Admin edits can no longer leave an organization without an owner or store an unknown role: a member's role is a select, demoting or deleting the last owner is refused, and an invitation's email, role and organization can't be changed.
- A dashboard card, panel, widget or list-cell component that throws shows a small error in its place instead of taking the page down. Computed list columns run eight rows at a time. `pnpm manage check` reports an `app/admin/` component named like one of the admin's own as an error. The trash no longer offers Restore and Delete permanently for rows the policy refuses.
- A history entry for an actor that isn't a user row (a service actor) no longer rolls the write back. Writes made while impersonating are recorded as the admin's, with `impersonatedUserId`.
- `find({ search })` and `paginate()` break ties by primary key, so pages are stable.
- Realtime re-checks read the active organization once per check, and a throwing `authorize` rule no longer stops the other channels from being re-checked. Sending an invitation no longer fails on a malformed `knit_locale` cookie.
- The DevTools tab shows Postgres' estimate (`~`) for large tables instead of counting every row every two seconds, and polls only while shown.
- The example blog's Insights page, word-count task and comment form skip posts in the trash.

### Added

- Admin option `choices: { field: [...] }` turns a text field into a select.

### Changed

- **Upgrade note:** remove `NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE=admin` from your environment (the server won't start with it); an organization created under it has no owner, so promote one of its admins in the admin as a superuser. `hardDelete()` now deletes the row's history. A resource that hides a column its search vector indexes falls back to `searchFields` for `?q=`. To open the DevTools tab from another device or a tunnel, list the host in `NUXT_KNIT_DEV_ALLOWED_HOSTS`.

## [0.9.0] - 2026-12-02

Organizations and a Knit tab in Nuxt DevTools.

### Added

- **Organizations** (`NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`), built on BetterAuth's organization plugin. Users create organizations, invite members by email (in English, German or Spanish, linking to `/accounts/invitations/<id>`) and switch the active organization from `/accounts/organizations` or the admin's account menu. Owners and admins manage members and their roles (`owner`, `admin`, `member`). Settings decide who may create organizations, the creator's role, how long invitations last and the member limit.
  - Policies scope rows to the active organization: `scope: inActiveOrganization('organizationId')`, `assignOrganization: 'organizationId'` and rules like `hasOrganizationRole('owner', 'admin')`. `ctx.organization` (`{ id, role }` or `null`) reaches every rule, `requestActor(event)`, resources, `defineEndpoint()` and realtime channels, so the admin, APIs and live updates respect it.
  - `useOrganization()` on the client; the admin lists organizations, members and invitations and shows a user's memberships; `generate policy --organization`; the test client's `switchOrganization(id)`. While organizations are off, `/api/auth/organization/*` answers 404 (`KNIT_E1909`). Guide: [Organizations](docs/organizations.md).
- **A Knit tab in Nuxt DevTools** (dev only, also at `/__knit/devtools`): models with their admin page, options and row counts; pages, server routes, resources and endpoints with their permissions; tasks with schedules, queue counts, recent runs and **Run now**; sent emails, the HTML in a sandboxed frame; channels with live subscriber counts; recent server errors with the stack, hint and error page; pending migrations with **Apply**. Its data endpoint only answers the dev token or the page's same-origin cookie, and production builds include none of it. See [DevTools](docs/devtools.md).

### Changed

- `ModelActor`, `PolicyContext`, `ResourceContext`, `ChannelContext` and the endpoint context carry `organization`. **Upgrade note:** Knit has new `auth_organization`, `auth_member` and `auth_invitation` tables and an `auth_session.active_organization_id` column. `pnpm manage upgrade` generates the migration; by hand, run `pnpm manage makemigrations --name auth_organizations` and `pnpm manage migrate`. Nothing changes until you turn organizations on.
- A dev server with `NUXT_KNIT_DATA_DIR=memory://` no longer writes a stray `memory:.dev.json` file.

## [0.8.0] - 2026-12-02

Admin extension points, soft delete, change history, full-text search and custom endpoints.

### Added

- **`defineEndpoint()`** for custom API routes (`@knit-framework/core/endpoints`, also auto-imported in server code). Export it from any `server/api/` file: it requires a `permission` (the same rules as resources), validates `body`, `query` and `params` with zod (422 with `data.issues` for the body, like model validation; 400 for the query string and route parameters), hands the handler typed input plus `user`, `access`, `can()` and `actor` (for `useModel(table).as(actor)`), and parses the result with an optional `response` schema, dropping keys it doesn't list. Endpoints are listed in `/api/r/openapi.json` and `pnpm manage openapi` next to the resources, with their permission, parameters, body and response schemas; `pnpm manage routes` and `describe` show their permission. `runEndpoint()` tests one without a server. `z` is re-exported, so apps don't need their own zod. Guide: [Custom endpoints](docs/endpoints.md).
- The example blog's `POST /api/blog/word-count` is now an endpoint. Its response is `{ id, status, result }`, and an invalid `postId` is a 422 instead of a 400.
- **Soft delete.** `defineModelMeta(table, { softDelete: 'deletedAt' })`, with a `softDeleteColumn()` helper in `@knit-framework/core/schema`. `delete()` and `bulkDelete()` move rows to the trash, and reads through `useModel`, the admin and resources leave the trash out. `withDeleted()`, `onlyDeleted()` and `restore(id)` reach it; `hardDelete(id)` removes a row for good and needs the new permission `<app>.hard_delete_<model>` (created automatically; superusers have it). The admin gets a Trash switch with **Restore** and **Delete permanently**, and `broadcastModel` publishes `deleted` on soft delete and `created` on restore. Use `notDeletedWhere(table)` in your own `useDB()` queries; `pnpm manage check` warns about plain unique constraints on soft-delete models (make them partial unique indexes). See [Models & data](docs/models.md#soft-delete).
- **Change history for any model.** `defineModelMeta(table, { history: true })` (or `{ exclude: [...] }`) records every create, update, delete, soft delete and restore made through `useModel` (the admin, resources, tasks and your own code) in the new `knit_history` table, field by field, inside the write's transaction. Secret-looking fields are redacted and file fields keep only their key. Read it with `useModel(table).history(id)`; the admin's History page shows the field changes, including those made outside the admin. `NUXT_KNIT_HISTORY_KEEP_DAYS` with the daily `knit.prune-history` task removes old entries.
- **Postgres full-text search.** `searchVector('search', { title: 'A', body: 'B' }, { language })` and `searchIndex(column)` declare a generated, weighted `tsvector` column with its GIN index; `defineModelMeta(table, { search: 'search' })` turns on `useModel(table).search(q, { where, limit, headline })` and `find` / `paginate({ search })`, ranked best first. The admin's search box and resources with `searchFields` use it. Works with PGlite too.
- **Admin extension points**, without overriding pages. Components in a layer's `app/admin/` folder are registered as `<Admin…>` and named in `admin.ts` without the prefix; `pnpm manage check` reports names no layer provides.
  - `registerAdminPage({ path, label, icon, group, permission })` links your own `app/pages/admin/<path>.vue` in the sidebar and command palette, shown only to users with `permission`; `useAdminPage()` gives it a title and breadcrumbs. Knit's Permissions link is now such a page.
  - `registerDashboardCard({ name, component, title, size, order, permission, data })` adds cards to the dashboard. `data` runs on the server as the signed-in admin, at `GET /api/_admin/_cards/<name>`.
  - Custom field widgets: `widgets: { color: { component: 'ColorPicker' } }` renders your component in the form and in list cells.
  - Computed list columns: `listDisplay: ['title', { name: 'comments', value: (row, { objects }) => … }]`, computed on the server for each row of the page.
  - Edit-page panels: `panels: [{ component, position: 'sidebar' | 'below' }]`.
  - Admin theming in `app.config.ts`: `knit.admin.colors` (inside the admin only), `knit.admin.logo` and `knit.admin.density: 'compact'`.
  - See [Admin](docs/admin.md#extending-the-admin). The example blog uses each of them.

### Changed

- Model signals receive `actor` (the `.as()` user, else the request's signed-in user, else `null`); `postSave` also receives `existing` and `restored`, and the delete signals `soft`. **Upgrade note:** Knit has a new `knit_history` table. `pnpm manage upgrade` generates the migration; by hand, run `pnpm manage makemigrations --name knit_0_8_0` and `pnpm manage migrate`. Code that sends signals itself must pass `actor`.
- The example blog's posts use soft delete, change history and search; their slug is unique among live posts only.

## [0.7.1] - 2026-12-01

Security and robustness fixes from a review of the core. Upgrade soon if you use row-level policies, two-factor for staff, or give staff the permission to change users.

### Security

- **Staff who may change users can no longer make themselves superuser.** The generic admin user form let anyone with `auth.change_user` set a user's `role` (their own included) to `admin`, change a superuser's email, or run actions such as **Reset two-factor** on a superuser. Knit's `user` model now has a policy: only superusers change, delete or act on a superuser, or give anyone the `admin` role.
- **A policy `scope` field whose value is `undefined` now matches no row.** It was dropped from the filter, so the documented `{ authorId: ctx.user?.id }` showed every row to visitors. The same goes for a resource's own `scope`.
- **Writes can no longer move a row out of the writer's reach.** After a create or change, inside the transaction, the row must still be in the user's scope and pass `view`. Setting the `assignOwner` field to someone else (handing a post to another author) needs the `change` rule to pass for the new row. `change` rules now also receive `ctx.values`, the incoming changes, so a rule can refuse one change (a role, publishing).
- **Inline rows need the child model's own permissions.** Saving a parent's inlines checked only the parent: someone allowed to change categories could create, publish and delete posts through the category's inline. Inline rows are now written through their own model (its validators, `clean()`, signals, owner and policy apply), and need that model's add, change and delete permissions; a many-to-many selection may only name rows the user may see.
- **Two-factor for staff can't be skipped.** With `NUXT_KNIT_AUTH_TWO_FACTOR=staff`, a provider sign-in (GitHub, Google, OIDC), which never asks for the code, no longer creates a session for staff: they sign in with their password and code, or a passkey, and the sign-in pages say so. BetterAuth's own admin routes (`/api/auth/admin/*`, which skipped Knit's admin checks and history) are no longer served over HTTP; only stopping an impersonation is.
- **Realtime applies the row-level policy to every delivery**, including `Last-Event-ID` replays and events from other instances (`postgres` backend). Without the row in memory, Knit checks it by primary key; a message for a policy-governed table the receiving process doesn't know is not delivered.
- **Realtime connections re-check the session** and each channel's `authorize` rule about once a minute (and on every WebSocket `subscribe`): signed-out, banned or de-permissioned users stop receiving.
- **The admin's log entries** show staff only the models they may view and that have no row-level policy for them (those entries are in each object's own history). Before, `admin.view_log_entry` showed and exported every entry.
- **The `view` rule applies to lists**: admin lists, exports and relation choices, and resource lists and choices, leave out rows it hides (totals and page sizes follow the scope; express list visibility as `scope` when you can). `exists()` and `bulkDelete()` apply it too, and `bulkDelete()` locks its rows like a single delete.
- **Sign-in rate limiting can't be dodged with a forged `X-Forwarded-For`**: with `NUXT_BETTER_AUTH_TRUST_PROXY`, the client IP is the address your proxy appended (the rightmost), not the client-controlled first one.
- **Request bodies are limited** to `NUXT_KNIT_SECURITY_MAX_BODY_SIZE` (default 1 MiB), chunked bodies included; larger ones get 413. Exempt your own upload or import routes with `NUXT_KNIT_SECURITY_MAX_BODY_SIZE_EXEMPT`. `POST /api/_knit/files` counts the body as it arrives and stops past `NUXT_KNIT_STORAGE_MAX_SIZE`, instead of buffering a chunked upload whole.
- **Request log lines no longer contain secrets**: query strings keep only pagination and sorting keys, and the token in `/api/auth/reset-password/<token>` is logged as `[redacted]`.
- **The setup check** (`GET /api/_knit/setup`, every /admin page load) runs one `LIMIT 1` query instead of reading every user, and concurrent setup requests create exactly one admin.

### Fixed

- **Tasks whose worker dies are picked up within minutes.** A running task has a lease (`knit_task.locked_until`) its worker renews, and every worker looks for lapsed leases every 30 seconds, not only at startup. Worker ids are `host:pid:random`, so a restarted container that gets the same pid (often 1) no longer leaves its predecessor's tasks stuck.
- **A task that keeps crashing its worker stops**: an interrupted run counts as a failed attempt, and the task fails once it has used `maxAttempts` instead of being requeued forever. A worker that lost a task's lease can't overwrite its outcome.
- **Rolling deploys no longer fail new tasks**: a worker that doesn't know a task puts it back for a minute without using an attempt, and fails it only once it is an hour old.
- **Scheduled runs are claimed and enqueued in one transaction**, so a failed enqueue no longer loses the run; only a missing schedule table makes every process enqueue scheduled tasks itself.
- **A validator or receiver that queries during a write no longer deadlocks.** Inside a model write, `useModel()` without `{ db }` joins the write's transaction instead of opening a second connection (which, on the embedded database, waited forever). Field validators get the transaction as a third argument, `{ db }`.
- **Caches no longer grow without bound**: the memory cache keeps at most `NUXT_KNIT_CACHE_MAX_ENTRIES` entries (default 10 000, least recently used first) and removes expired ones every minute; the fs cache deletes expired entries every 10 minutes.
- **Realtime has backpressure**: more than 1000 queued messages close the connection so the client reconnects, and a WebSocket that stops answering pings is closed. The `postgres` backend uses TCP keepalive and a liveness probe, retries a failed first connection, and after a reconnect sends `resync` (`useRealtime({ onResync })`; `useRealtimeModel` refreshes).
- `defineModelMeta()` merges with what is already defined, so a layer adding a `policy` to a model no longer drops options defined elsewhere (pass `key: undefined` to remove one).

### Added

- `defineTask({ timeout })`: the longest one attempt may run, in seconds; `ctx.signal` is aborted when it passes (or the lease is lost).
- Settings `NUXT_KNIT_SECURITY_MAX_BODY_SIZE`, `NUXT_KNIT_SECURITY_MAX_BODY_SIZE_EXEMPT` and `NUXT_KNIT_CACHE_MAX_ENTRIES`.

### Changed

- **Upgrade note:** Knit's `knit_task` table has a new `locked_until` column (task leases). `pnpm manage upgrade` generates the migration; by hand, run `pnpm manage makemigrations --name knit_tasks_lease` and `pnpm manage migrate`. Tasks claimed by the old version are still released after `NUXT_KNIT_TASKS_STALE_AFTER`.
- **Upgrade note:** JSON request bodies over 1 MiB now get 413. If your app saves larger bodies (big rich-text fields, imports), raise `NUXT_KNIT_SECURITY_MAX_BODY_SIZE` or exempt the route.
- **Upgrade note:** staff can no longer sign in with a provider while `NUXT_KNIT_AUTH_TWO_FACTOR=staff`; tell them to use their password and code, or a passkey.
- `TaskContext` has a new `signal` property; code that builds a `TaskContext` by hand needs to add it.

## [0.7.0] - 2026-12-01

Sign-in options and row-level permissions: GitHub, Google and other providers, any OpenID Connect provider, two-factor authentication (required for staff if you like) and passkeys; and policies on models that decide which rows each user may see, change and delete, applied by the admin, the APIs and realtime broadcasts.

### Added

- **Row-level permissions.** A model's meta takes a `policy` (`defineModelMeta(table, { policy })`): a `scope` (which rows a user may see), rules for `view`, `change`, `delete` and `create`, and `assignOwner` (a field set to the creating user's id). The admin (lists, counts, exports, choices, the edit page, inline editing, actions, inlines, delete and bulk delete), resources (ANDed with each resource's own scope and rules) and `broadcastModel` (an event reaches only subscribers who may see the row) all respect it. `useModel(table).as(actor)` applies it in your own code, checking writes against the row locked in the transaction; `requestActor(event)` gives the request's actor. Superusers bypass it; plain `useModel(table)` is unrestricted, as before. In the admin list, a lock marks rows you may only view, the row menu offers View instead of Edit, bulk delete and actions leave out the rows you may not change (and say how many), and a **Mine** switch shows only your own rows when the model has an owner field; the edit page of a row you may not change says why, instead of a generic read-only notice. [Row-level permissions](docs/permissions.md)
- The example blog uses a policy: editors change and delete their own posts, and a new `blog.change_any_post` permission lets an editor-in-chief change any.
- `pnpm manage check` reports a policy whose `assignOwner` names no column.
- The site's home page has a "What's new" section and an updated feature list.
- **Sign-in options.** Sign in with GitHub, Google, Microsoft, Discord, GitLab or Apple (`NUXT_KNIT_AUTH_PROVIDERS_<ID>_CLIENT_ID` / `_CLIENT_SECRET`) and with one generic OpenID Connect provider (`NUXT_KNIT_AUTH_OIDC_*`); two-factor authentication with an authenticator app and backup codes (`NUXT_KNIT_AUTH_TWO_FACTOR=off|optional|staff`, where `staff` makes staff and superusers enrol before they can use the admin); and passkeys (`NUXT_KNIT_AUTH_PASSKEYS`, on by default). The sign-in pages and `/admin/login` show the enabled methods, `/accounts/two-factor` asks for the code after the password, and the new `/accounts/security` page turns two-factor on and off (QR code, backup codes), manages passkeys and connected accounts, and signs out other sessions. A provider sign-in joins an existing user only when both the provider and the account have verified the email; a signed-in user may link a provider account with another address. The admin user screen shows each user's sign-in methods, with **Reset two-factor** and **Remove passkeys** actions. `useSignInOptions()`, `useSignInButtons()` and new `useAuth()` helpers (`signInWith`, `signInWithPasskey`, `verifyTotp`, …) for your own pages; `createTestClient().signIn(email, password, { totp })` and `totpCode()` for tests; `check --deploy` recommends `NUXT_KNIT_AUTH_TWO_FACTOR=staff`; `describe` lists the enabled methods. New error codes `KNIT_E1908` and `KNIT_E1909`, and a `knit-add-sign-in` skill. On `/accounts/security`, the setup key and backup codes can be copied (and the codes downloaded), Enter submits, removing a passkey asks first, and staff are warned that turning two-factor off locks them out of the admin; with `staff` mode, the admin's user list flags staff who haven't set two-factor up. On a phone, an **Open in authenticator app** button adds the account without scanning; the two-factor code field is focused; the admin's two-factor step has a way back to the password. [Sign-in options](docs/auth.md#sign-in-options)
- Under a row-level policy, the admin also checks inline child rows against their own model's policy (and sets their owner), hides recent-action entries for rows you may not see, and applies the `view` rule to an object's history. A test fails when an admin handler skips the policy. `AGENTS.md` tells agents to use `useModel(table).as(await requestActor(event))` in their own routes.
- `pnpm manage generate policy <app> <model>` (and `knit_generate` with `kind: "policy"`) adds a starting row-level policy to the app's `schema.ts`: owners change and delete their own rows when the model has a column pointing at the users table, every rule commented out otherwise.
- A model broadcast tells a subscriber when an update takes a row out of their view: they get `deleted` with only the primary key, so it disappears from their page. They get it only if they could see the row before, or if that can't be told (an SQL scope). The example blog's comment moderation is now a policy on the comment model, shared by the comments API, the admin and the live channel, which loses its hand-written `filter`.
- Admin action toasts can be translated: a handler returns `params` (and optionally `key`) with its message, and the admin shows `knit.models.<slug>.actions.<name>.done` (or `.objectActions.`) from the active language. Knit's own user and task actions are translated into German and Spanish.
- On a phone, the admin's navbar shows the current page with a back button instead of a breadcrumb squeezed to initials.
- Passkeys: adding a second passkey from the same device, or closing the browser's prompt, now says so in the user's language. An end-to-end test registers, uses and removes a passkey in Chromium with a virtual authenticator (CI installs Chromium for it), and new tests cover account linking.
- The docs sidebar scrolls to the page you are on, so a page deep in a long section (an error code, a reference page) is visible in it.

### Changed

- **Upgrade note:** sign-in options add the `auth_two_factor` and `auth_passkey` tables and the `auth_user.two_factor_enabled` column. `pnpm manage upgrade` generates the migration; by hand, run `pnpm manage makemigrations --name auth_sign_in_options` and `pnpm manage migrate`.
- BetterAuth now trusts the origins in `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS`, like Knit's CSRF guard.
- A signed-in user may link a provider account whose email differs from theirs (BetterAuth's `allowDifferentEmails`). A provider sign-in still joins an existing account only when both addresses are verified.

### Fixed

- The server now sets the default database for model services (`setModelDatabase`), as the error message always claimed. Without it, realtime delivery under a policy with an SQL scope failed, and the subscriber got nothing.

## [0.6.1] - 2026-12-01

The first published release of the 0.6 line: 0.6.0 was tagged but never reached npm, because a release check failed on a test-setup problem (the upgrade test needed a git identity, which CI machines don't have). Everything listed under 0.6.0 ships in this version.

## [0.6.0] - 2026-12-01 (not published to npm; see 0.6.1)

Upgrades become one command, agents see what the running app is doing, and Knit can send traces.

### Added

- **`pnpm manage upgrade`.** Bumps the `@knit-framework/*` packages, runs the codemods for every release in between, replaces the template files Knit owns (agent skills, `llms.txt`, `CLAUDE.md`, MCP configs), saves the new copies of files you usually edit to `.knit/upgrade/<version>/` to compare, generates the migration for Knit's tables, and lists what's left to do by hand. Needs a clean git tree; `--dry-run` shows what it would do. New projects record their template version in `package.json` (`"knit": { "template": … }`), and `check` warns when it falls behind. [Upgrading](docs/upgrading.md)
- **OpenTelemetry traces** for requests, database queries, tasks (a queued task joins the trace of the request that enqueued it), realtime publishes, mail and cache, with `traceId`/`spanId` on log lines and `X-Request-Id` on responses. Off by default and not loaded when off; turn it on with `NUXT_KNIT_TELEMETRY_ENABLED=true` and the standard `OTEL_*` variables. `withSpan()` for your own spans. [Observability](docs/observability.md)
- **MCP tools that see the running app:** `knit_errors` (recent server errors with Knit's hint and error code), `knit_outbox` (emails from every mailer, with their links) and `knit_tasks` (task runs and the queue), read from `pnpm dev` over the local dev bridge. Every write tool takes `dryRun: true`.
- **`--dry-run` on `generate` and `startapp`:** the files they would write, and with `--json` their contents.
- **Skills for the common jobs:** add a permission, add a translation, add a background task, write an end-to-end test, deploy. `AGENTS.md` lists them for agents other than Claude Code.
- **Versioned docs site:** the latest release at https://3ig.github.io/knit/, unreleased docs at `/next/`, older minors at `/v0.4/` and so on, with a version switcher. Docs inside the npm package link to GitHub at the release's tag. `knit_docs` says which version its guides describe.
- `startapp` writes a locale file for every language Knit ships (English, German, Spanish).
- The guides close the gaps the skills rely on: running, checking and testing a task (`docs/tasks.md`), a complete end-to-end test (`docs/testing.md`), keeping languages in step (`docs/i18n.md`), granting permissions in code and testing a denied request (`docs/auth.md`).
- The docs sidebar collapses long sections (error codes, the API reference, deployment) unless you are in them.

### Changed

- **Upgrade note:** Knit's `knit_task` table has a new `trace_context` column. `pnpm manage upgrade` generates the migration; by hand, run `pnpm manage makemigrations --name knit_0_6_0` and `pnpm manage migrate`.
- `@opentelemetry/api`, `@opentelemetry/sdk-node` and `@opentelemetry/exporter-trace-otlp-http` are optional peer dependencies of `@knit-framework/core`. Install them at the workspace root when you turn tracing on.

### Fixed

- The `knit-add-model` skill no longer says to restart `pnpm dev` after adding `admin.ts`.

## [0.5.0] - 2026-12-01

Knit explains itself: every setting is checked at startup, every error has a code and a page, one command diagnoses the machine, and the API reference is generated from the source.

### Added

- **Validated configuration.** Every setting is described once (type, default, environment variable, meaning, example) and checked when the server starts and in `pnpm manage check`. A value Knit can't use stops startup with the variable's name, what it does and an example, instead of failing at the first request that needs it or silently falling back. Variables with Knit's prefixes that set nothing are reported with the closest real name. `useKnitConfig()` returns every setting typed. The tables in [Configuration](docs/configuration.md) are generated from the schema.
- **Error codes with a page each.** Errors you can fix carry a stable code (`KNIT_E1203`) printed with a link next to the message, in the server log, in `pnpm manage` output and in `check --json`. Each code has a page in [Error codes](docs/errors/index.md): what you see, why, how to fix it. `KnitError` and `getErrorCode()` are exported from `@knit-framework/core/errors`.
- **`pnpm manage doctor`.** Checks the machine and the environment (Node against Knit's and Nuxt's supported versions, pnpm, `node_modules` against the lockfile, one copy of `drizzle-orm`, stale generated types, `.env` files, the embedded database's lock and dev-server files, whether `DATABASE_URL` answers, ports, uncommitted migrations), then runs every `check`. `--json` for agents.
- **API reference** generated from the source: every public function, type, component, setting and command, with signatures, options and examples ([API reference](docs/reference/index.md)). CI fails when a public export has no documentation.
- **MCP tools:** `knit_reference` (exact signatures, options and examples from the reference of the installed version) and `knit_doctor`. `knit_docs` reads pages in sections (`errors/KNIT_E1203`, `reference/models`).
- **Postgres in production:** `DATABASE_DIRECT_URL` (a direct connection for migrations and the realtime listener when `DATABASE_URL` goes through a transaction pooler), pool size, idle and statement timeouts and TLS settings (`NUXT_KNIT_DATABASE_*`), and a guide: [Postgres in production](docs/postgres.md) (moving off the embedded database, managed providers, pooling, zero-downtime migrations, backups, several instances). `check --deploy` warns about a pooled URL without a direct one and about per-instance settings with Postgres.
- **Deployment guides** for Docker, a VPS with systemd, Fly.io, Railway and Render, and what works on Vercel and Netlify ([Deployment](docs/deployment/index.md)). A host without a writable disk now fails with a clear error (`KNIT_E1213`) instead of a database stack trace, and building for a serverless preset warns about what it needs.
- The docs site and the npm package's docs support sections (folders of pages).

### Changed

- **An invalid setting stops the server at startup** (it used to fall back silently, or fail later). **Upgrade note:** run `pnpm manage check --deploy` with your production environment before deploying; it lists every value the new check would reject. A production server without `NUXT_BETTER_AUTH_SECRET` now stops at startup instead of at the first sign-in.
- **No database migration** is needed for this release: Knit's tables are unchanged.

### Fixed

- **Staff can edit in the admin.** Saving a change as a staff user (not a superuser) returned 403 after the row had been written, because recording the change in the history required a superuser.
- **The admin's recent actions list** showed staff users entries for every model; it now shows only models they may view.
- **Restarting one instance no longer requeues other instances' running tasks.** At startup a server or worker requeues only tasks whose worker is gone: claimed by an exited process on the same host, or running longer than the new `NUXT_KNIT_TASKS_STALE_AFTER` (default one hour).
- **Settings that silently did the wrong thing:** `NUXT_KNIT_AUTO_MIGRATE=true` meant "never", an invalid upload size limit removed the limit, an invalid cache lifetime kept entries forever, an unreadable boolean such as `disabled` counted as true. These are errors now.
- **The resources URL prefix** is fixed at build time (it is where the routes are mounted); an environment variable could change it on the client only.
- `pnpm manage check` reports an unreachable database as an error instead of crashing.
- **Quieter builds and test runs.** The `addCustomTab is deprecated` warning is gone (`@nuxt/icon` 2.6.4), and Nitro no longer prints Rollup's "annotation that Rollup cannot interpret" warning, which two dependencies (Vue's runtime and zod) trigger on every build without affecting the output.

## [0.4.1] - 2026-12-01

The first published release of the 0.4 line: 0.4.0 was tagged but never reached npm, because the release checks caught the bug below. Everything listed under 0.4.0 ships in this version.

### Fixed

- **`startapp` works in CI.** pnpm freezes the lockfile when `CI=true`, which refused the install a new app needs.

## [0.4.0] - 2026-12-01 (not published to npm; see 0.4.1)

### Breaking

- **One name everywhere: `knit`.** The leftover `framework` name is gone from everything you type: `#framework/*` imports are `#knit/*`, `Framework.Database` / `Framework.Schema` are `Knit.Database` / `Knit.Schema`, `NUXT_FRAMEWORK_*` variables are `NUXT_KNIT_*` (`runtimeConfig.framework` merged into `runtimeConfig.knit`), `FRAMEWORK_SUPERUSER_PASSWORD` / `FRAMEWORK_NEW_PASSWORD` are `KNIT_SUPERUSER_PASSWORD` / `KNIT_NEW_PASSWORD`, the `"framework"` block in `package.json` is `"knit"`, and `apps/web/.framework/` is `apps/web/.knit/`. **Upgrade note:** rename them in your project; [Upgrading](docs/upgrading.md) has the full table, and `pnpm manage check` reports old names it finds.
- **Internal routes moved to `/api/_knit/*`** (were `/api/_framework/*`): the health check (`/api/_knit/health`), uploads and the setup API. **Upgrade note:** update container health checks and proxy rules.

### Website

- **Knit has a site:** https://3ig.github.io/knit/ with a landing page, every guide (search, table of contents, light and dark mode), the changelog and the roadmap. It is built from the same Markdown files as the repository, so the two can't drift.
- **Docs for LLM tools:** `/llms.txt` (index), `/llms-full.txt` (every guide in one file) and each guide as raw Markdown at `/docs/<guide>.md`.

### Developer experience

- **`pnpm create knit` sets up more:** a CI workflow, ESLint (`pnpm lint`), editor settings, Renovate config, an end-to-end smoke test, `llms.txt`, and a first git commit (`--no-git` to skip). `pnpm test` passes in a project that has no tests yet.
- **`startapp` writes a working app,** not only a model: schema, admin, a REST resource, a page, a seed, a command, a test, model translations and a README. `--minimal` keeps the small version; `--json` reports the files.
- **New `pnpm manage generate <kind> <app> <name>`** (alias `g`) adds one file to an existing app: `resource`, `task`, `channel`, `command`, `test` or `page`. It follows the conventions, never overwrites, and with `--table <export>` builds the file around one of your models.
- **`pnpm manage --version`** works (it crashed before).
- **No hanging prompts.** Without a terminal, `flush`, `createsuperuser` and `changepassword` fail with the flag to pass instead of waiting or silently doing nothing. The flag is now `--no-input` (or `--yes`); `--noinput` still works. A cancelled prompt exits 1.
- **Clearer errors.** The least helpful messages now say what to do: unknown filter or ordering fields list the valid ones, a table without a single primary key shows the fix, and task or migration setup problems name the command to run.
- **`pnpm manage check`** also reports environment variables and `package.json` settings that still use pre-0.4 names.
- **Troubleshooting** covers more cases (missing columns and relations, CSRF 403s, closed realtime channels, stale types, ignored `.env` settings), and every error that Knit logs a hint for is in the guide.
- **No restart for new files.** A running `pnpm dev` already picked up new schema, `admin.ts`, resource, task and channel files; the guides and CLI hints said to restart. They now say what's true (only a new locale file needs a restart). The dev server also no longer regenerates the admin when an unrelated file named `…admin.ts` changes.

### Agent experience

- **`--json` on every command an agent runs:** `migrate` (and `--plan`), `makemigrations` (and `--check`, `--dry-run`), `sqlmigrate`, `removemigration`, `startapp`, `generate`, `seed`, `loaddata`, `flush`, `createsuperuser`, next to `describe`, `check`, `showmigrations` and `runtask`. One JSON document on stdout, everything else on stderr. The shapes are listed in [`manage` CLI](docs/cli.md#output-for-scripts-and-agents).
- **`pnpm manage routes`** lists pages, API routes and every resource endpoint with its permission; **`pnpm manage openapi`** writes the resources' OpenAPI 3.1 document without a running server; `describe --section <name>` prints one part.
- **MCP server:** structured output with a schema on every tool; new tools `knit_resource`, `knit_routes`, `knit_openapi` and `knit_migration_plan`; guides and the project document as MCP resources (`knit://docs/{topic}`, `knit://describe`, `knit://agents`); the project document is cached until a file changes; and opt-in write tools (`knit_startapp`, `knit_generate`, `knit_makemigrations`, `knit_migrate`) behind `--allow-writes`.
- **`knit_docs` always serves Knit's guides.** A project's own `docs/` folder used to replace them.

### Generated types

Knit now types the names your project defines, the way it already typed the database. Regenerated on `pnpm install` and by `pnpm dev`.

- **Permissions:** `Knit.Permission` lists every model permission (`blog.change_post`, …), and `requirePermission`, `hasPerm`, `useAuth().can`, resource rules and channel rules autocomplete them. Custom permissions still compile.
- **Tasks:** `enqueue('blog.word-count', { postId })` checks the payload and types the result by task name; an unknown name is a compile error (`Knit.Tasks`).
- **Channels:** `ctx.params` is typed from the pattern (`comments:post:{id}` → `{ id: string }`), and `publish` / `useRealtime` reject names that match no declared pattern (`Knit.Channels`).
- **Resources:** `useResource('comments')` needs no generic: rows, inputs and filter keys come from the resource, and an unknown slug is a compile error (`Knit.Resources`). `<KnitModelForm resource>` autocompletes slugs.
- **Upgrade note:** `enqueue('name')` without a payload no longer compiles when the task requires one, and tasks, channels and resources are now type-checked in the app context too (import `useModel` explicitly in them, as in API routes).

### Positioning

- **Knit is described on its own terms:** "the batteries-included full-stack framework for TypeScript". The README, package descriptions, CLI help, generated files, code comments and guides no longer explain features by analogy. People coming from Django get one complete mapping guide, [Coming from Django](docs/coming-from-django.md), which now holds every table that was spread across the other guides.

### Roadmap

- **[Roadmap](docs/roadmap.md):** what is proposed next and why, from a full tutorial and an API reference to agent evals in CI.

## [0.3.2] - 2026-12-01

### Fixed

- **Core compiles under strict TypeScript settings.** Projects that turn on `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noUncheckedIndexedAccess` or `noImplicitOverride` no longer get type errors from inside `@knit-framework/core` (Nuxt type-checks the layer as part of the project). CI now packs the packages, generates a project with the examples, and typechecks, checks and builds it with those settings on (`scripts/verify-packages.mjs`).
- **Releases can't leave the CLI without its core.** The Release workflow publishes `@knit-framework/core` first, waits until npm really serves it (pnpm reports success even when npm only stages a release for approval), then publishes the CLI and `create-knit`, and fails unless all three are installable at the tagged version.
- Links in the guides bundled with `@knit-framework/core` that point outside `docs/` (changelog, examples, tests, screenshots) now go to GitHub instead of missing files.
- `create-knit` no longer ships a dotenv file in its package (pnpm 13 refuses to pack them): the Docker `.env.production.example` is stored under another name and restored when the project is created.

## [0.3.1] - 2026-12-01

### Security

- **The health endpoint no longer describes the deployment to anyone.** `/api/_framework/health` returns `{ "ok": true }` to anonymous visitors in production; the database version, layers and table names are shown only to signed-in staff and superusers, and under `nuxt dev`. It now answers 503 `{ "ok": false }` when the database is down, so load balancers and Docker's `HEALTHCHECK` see the outage.

## [0.3.0] - 2026-12-01

### Distribution

- **Knit is on npm.** `@knit-framework/core` (the core layer) and `@knit-framework/cli` (the `knit` command behind `pnpm manage`) are published packages, released together with `create-knit`.
- **`pnpm create knit my-app`** scaffolds a project: the web app, agent files (`AGENTS.md`, `.mcp.json`, skills), Docker setup and, optionally, the example apps (`--examples` / `--no-examples`). It installs dependencies and writes the initial migration.
- **Upgrades are `pnpm up "@knit-framework/*"`.** The new [Upgrading](docs/upgrading.md) guide covers migrating Knit's own tables and removing the example apps. `pnpm manage check` warns when Knit's packages are on different versions.
- **The `knit` key in a layer's `nuxt.config.ts` is typed in every project**, not only inside the Knit repository.
- **Releases** run from a version tag: `scripts/set-version.mjs` sets one version on all packages, and the Release workflow tests them and publishes through npm trusted publishing (no stored token, with provenance).

### Fixed

- **Scheduled tasks run once with several processes.** Every server instance (and `manage worker`) ran the cron schedule, so a scheduled task ran once per process. Each due run is now claimed in the new `knit_task_schedule` table first. Run `pnpm manage migrate` to create it; until then Knit warns and keeps the old behaviour.
- **Concurrent migrations on Postgres.** Applying migrations (on server start or with `manage migrate`) now holds a Postgres advisory lock, so replicas starting together no longer race. `manage migrate` uses the same code as the server instead of drizzle-kit.
- **Builds can run anywhere.** Migrations are bundled into `.output` (Nitro server assets), and relative data paths (`.data/pglite`, uploads, file cache) resolve at runtime against the folder holding `.output`, instead of absolute paths from the build machine. `NUXT_FRAMEWORK_MIGRATIONS_DIR` reads a folder instead. The Docker image no longer copies the migrations folder.
- **`manage` and the server agree on a relative `NUXT_FRAMEWORK_DATA_DIR`** (both resolve it against the app folder).
- **Schema clashes fail loudly.** Two layers exporting the same name or defining the same table used to drop one silently from the merged schema. The server and `manage` now stop with a list of problems.
- **`makemigrations` works with layers that import Knit's logger** (for example through `broadcastModel`). The pretty log transport's CommonJS build broke drizzle-kit; it is now registered by the server and the CLI instead of imported by the logger.

### Developer experience

- **Errors say what to do.** Known errors get a hint in the server log and in `manage`: a relational query without `relations()`, a missing table or column (run `makemigrations`, then restart `pnpm dev`).
- **The admin dashboard survives an unmigrated model.** A registered model without a table is marked "Table missing" instead of failing the whole dashboard with a 500, and `pnpm dev` warns about it at startup.
- **`pnpm manage check` checks more:** admin options that name unknown fields (`listDisplay: unknown field "in_stock" (did you mean "inStock"?)`, also warned by `registerAdminModel()`), schema clashes and table prefixes, and layer folders missing from `extends`.
- **`makemigrations` refuses a schema the server would reject** (clashes, missing app prefix), instead of writing a migration first.
- **A broken custom command no longer breaks `manage --help`.** It is listed as "failed to load" with the reason.
- **Quieter, consistent logs:** BetterAuth's lines go through Knit's logger, its "Base URL is not set" warning is dropped in dev (`check --deploy` covers production), and every Knit log and error uses the `knit:` prefix.
- **Getting started:** the guide defines the `relations()` its query uses, and says what to do with the starter model and command.

### Migrations workflow

- **`makemigrations --check`** exits 1 when the schema has changes without a migration (for CI), and **`--dry-run`** prints the SQL it would write. Neither touches the migrations folder.
- **`removemigration [name]`** deletes the newest migration (SQL, snapshot, journal entry) when it hasn't been applied, the undo for an accidental `makemigrations`. Applied migrations are refused: migrations only go forward.
- **`migrate --plan`** lists pending migrations and their statements without applying them.
- **Migration commands work while `pnpm dev` runs.** With PGlite, `migrate`, `showmigrations`, `removemigration` and `check` go through the running dev server (a dev-only, token-protected endpoint; the dev server writes `.data/pglite.dev.json`). Other database commands still need it stopped.
- **No terminal, no stack trace.** When drizzle-kit has to ask about a rename and runs without a terminal (CI, agents), `makemigrations` fails with one line saying what to do.

### Agent experience

- **The project describes itself.** `pnpm manage describe` summarises apps, models (columns, foreign keys, `with:` relations, permissions), admin, resources (URLs, fields, permission rules), tasks, channels, pages, API routes, commands and migrations; `--json` prints it as one stable document.
- **`knit` MCP server** (`pnpm -s manage mcp`, preconfigured for Claude Code, Cursor and VS Code). Read-only tools: `knit_describe`, `knit_model`, `knit_check`, `knit_migrations`, `knit_pending_migration_sql`, `knit_sqlmigrate`, `knit_docs`.
- **`--json` output** for `check`, `showmigrations` and `runtask`.
- **`AGENTS.md` is now for building apps**, short and task-focused. Framework internals moved to `packages/core/AGENTS.md`.
- **Claude Code skills** `knit-add-model` and `knit-add-api`, an `llms.txt` index, and a full [Working with AI agents](docs/ai-agents.md) guide.

### Changed

- **App labels.** Each layer has app labels (Django: `AppConfig.label`): `knit: { app: 'blog' }` in its `nuxt.config.ts`, or the layer name in snake_case. Every table must be named `<label>_<model>`, labels may contain `_` (`shop_orders_item` → `shop_orders.change_item`), and two layers can't share a label. `startapp` sets the label. Previously the app was the text before the first `_`, which mislabelled multi-word apps.


## [0.2.0] - 2026-11-30

### Added
- **Realtime:** `defineChannel` (pattern channels, permission rules, per-subscriber filters), `publish()` from any process, Server-Sent Events and WebSocket transports, `broadcastModel()` after commit (`atomic()` / `onCommit()`), Postgres LISTEN/NOTIFY backend, `useRealtime()` / `useRealtimeModel()`. Blog comments update live.
- **Rendering modes:** opt out of SSR per layer (`knit: { spa: true }`), per path (`routeRules`) or per page (`defineRouteRules({ ssr: false })`); `example-dashboard` SPA layer.
- **Docker:** `docker-compose.yml` with Postgres and Mailpit for development (optional app container), and a production image (`docker/Dockerfile`, runtime and `tools` targets) with `docker/docker-compose.prod.yml`.
- **Docs:** development environment guide (native, native + Docker services, all in Docker), Docker deployment, rendering modes, realtime; README section on apps as Nuxt layers.

### Fixed
- A literal `{…}` in a translation string broke that whole language; every locale file is now compiled in tests.
- Health checks no longer produce request log lines.

## [0.1.0] - 2026-11-30

The first public release: Django's batteries for TypeScript, on Nuxt 4.

### Apps, models and data
- Apps are Nuxt layers; `pnpm manage startapp` scaffolds one and adds it to the project.
- Models are Drizzle tables. Every app's schema merges into one typed `useDB()`.
- `useModel(table)`: validated create/update/delete, `get`/`find`/`paginate`, `defineModelMeta` (ordering, validators, `clean()`), and `pre/post_save` and `pre/post_delete` signals, in transactions.
- PGlite (embedded Postgres) by default; Postgres servers via `DATABASE_URL`.
- Migrations with `makemigrations` / `migrate` / `showmigrations` / `sqlmigrate`; dev applies pending migrations automatically.
- `fileColumn()` file fields with disk or S3 storage.

### Admin
- Generated from your tables: search, list filters, date hierarchy, sorting, pagination, bulk actions, object actions, CSV/JSON export.
- Forms with fieldsets, help text, slug prepopulation, tabular inlines, many-to-many, raw-id fields, file uploads, list-editable fields, "View on site".
- Change history (`LogEntry`), Recent actions, per-object history.
- User tools: set password, ban/unban, sign out everywhere, impersonate.
- ⌘K command palette, light and dark mode, Knit's own terracotta palette.
- First-run setup wizard at `/admin/setup`.

### Auth
- BetterAuth: email/password, verification, password reset, rate limiting, sessions, impersonation.
- Django-style superusers, staff, groups and per-model permissions; `requirePermission`, `hasPerm`, `useAuth().can()`.
- `/accounts/*` pages: login, signup, logout, password reset and change, email verification, profile.

### Public APIs and forms
- `defineResource(table, …)`: REST endpoints with per-action permission rules, row-level scoping and write hooks; OpenAPI 3.1 document.
- `useResource()` composable and `<KnitModelForm>` (Django's ModelForm).

### Batteries
- Background tasks (`defineTask`, `enqueue`, cron, database queue with retries, `manage worker`).
- Cache, flash messages, email (console/SMTP/memory mailers), sitemaps, RSS/Atom feeds, humanize helpers.
- Security: CSRF guard, security headers, per-request CSP nonces, `manage check --deploy`.
- Logging with LogLayer: pretty in development, JSON in production, request logs, secret redaction.
- Internationalization: English, German and Spanish; per-app locale files.

### Tooling
- `manage` CLI: `startapp`, migrations, `createsuperuser`, `changepassword`, `shell`, `dbshell`, `dumpdata`/`loaddata`/`flush`, `seed`, `inspectdb`, `check`, `test`, `worker`, `runtask`, `clearcache`, `sendtestemail`, plus custom per-app commands.
- Testing: `createTestDatabase`, `defineFactory`, `createTestClient`, Vitest unit and e2e projects, CI workflow.
- `AGENTS.md` and MCP servers (Nuxt, Nuxt UI, BetterAuth) for coding agents; guides in `docs/`.

[Unreleased]: https://github.com/3ig/knit/compare/v0.13.0...HEAD
[0.13.0]: https://github.com/3ig/knit/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/3ig/knit/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/3ig/knit/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/3ig/knit/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/3ig/knit/compare/v0.9.1...v0.10.0
[0.9.1]: https://github.com/3ig/knit/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/3ig/knit/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/3ig/knit/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/3ig/knit/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/3ig/knit/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/3ig/knit/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/3ig/knit/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/3ig/knit/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/3ig/knit/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/3ig/knit/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/3ig/knit/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/3ig/knit/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/3ig/knit/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/3ig/knit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/3ig/knit/releases/tag/v0.1.0
