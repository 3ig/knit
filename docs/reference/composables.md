# Composables

Vue composables available in every component and page without an import. For concepts and examples, read the [guide](../resources.md#client-useresource).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## useAccounts

### accountsSafeRedirect

A same-site `?redirect=` target, or the fallback (prevents open redirects; a target with a backslash is refused too).

```ts
function accountsSafeRedirect(value: unknown, fallback: string): string;
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAccounts.ts#L16)

### useAccountsConfig

Site account settings from `app.config.ts` (`knit.accounts`), with defaults.

```ts
function useAccountsConfig();
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAccounts.ts#L5)

### useSignInButtons

Buttons for the enabled sign-in providers (and a passkey button when `onPasskey` is given), for
`<UAuthForm :providers>` or your own sign-in page. Pass the options from `useSignInOptions()`.

```ts
function useSignInButtons(options: Ref<SignInOptions>, callbackURL: MaybeRefOrGetter<string>, onPasskey?: () => void | Promise<void>);
```

Auto-imported in Vue components and pages.

| Parameter | Type | Description |
| --- | --- | --- |
| `options` | `globalThis.Ref<SignInOptions, SignInOptions>` | The site's sign-in options. |
| `callbackURL` | `globalThis.MaybeRefOrGetter<string>` | Where a provider sign-in lands afterwards. |
| `onPasskey` | `(() => void | Promise<void>) | undefined` | Called by the passkey button; leave it out to hide the button. |

**Example**

```ts
const { data: options } = await useSignInOptions()
const providers = useSignInButtons(options, () => '/dashboard')
// <UAuthForm :providers="providers" … />
```

**Example**

```ts
const { data: options } = await useSignInOptions()
const providers = useSignInButtons(options, () => '/dashboard')
// <UAuthForm :providers="providers" … />
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAccounts.ts#L33)

## useAdmin

### useAdminConfig

Admin branding and theme from `app.config.ts` (`knit.admin`), with defaults.

```ts
function useAdminConfig();
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAdmin.ts#L21)

### useAdminIndex

Registered models and custom pages grouped by app, and the dashboard cards, shared by the
sidebar, dashboard and command palette. `groups`, `models`, `pages` and `cards` carry translated
labels; a model's or page's `group` is the translated group label and `groupName` the configured one.

```ts
async function useAdminIndex();
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAdmin.ts#L46)

### useAdminPage

> **Experimental.** May change in a minor release; the changelog says when it does.

For a custom admin page (`registerAdminPage`): sets the browser title and returns the page's
entry and breadcrumbs (Admin › group › page) from the admin index. `title` overrides the
registered label, e.g. with a record's name.

```ts
function useAdminPage(options: {
    title?: MaybeRefOrGetter<string | undefined>;
} = {});
```

Auto-imported in Vue components and pages.

**Example**

```vue
<script setup lang="ts">
definePageMeta({ layout: 'admin' })
const { title, breadcrumbs } = useAdminPage()
</script>
<template>
  <UDashboardPanel id="blog-insights">
    <template #header><AdminNavbar :breadcrumbs="breadcrumbs" /></template>
    <template #body>…</template>
  </UDashboardPanel>
</template>
```

**Example**

```vue
<script setup lang="ts">
definePageMeta({ layout: 'admin' })
const { title, breadcrumbs } = useAdminPage()
</script>
<template>
  <UDashboardPanel id="blog-insights">
    <template #header><AdminNavbar :breadcrumbs="breadcrumbs" /></template>
    <template #body>…</template>
  </UDashboardPanel>
</template>
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAdmin.ts#L80)

## useAdminI18n

### useAdminI18n

Admin translations. Model metadata comes from the server in English (configured or derived
labels); these helpers swap in optional translations from the active locale's messages:

- `knit.models.<slug>.label` / `.labelPlural`
- `knit.models.<slug>.fields.<field>` / `.help.<field>`
- `knit.models.<slug>.fieldsets.<title key>.title` / `.description`
- `knit.models.<slug>.actions.<name>.label` / `.confirm` (bulk actions)
- `knit.models.<slug>.objectActions.<name>.label` / `.confirm` / `.inputs.<key>.label|help|placeholder`
- `knit.models.<slug>.actions.<name>.done` / `.objectActions.<name>.done`: the toast after an action
  ran, with the values its handler returned in `params` (`count` picks the plural form)
- `knit.models.<slug>.inlines.<name>`, `.manyToMany.<name>`
- `knit.models.<slug>.columns.<name>` (computed list columns), `.panels.<title key>` (edit-page panel titles)
- `knit.groups.<group key>`
- `knit.adminPages.<path key>` (custom pages; `blog-insights` → `blog_insights`), `knit.dashboardCards.<name key>`

Anything without a translation keeps the configured English text.

```ts
function useAdminI18n();
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAdminI18n.ts#L66)

## useAuth

### useAuth

Reactive BetterAuth state + actions. SSR-safe: the session is fetched with the
incoming request's cookies on the server and hydrated into `useState` on the client.

Returns `user`, `loggedIn`, `isSuperuser`, `isStaff`, `canAccessAdmin`, `permissions`, `can()`,
the actions (`signIn`, `signUp`, `signOut`, `requestPasswordReset`, `resetPassword`,
`changePassword`, `sendVerificationEmail`, `verifyEmail`, `updateProfile`, `fetchSession`), the
sign-in options (`signInWith(provider)`, `signInWithPasskey()`, `verifyTotp`, `verifyBackupCode`,
`enableTwoFactor`, `disableTwoFactor`, `generateBackupCodes`) and `client`, the full BetterAuth
Vue client (passkeys: `client.passkey.*`; linked accounts: `client.listAccounts()`, `client.linkSocial()`;
organizations: `client.organization.*`, or `useOrganization()`).
`can()` is for the UI only; the server always enforces.

```ts
function useAuth();
```

Auto-imported in Vue components and pages.

**Example**

```ts
const { user, loggedIn, can, signIn, signOut } = useAuth()

const result = await signIn('ada@example.com', password.value, { rememberMe: true })
if (result.error) toast.add({ title: result.error.message, color: 'error' })

const mayPublish = computed(() => can('blog.publish_post'))
```

**Example**

```ts
const { user, loggedIn, can, signIn, signOut } = useAuth()

const result = await signIn('ada@example.com', password.value, { rememberMe: true })
if (result.error) toast.add({ title: result.error.message, color: 'error' })

const mayPublish = computed(() => can('blog.publish_post'))
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAuth.ts#L74)

### useSignInOptions

The sign-in methods this site offers, from `GET /api/_knit/auth/options`: enabled providers
(`providers`, `oidc`), the two-factor mode and whether passkeys are on. Awaitable like `useFetch`.

```ts
function useSignInOptions();
```

Auto-imported in Vue components and pages.

**Example**

```ts
const { data: options } = await useSignInOptions()
const { signInWith } = useAuth()
// <UButton v-for="p in options.providers" :label="p.label"

**Example**

```ts
const { data: options } = await useSignInOptions()
const { signInWith } = useAuth()
// <UButton v-for="p in options.providers" :label="p.label"

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useAuth.ts#L317)

## useFlash

### useFlash

Client access to the messages framework: `useFlash().check()` after a `$fetch` whose handler
called `flash(event, …)`, or `useFlash().show({ type, title })` for a local message.

```ts
function useFlash(): KnitFlashClient;
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useFlash.ts#L7)

## useKnitLocale

### useKnitLocale

The available languages and a switcher shared by `KnitLocaleSelect` and the admin user menu.
Locales a layer adds without a `name` are labelled with their own name for the language
(`fr` → "français"), via `Intl.DisplayNames`.

```ts
function useKnitLocale();
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useKnitLocale.ts#L11)

## useOrganization

### useOrganization

> **Experimental.** May change in a minor release; the changelog says when it does.

Organizations of the signed-in user: the active one, the list, and the actions (switch, create,
invite, change roles, remove, leave, delete, accept or decline an invitation). A thin layer over
BetterAuth's organization client (`useAuth().client.organization`): actions return its
`{ data, error }`, reads throw on failure. Needs `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`
(otherwise every call answers 404); `useSignInOptions().organizations` says whether it is on.
Call it in `<script setup>` (or before the first `await` of a composable).

```ts
function useOrganization();
```

Auto-imported in Vue components and pages.

**Example**

```ts
const { organizations, activeOrganization, refresh, setActive } = useOrganization()
await refresh()
// <USelect :items="organizations" value-key="id" label-key="name"

**Example**

```ts
const { organizations, activeOrganization, refresh, setActive } = useOrganization()
await refresh()
// <USelect :items="organizations" value-key="id" label-key="name"

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useOrganization.ts#L18)

## useRealtime

### RealtimeEnvelope

One event as delivered to subscribers.

```ts
interface RealtimeEnvelope<T = unknown> {
    channel: string;
    event: string;
    data: T;
    id: string;
}
```

Auto-imported in Vue components and pages.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `channel` | `string` |  | The channel it was published on, e.g. `comments:post:3`. |
| `event` | `string` |  | The event name, e.g. `created`. |
| `data` | `T` |  | The payload, after a JSON round trip (dates are ISO strings). |
| `id` | `string` |  | Unique, roughly time-ordered id (also the SSE `id`, for `Last-Event-ID`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L32)

### RealtimeStatus

`idle` before connecting (and during SSR), `reconnecting` while waiting to retry.

```ts
type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L70)

### RealtimeTransport

How `useRealtime()` connects: Server-Sent Events (`sse`) or WebSocket (`ws`).

```ts
type RealtimeTransport = 'sse' | 'ws';
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L67)

### useRealtime

Subscribes to one or more realtime channels and returns reactive connection state plus event
handlers. Client-only: during SSR it returns inert refs (`status: 'idle'`). It connects on mount,
reconnects with exponential backoff, follows reactive channel names and closes when the component
or effect scope is disposed. Literal channel names are checked against `Knit.Channels`.

```ts
function useRealtime<T = unknown>(channels: MaybeRefOrGetter<string | string[] | null>, options?: UseRealtimeOptions<T>): RealtimeHandle<T>
```

Auto-imported in Vue components and pages.

| Parameter | Type | Description |
| --- | --- | --- |
| `channels` | `ChannelSource<C, G>` | A channel name, an array of names, a ref or a getter; `null`/empty disconnects. |
| `options` | `UseRealtimeOptions<unknown> | undefined` | Transport, a catch-all `onEvent`, `immediate` and `maxBackoff`. |

**Example**

```ts
const live = useRealtime<{ id: number }>(() => `comments:post:${postId.value}`, {
  onEvent: e => console.info(e.channel, e.event, e.data),
})
live.on('created', e => toast.add({ title: `Comment #${e.data.id}` }))
live.status.value  // 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'
```

**Example**

```ts
const live = useRealtime<{ id: number }>(() => `comments:post:${postId.value}`, {
  onEvent: e => console.info(e.channel, e.event, e.data),
})
live.on('created', e => toast.add({ title: `Comment #${e.data.id}` }))
live.status.value  // 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useRealtime.ts#L98)

### useRealtimeModel

Keeps a list fresh: refreshes it (debounced) whenever a model event arrives on the channels.
Pair it with `broadcastModel()` on the server; the list re-reads through its own API, so
scoping and permissions stay exactly as for the first load.

  const { items, refresh } = useResource('comments').list({ … })
  useRealtimeModel({ refresh }, () => `comments:post:${post.value?.id}`)

```ts
function useRealtimeModel<T = unknown>(list: { refresh(): unknown }, channels: MaybeRefOrGetter<string | string[] | null>, options?: UseRealtimeModelOptions<T>): RealtimeHandle<T>
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useRealtime.ts#L294)

## useResource

### ResourceInput

Request body for create/update (dates may be ISO strings).

```ts
type ResourceInput<T extends ResourceTableLike> = Partial<T['$inferInsert']> // Date fields also accept string
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L279)

### ResourceJson

JSON over the wire: dates arrive as ISO strings.

```ts
type ResourceJson<V> = V // with Date → string, recursively
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L264)

### ResourceRow

A row as the resource returns it. `Extra` adds fields that `serialize()` puts on top.

```ts
type ResourceRow<T extends ResourceTableLike, Extra extends object = Record<never, never>> = ResourceJson<T['$inferSelect']> & Extra;
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L273)

### ResourceTableLike

Anything with Drizzle's inferred row types (a `pgTable(...)`).

```ts
interface ResourceTableLike {
    $inferSelect: object;
    $inferInsert: object;
}
```

Auto-imported in Vue components and pages.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `$inferSelect` | `object` |  | The row type the table returns. |
| `$inferInsert` | `object` |  | The values the table accepts on insert. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L253)

### useResource

Typed client for a public resource. By slug, everything is typed from the resource's
`defineResource()` (`Knit.Resources`): rows are what it serializes (as JSON, so dates are
strings), `create`/`update` take the table's insert type and `filters` keys are its
`filterFields`. An unknown literal slug is a compile error.

`list()` wraps `useFetch` (SSR, reactive `page`/`q`/`sort`/filters), so call it in `setup`.
`get`, `fetchPage`, `create`, `update`, `remove`, `schema` and `choices` are plain `$fetch`
calls; read their errors with `resourceParseError`.
With an explicit table type (and the fields `serialize()` adds).
A slug computed at runtime (a non-literal `string`): rows are plain records.

```ts
function useResource(slug: KnitResourceSlug): ResourceClient<Knit.Resources[slug]['row'], Knit.Resources[slug]['input']>
```

Auto-imported in Vue components and pages.

| Parameter | Type | Description |
| --- | --- | --- |
| `slug` | `Slug` | The resource's slug. |

**Example**

```ts
const comments = useResource('comments')
const { items, total, page, q, pending, refresh } = comments.list({
  filters: () => ({ postId: post.value?.id }),
  perPage: 20,
})
await comments.create({ postId: 3, body: 'Nice!' })
await comments.update(3, { body: 'Nicer!' })
```

**Example**

```ts
const comments = useResource('comments')
const { items, total, page, q, pending, refresh } = comments.list({
  filters: () => ({ postId: post.value?.id }),
  perPage: 20,
})
await comments.create({ postId: 3, body: 'Nice!' })
await comments.update(3, { body: 'Nicer!' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useResource.ts#L250)

## useUpload

### UploadCancelledError

An upload that `cancel()` stopped.

```ts
class UploadCancelledError extends Error {
    constructor();
}
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useUpload.ts#L20)

### UploadError

The server refused the upload, or it could not be sent. `status` is `0` for a network error.

```ts
class UploadError extends Error {
    constructor(message: string, readonly status: number);
}
```

Auto-imported in Vue components and pages.

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useUpload.ts#L28)

### useUpload

> **Experimental.** May change in a minor release; the changelog says when it does.

Uploads files to `/api/_knit/files` with progress, speed, time left and cancel, for upload UIs
of your own (`<KnitFileInput>` uses it). The browser streams the file and the server stores it
as it arrives, so large files are fine up to `NUXT_KNIT_STORAGE_MAX_SIZE`.
`check(file)` tells you before sending whether the server would refuse a file.

```ts
function useUpload();
```

Auto-imported in Vue components and pages.

**Example**

```ts
const { upload, cancel, progress, uploading } = useUpload()
const [file] = await upload(input.files![0]!)
// progress.value: { percent: 42, bytesPerSecond: 4_200_000, secondsLeft: 12, … }
```

**Example**

```ts
const { upload, cancel, progress, uploading } = useUpload()
const [file] = await upload(input.files![0]!)
// progress.value: { percent: 42, bytesPerSecond: 4_200_000, secondsLeft: 12, … }
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/composables/useUpload.ts#L58)

## See also

- [API reference](index.md)
