# Realtime

Channels, publishing, model broadcasts and the broker. For concepts and examples, read the [guide](../realtime.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/realtime`

### authorizeChannel

Decides whether `session` may subscribe to `name`. Unknown and invalid names are denied; a
denied signed-out visitor gets 401 (sign in might help), a signed-in user 403. A rule that throws
denies, unless `options.rethrow` is set: a re-check of an open subscription then tells "could not
be decided" from "no longer allowed".

```ts
async function authorizeChannel(name: string, session: AuthSession | null, event: ChannelEvent, channels?: readonly ChannelDefinition[], organization: ActorOrganization | null = null, options: {
    rethrow?: boolean;
} = {}): Promise<ChannelVerdict>;
```

`import { authorizeChannel } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L286)

### broadcastModel

Connects signal receivers that broadcast the table's writes. Returns a disconnect function.
Call it next to the table, at the bottom of the layer's `server/database/schema.ts`.

```ts
function broadcastModel(table: PgTable, options: BroadcastModelOptions): () => void
```

`import { broadcastModel } from '@knit-framework/core/realtime'`

**Example**

```ts
broadcastModel(comment, {
  channel: row => `comments:post:${row.postId}`,
  events: ['created', 'deleted'],
  serialize: row => ({ id: row.id, authorId: row.authorId, approved: row.approved }),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/model.ts#L82)

### BroadcastModelOptions

What `broadcastModel()` takes. `T` is the table and `C` the channel names it publishes to.

```ts
interface BroadcastModelOptions<T extends PgTable, C extends string = string> {
    channel: (row: Row<T>, event: ModelEvent) => KnitChannelInput<C> | readonly KnitChannelInput<C>[] | null | undefined;
    events?: readonly ModelEvent[];
    serialize?: (row: Row<T>, info: {
        event: ModelEvent;
        db: ModelDatabase;
    }) => MaybePromise<unknown>;
}
```

`import { BroadcastModelOptions } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `channel` | `(row: Row<T>, event: ModelEvent) => KnitChannelInput<C> | readonly KnitChannelInput<C>[] | null | undefined` |  | The channel(s) a row's events go to. Return `null` or `[]` to skip the row. Inside a project, a literal or template name has to match a declared channel (`Knit.Channels`). |
| `events?` | `readonly ModelEvent[]` | `['created', 'updated', 'deleted']` | Which events to publish. |
| `serialize?` | `(row: Row<T>, info: { event: ModelEvent, db: ModelDatabase }) => MaybePromise<unknown>` |  | The event payload. Default: the whole row. Runs inside the write's transaction: query with the `db` it receives. Keep it small (ids and display fields); payloads are capped at `maxPayload` (64 KiB by default). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/model.ts#L46)

### ChannelContext

What `authorize` rules and `filter` receive. `Params` comes from the pattern's `{name}` segments.

```ts
interface ChannelContext<Params = Record<string, string>> {
    channel: string;
    params: Params;
    session: AuthSession | null;
    user: AuthSession['user'] | null;
    access: AuthAccess;
    can: (perm: KnitPermissionInput) => boolean;
    organization: ActorOrganization | null;
    event: ChannelEvent;
}
```

`import { ChannelContext } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `channel` | `string` |  | The concrete channel name, e.g. `comments:post:3`. |
| `params` | `Params` |  | Pattern parameters, e.g. `{ id: '3' }` for `comments:post:{id}`. |
| `session` | `AuthSession | null` |  | `null` when signed out (banned users count as signed out). |
| `user` | `AuthSession['user'] | null` |  | The signed-in user, or `null`. |
| `access` | `AuthAccess` |  | The user's staff/superuser flags and permissions (empty when signed out). |
| `can` | `(perm: KnitPermissionInput) => boolean` |  | True if the user holds the permission; superusers hold every permission. |
| `organization` | `ActorOrganization | null` |  | The session's active organization and the user's role in it, or `null` (see docs/organizations.md). |
| `event` | `ChannelEvent` |  | The request behind the subscription. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L75)

### ChannelDefinition

`Name` is the literal pattern (`'comments:post:{id}'`); it ends up as a key of `Knit.Channels`.

```ts
interface ChannelDefinition<Name extends string = string> {
    readonly kind: 'knit-channel';
    readonly name: Name;
    readonly pattern: ChannelPattern;
    readonly options: ChannelOptions;
}
```

`import { ChannelDefinition } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `'knit-channel'` |  | Always `'knit-channel'`; how Knit recognises channel exports. |
| `name` | `Name` |  | The pattern as declared. |
| `pattern` | `ChannelPattern` |  | The compiled pattern. |
| `options` | `ChannelOptions` |  | The options passed to `defineChannel()`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L125)

### ChannelEvent

The request behind a subscription. For SSE it is the h3 event; for WebSocket subscriptions it
is the upgrade request (`path` and `headers` only).

```ts
interface ChannelEvent {
    path: string;
    headers: Headers;
}
```

`import { ChannelEvent } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Request path, including the query string. |
| `headers` | `Headers` |  | Request headers. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L67)

### ChannelFilterResult

Per-subscriber delivery decision: `true` delivers the message, `false`/`null`/`undefined` drops
it, and an object delivers a replacement (e.g. a redacted payload or a different event name).

```ts
type ChannelFilterResult = boolean | null | undefined | {
    event?: string;
    data?: unknown;
};
```

`import { ChannelFilterResult } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L109)

### ChannelOptions

What `defineChannel()` takes besides the name.

```ts
interface ChannelOptions<Params = Record<string, string>> {
    authorize?: ChannelRule<Params>;
    filter?: (message: RealtimeMessage, ctx: ChannelContext<Params>) => MaybePromise<ChannelFilterResult>;
    description?: string;
}
```

`import { ChannelOptions } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `authorize?` | `ChannelRule<Params>` | `'authenticated'` | Who may subscribe. |
| `filter?` | `(message: RealtimeMessage, ctx: ChannelContext<Params>) => MaybePromise<ChannelFilterResult>` |  | Runs for every message and subscriber; use it to hide data some subscribers may not see. |
| `description?` | `string` |  | Shown in logs and docs. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L112)

### ChannelPattern

A compiled channel pattern, as `ChannelDefinition.pattern` holds it.

```ts
interface ChannelPattern {
    readonly source: string;
    readonly exact: boolean;
    readonly specificity: number;
    readonly paramNames: readonly string[];
    match(name: string): Record<string, string> | null;
}
```

`import { ChannelPattern } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `source` | `string` |  | The pattern as declared, e.g. `comments:post:{id}`. |
| `exact` | `boolean` |  | True when the pattern has no wildcard or parameter. |
| `specificity` | `number` |  | Number of literal segments; more literal = more specific. |
| `paramNames` | `readonly string[]` |  | Names of the `{name}` segments, in order. |
| `match` | `(name: string) => Record<string, string> | null` |  | Parameters when `name` matches, else `null`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/patterns.ts#L14)

### ChannelPatternError

Thrown (`KNIT_E1601`) by `defineChannel()` for an invalid pattern.

```ts
class ChannelPatternError extends KnitError {
    constructor(source: string, reason: string);
}
```

`import { ChannelPatternError } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/patterns.ts#L31)

### ChannelRule

Who may subscribe; the same vocabulary as resource permissions:
`'public' | 'authenticated' | 'staff' | 'superuser' | '<app>.<perm>' | (ctx) => boolean`,
or an array (allowed if any entry allows).

```ts
type ChannelRule<Params = Record<string, string>> = ResourceLevel | KnitPermissionRule | ((ctx: ChannelContext<Params>) => MaybePromise<boolean>) | readonly ChannelRule<Params>[];
```

`import { ChannelRule } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L99)

### ChannelVerdict

What `authorizeChannel()` resolves with: the definition and context, or an HTTP status and message.

```ts
type ChannelVerdict = {
    ok: true;
    definition: ChannelDefinition;
    ctx: ChannelContext;
} | {
    ok: false;
    status: 400 | 401 | 403;
    message: string;
};
```

`import { ChannelVerdict } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L276)

### checkChannelRule

Evaluates one rule. Arrays are "any of"; unknown strings without a dot deny.

```ts
async function checkChannelRule(rule: ChannelRule, ctx: ChannelContext): Promise<boolean>;
```

`import { checkChannelRule } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L252)

### clearChannels

Empties the registry (tests).

```ts
function clearChannels(): void;
```

`import { clearChannels } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L202)

### closeRealtime

Closes and forgets the process broker (server shutdown, tests).

```ts
async function closeRealtime(): Promise<void>;
```

`import { closeRealtime } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L388)

### configureRealtime

Replaces the process broker (closing the previous one). The server calls it at startup from
`runtimeConfig`; other processes get a broker configured from the environment on first use, so
call it yourself only to use different settings, e.g. in a test.

```ts
async function configureRealtime(settings: Partial<RealtimeSettings> = {}): Promise<RealtimeBroker>;
```

`import { configureRealtime } from '@knit-framework/core/realtime'`

**Example**

```ts
await configureRealtime({ backend: 'memory', history: 0 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L361)

### createChannelContext

Builds the context for a subscription. Banned users are treated as signed out.

```ts
function createChannelContext(channel: string, params: Record<string, string>, session: AuthSession | null, event: ChannelEvent, organization: ActorOrganization | null = null): ChannelContext;
```

`import { createChannelContext } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L230)

### DEFAULT_MAX_QUEUE

Messages one connection may have waiting before it is closed.

```ts
const DEFAULT_MAX_QUEUE: 1000
```

`import { DEFAULT_MAX_QUEUE } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/connection.ts#L28)

### DEFAULT_REALTIME_SETTINGS

The settings used for anything `configureRealtime()` is not given.

```ts
const DEFAULT_REALTIME_SETTINGS: RealtimeSettings
```

`import { DEFAULT_REALTIME_SETTINGS } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L78)

### DEFAULT_REVALIDATE_MS

How often the session behind a connection is re-checked.

```ts
const DEFAULT_REVALIDATE_MS: 60000
```

`import { DEFAULT_REVALIDATE_MS } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/connection.ts#L30)

### defineChannel

Declares a channel (or a family of channels, with `*` / `{param}` segments). Export it.
`ctx.params` in `authorize` / `filter` is typed from the pattern's `{name}` segments.

```ts
function defineChannel(name: string, options?: ChannelOptions): ChannelDefinition
```

`import { defineChannel } from '@knit-framework/core/realtime'`

**Example**

```ts
// layers/blog/server/channels/comments.ts
export const announcements = defineChannel('site:announcements', { authorize: 'public' })
export const inbox = defineChannel('inbox:{userId}', {
  authorize: ctx => ctx.user?.id === ctx.params.userId,
})
export const moderation = defineChannel('moderation', { authorize: 'blog.change_comment' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L149)

### filterForSubscriber

Applies the channel's `filter` for one subscriber: the message to send, or `null` to skip it.

```ts
async function filterForSubscriber(definition: ChannelDefinition, message: RealtimeMessage, ctx: ChannelContext): Promise<RealtimeMessage | null>;
```

`import { filterForSubscriber } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L312)

### getBroker

The process broker, configured from the environment if nothing configured it yet.

```ts
async function getBroker(): Promise<RealtimeBroker>;
```

`import { getBroker } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L380)

### getChannels

Every registered channel declaration.

```ts
function getChannels(): ChannelDefinition[];
```

`import { getChannels } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L197)

### isTrustedOrigin

True when a handshake with this `Origin` may proceed. No `Origin` (curl, server-to-server
clients) carries no ambient browser credentials and is allowed, like the CSRF guard does.

```ts
function isTrustedOrigin(origin: string | null | undefined, requestOrigin: string, trustedOrigins: readonly string[]): boolean;
```

`import { isTrustedOrigin } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/origin.ts#L13)

### KnitChannelInput

Parameter type for a channel name `C` (a `const` type parameter): a string literal or template
has to match a declared pattern, a non-literal `string` passes unchecked.

```ts
type KnitChannelInput<C extends string> = C // when C matches KnitChannelName, or is a plain string
```

`import { KnitChannelInput } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L246)

### KnitChannelName

A concrete channel name: matches one of the declared patterns
(`` `comments:post:${string}` ``). `string` when the project declares none.

```ts
type KnitChannelName = KnitChannelNameOf<KnitChannelPattern>;
```

`import { KnitChannelName } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L239)

### KnitChannelParams

`'comments:post:{id}'` → `{ id: string }`; `*` segments add nothing.

```ts
type KnitChannelParams<Pattern extends string> = Record<param, string> // one key per {param} in Pattern
```

`import { KnitChannelParams } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L200)

### KnitChannelPattern

A registered channel pattern; `string` when the project declares none.

```ts
type KnitChannelPattern = OrString<keyof KnitChannels & string>;
```

`import { KnitChannelPattern } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L233)

### KnitChannels

The project's channels by pattern: `KnitChannels['comments:post:{id}']` is `{ id: string }`.

```ts
type KnitChannels = { [pattern: string]: KnitChannelParams<pattern> }
```

`import { KnitChannels } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L230)

### MODEL_EVENTS

Events `broadcastModel()` publishes.

```ts
const MODEL_EVENTS: readonly ["created", "updated", "deleted"]
```

`import { MODEL_EVENTS } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L73)

### ModelEvent

An event `broadcastModel()` publishes: `created`, `updated` or `deleted`.

```ts
type ModelEvent = (typeof MODEL_EVENTS)[number];
```

`import { ModelEvent } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L75)

### publish

Publishes an event to a channel from any server code: routes, signal receivers, tasks,
`manage` commands. Resolves with the delivered message.

Inside a project a literal channel name has to match a declared channel (`Knit.Channels`); a
non-literal `string` is not checked at compile time.

```ts
function publish<T>(channel: KnitChannelInput, event: string, data: T): Promise<RealtimeMessage>
```

`import { publish } from '@knit-framework/core/realtime'`

**Example**

```ts
await publish('site:announcements', 'posted', { title: 'Maintenance at 22:00' })

// Send ids and small display fields; clients fetch the rest through the API
await publish(`comments:post:${post.id}`, 'created', { id: comment.id })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L410)

### REALTIME_BASE

Base path of the realtime endpoints.

```ts
const REALTIME_BASE: "/api/_realtime"
```

`import { REALTIME_BASE } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L14)

### REALTIME_SSE_PATH

The Server-Sent Events endpoint: `GET` with one `channel` query parameter per channel.

```ts
const REALTIME_SSE_PATH: "/api/_realtime/sse"
```

`import { REALTIME_SSE_PATH } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L16)

### REALTIME_WS_PATH

The WebSocket endpoint; subscriptions are sent as `RealtimeClientMessage` frames.

```ts
const REALTIME_WS_PATH: "/api/_realtime/ws"
```

`import { REALTIME_WS_PATH } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L18)

### RealtimeBackend

How a broker moves messages between processes. Knit ships the `memory` and `postgres` backends.

```ts
interface RealtimeBackend {
    readonly name: RealtimeBackendName;
    publish(message: RealtimeMessage, encoded: string): Promise<void>;
    start(deliver: (message: RealtimeMessage) => void, resync?: () => void): Promise<void>;
    close(): Promise<void>;
}
```

`import { RealtimeBackend } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `RealtimeBackendName` |  | Which backend this is. |
| `publish` | `(message: RealtimeMessage, encoded: string) => Promise<void>` |  | Sends a message to every process (including this one, through `deliver`). |
| `start` | `(deliver: (message: RealtimeMessage) => void, resync?: () => void) => Promise<void>` |  | Starts receiving; called once, on the first local subscription. A backend that can lose messages (a dropped connection) calls `resync` once it receives again, so subscribers refresh. |
| `close` | `() => Promise<void>` |  | Stops receiving and releases connections. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L27)

### RealtimeBackendName

The realtime backends: `memory` (one process) or `postgres` (`LISTEN/NOTIFY`, every process).

```ts
type RealtimeBackendName = 'memory' | 'postgres';
```

`import { RealtimeBackendName } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L24)

### RealtimeBroker

Publishes messages through a backend and delivers them to this process's subscribers, keeping a
short history for replay. There is one per process: get it with `getBroker()`.

```ts
class RealtimeBroker {
    constructor(readonly backend: RealtimeBackend, readonly settings: RealtimeSettings);
    start(): Promise<void>;
    async publish<T>(channel: string, event: string, data: T, local?: object, model?: RealtimeModelMarker): Promise<RealtimeMessage>;
    subscribe(channel: string, listener: RealtimeListener): () => void;
    get listenerCount(): number {
        let n = 0;
        for (const set of this.listeners.values())
            n += set.size;
        return n;
    }
    subscriberCounts(): Map<string, number>;
    since(lastId: string, channels: ReadonlySet<string>): RealtimeMessage[] | null;
    onResync(listener: () => void): () => void;
    async close(): Promise<void>;
}
```

`import { RealtimeBroker } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L189)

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

`import { RealtimeEnvelope } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `channel` | `string` |  | The channel it was published on, e.g. `comments:post:3`. |
| `event` | `string` |  | The event name, e.g. `created`. |
| `data` | `T` |  | The payload, after a JSON round trip (dates are ISO strings). |
| `id` | `string` |  | Unique, roughly time-ordered id (also the SSE `id`, for `Last-Event-ID`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L32)

### RealtimeError

Thrown by the broker: invalid channel or event names, oversized messages, a closed broker, bad settings.

```ts
class RealtimeError extends KnitError {
    constructor(code: KnitErrorCode, message: string);
}
```

`import { RealtimeError } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L87)

### RealtimeListener

A local subscriber, as passed to `RealtimeBroker.subscribe()`.

```ts
type RealtimeListener = (message: RealtimeMessage) => void;
```

`import { RealtimeListener } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L42)

### RealtimeMessage

A message as the broker passes it around: what subscribers receive, plus `model` on
`broadcastModel()` messages (never sent to subscribers).

```ts
type RealtimeMessage<T = unknown> = RealtimeEnvelope<T> & {
    model?: RealtimeModelMarker;
};
```

`import { RealtimeMessage } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L41)

### RealtimeModelMarker

Marks a `broadcastModel()` message, so any process that delivers it (a replay, another instance
through the postgres backend) can apply the model's row-level policy. Server-side only: it is
removed before a message is sent to a subscriber.

```ts
interface RealtimeModelMarker {
    table: string;
    key: string;
    id: string | number;
    policy: boolean;
}
```

`import { RealtimeModelMarker } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `string` |  | The table name (`getTableName`). |
| `key` | `string` |  | The primary key's property name. |
| `id` | `string | number` |  | The row's primary key value. |
| `policy` | `boolean` |  | Whether the model had a row-level policy when the message was published. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L26)

### RealtimeSettings

Broker settings (`NUXT_KNIT_REALTIME_*`), as `configureRealtime()` takes them.

```ts
interface RealtimeSettings {
    backend: RealtimeBackendName;
    url?: string | undefined;
    listenUrl?: string | undefined;
    history: number;
    maxPayload: number;
    heartbeat: number;
    maxChannels: number;
}
```

`import { RealtimeSettings } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `backend` | `RealtimeBackendName` | `'memory'` | `memory` or `postgres`. |
| `url?` | `string | undefined` |  | Postgres URL for the `postgres` backend (publishing; a pooled URL is fine). |
| `listenUrl?` | `string | undefined` |  | URL for the LISTEN connection, which needs a session of its own (`DATABASE_DIRECT_URL`); default `url`. |
| `history` | `number` | `200` | Messages kept for `Last-Event-ID` replay. |
| `maxPayload` | `number` | `65536` | Largest serialized message, in bytes. |
| `heartbeat` | `number` | `25` | Seconds between heartbeats on open connections. |
| `maxChannels` | `number` | `20` | Channels one connection may subscribe to. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L45)

### RealtimeTransport

How `useRealtime()` connects: Server-Sent Events (`sse`) or WebSocket (`ws`).

```ts
type RealtimeTransport = 'sse' | 'ws';
```

`import { RealtimeTransport } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L67)

### resolveChannel

The declared channel `name` belongs to: an exact declaration wins, then the pattern with the
most literal segments, then the first registered. `null` when nothing matches.

```ts
function resolveChannel(name: string, channels: readonly ChannelDefinition[] = getChannels()): ResolvedChannel | null;
```

`import { resolveChannel } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L218)

### ResolvedChannel

A concrete channel name matched to its declaration, as `resolveChannel()` returns it.

```ts
interface ResolvedChannel {
    definition: ChannelDefinition;
    params: Record<string, string>;
}
```

`import { ResolvedChannel } from '@knit-framework/core/realtime'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `definition` | `ChannelDefinition` |  | The matching declaration. |
| `params` | `Record<string, string>` |  | Values of the pattern's `{name}` segments. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L207)

### RevokedChannel

A denied channel, as `onRevoked` receives it.

```ts
type RevokedChannel = Extract<ChannelVerdict, {
    ok: false;
}>;
```

`import { RevokedChannel } from '@knit-framework/core/realtime'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/connection.ts#L33)

## `@knit-framework/core/realtime/types`

### CHANNEL_NAME_RE

Channel names: 1–200 chars of letters, digits and `_ - . :

```ts
const CHANNEL_NAME_RE: RegExp
```

`import { CHANNEL_NAME_RE } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L21)

### isValidChannelName

True when `name` is a valid concrete channel name (see `CHANNEL_NAME_RE`) with no empty
`:` segment.

```ts
function isValidChannelName(name: string): boolean;
```

`import { isValidChannelName } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L27)

### MODEL_EVENTS

Events `broadcastModel()` publishes.

```ts
const MODEL_EVENTS: readonly ["created", "updated", "deleted"]
```

`import { MODEL_EVENTS } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L73)

### ModelEvent

An event `broadcastModel()` publishes: `created`, `updated` or `deleted`.

```ts
type ModelEvent = (typeof MODEL_EVENTS)[number];
```

`import { ModelEvent } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L75)

### REALTIME_BASE

Base path of the realtime endpoints.

```ts
const REALTIME_BASE: "/api/_realtime"
```

`import { REALTIME_BASE } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L14)

### REALTIME_SSE_PATH

The Server-Sent Events endpoint: `GET` with one `channel` query parameter per channel.

```ts
const REALTIME_SSE_PATH: "/api/_realtime/sse"
```

`import { REALTIME_SSE_PATH } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L16)

### REALTIME_WS_PATH

The WebSocket endpoint; subscriptions are sent as `RealtimeClientMessage` frames.

```ts
const REALTIME_WS_PATH: "/api/_realtime/ws"
```

`import { REALTIME_WS_PATH } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L18)

### RealtimeClientMessage

A WebSocket frame from the client: subscribe, unsubscribe or a heartbeat.

```ts
type RealtimeClientMessage = {
    type: 'subscribe' | 'unsubscribe';
    channel: string;
} | {
    type: 'ping';
} | {
    type: 'pong';
};
```

`import { RealtimeClientMessage } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L52)

### RealtimeControlMessage

A WebSocket frame from the server that is not an envelope: subscription results, errors, heartbeats.

```ts
type RealtimeControlMessage = {
    type: 'subscribed' | 'unsubscribed';
    channel: string;
} | {
    type: 'error';
    channel?: string;
    status: 400 | 401 | 403;
    message: string;
} | {
    type: 'ping';
} | {
    type: 'pong';
} | {
    type: 'resync';
};
```

`import { RealtimeControlMessage } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L58)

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

`import { RealtimeEnvelope } from '@knit-framework/core/realtime/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `channel` | `string` |  | The channel it was published on, e.g. `comments:post:3`. |
| `event` | `string` |  | The event name, e.g. `created`. |
| `data` | `T` |  | The payload, after a JSON round trip (dates are ISO strings). |
| `id` | `string` |  | Unique, roughly time-ordered id (also the SSE `id`, for `Last-Event-ID`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L32)

### RealtimeReady

Payload of the SSE `ready` event. `replayed` is `null` when no replay was asked for or possible.

```ts
interface RealtimeReady {
    channels: string[];
    replayed: number | null;
}
```

`import { RealtimeReady } from '@knit-framework/core/realtime/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `channels` | `string[]` |  | The channels the connection is subscribed to. |
| `replayed` | `number | null` |  | Messages replayed after `Last-Event-ID`, or `null`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L44)

### RealtimeStatus

`idle` before connecting (and during SSR), `reconnecting` while waiting to retry.

```ts
type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
```

`import { RealtimeStatus } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L70)

### RealtimeTransport

How `useRealtime()` connects: Server-Sent Events (`sse`) or WebSocket (`ws`).

```ts
type RealtimeTransport = 'sse' | 'ws';
```

`import { RealtimeTransport } from '@knit-framework/core/realtime/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/realtime.ts#L67)

## See also

- [API reference](index.md)
