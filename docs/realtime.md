# Realtime

Push events to browsers over Server-Sent Events or WebSockets: channels with permissions, a broker that works across processes, and model writes broadcast automatically.

Declare channels, publish to them from server code, and subscribe from Vue with `useRealtime()`. Channels are named groups of subscribers, and each channel decides who may listen. There are no consumer classes to write and no Redis to run.

```ts
// layers/blog/server/channels/comments.ts: who may listen
import { defineChannel } from '@knit-framework/core/realtime'
export const postComments = defineChannel('comments:post:{id}', { authorize: 'public' })

// layers/blog/server/database/schema.ts: what gets published
import { broadcastModel } from '@knit-framework/core/realtime'
broadcastModel(comment, { channel: row => `comments:post:${row.postId}` })
```

```vue
<!-- any page: keep a list fresh -->
<script setup lang="ts">
const { items, refresh } = useResource('comments').list({ filters: () => ({ postId: post.value?.id }) })
useRealtimeModel({ refresh }, () => `comments:post:${post.value?.id}`)
</script>
```

The example blog does exactly this: on `/blog/<slug>`, new comments appear without a reload, and approving a comment in the admin ("Approve selected") makes it appear for every visitor.

## SSE or WebSocket?

Both transports deliver the same events with the same authorization. Use **SSE** (the default) unless you have a reason not to:

- **SSE** is plain HTTP. It passes through proxies, CDNs and corporate firewalls, uses the session cookie like any request, and resumes after a reconnect with `Last-Event-ID`. The subscription is fixed per connection: changing channels reconnects. Under HTTP/1.1, browsers allow only about 6 connections per host, so each tab should keep one stream open (subscribe to several channels on it). HTTP/2 lifts the limit.
- **WebSocket** is one socket per tab that can subscribe and unsubscribe at runtime, and it can carry client-to-server messages later. Proxies need upgrade support (see [behind a proxy](#behind-a-proxy)), there is no replay, and some networks block it.

```ts
useRealtime('site:announcements')                           // SSE
useRealtime(['inbox:42', 'site'], { transport: 'ws' })      // WebSocket
```

## Channels

Each layer's `server/channels/*.ts` is discovered at build time, like tasks. Only **exported** `defineChannel()` results register. A running `pnpm dev` picks up new files by itself.

```ts
import { defineChannel } from '@knit-framework/core/realtime'

export const announcements = defineChannel('site:announcements', { authorize: 'public' })
export const inbox = defineChannel('inbox:{userId}', { authorize: ctx => ctx.user?.id === ctx.params.userId })
export const staffRoom = defineChannel('staff:*', { authorize: 'staff' })
export const moderation = defineChannel('moderation', { authorize: 'blog.change_comment' })
```

**Names.** A channel name is 1 to 200 characters of letters, digits and `_ - . : @`. Colons separate segments. In a declaration, a segment may be a literal, `*` (any one segment) or `{name}` (any one segment, available as `ctx.params.name`). When several declarations match, an exact name wins, then the one with the most literal segments, then the first one registered.

**Authorization.** `authorize` takes the same rules as [resource permissions](resources.md#permissions):

| Rule | Who may subscribe |
| --- | --- |
| `'public'` | Anyone, signed in or not |
| `'authenticated'` (**default**) | Any signed-in user |
| `'staff'` / `'superuser'` | By role |
| `'blog.change_comment'` | Users holding the permission (superusers hold all) |
| `(ctx) => boolean` | Your function; `ctx` has `channel`, `params`, `session`, `user`, `access`, `can(perm)` and `event` |
| `[ruleA, ruleB]` | Any of them (use a function for "all of") |

Subscribing to a name that matches no declared channel is denied. A denied request gets **401** when signed out and **403** when signed in. For SSE the whole request fails; on a WebSocket the server answers `{ type: 'error', channel, status, message }` and the socket stays open. A rule that throws denies. Banned users count as signed out.

Rules run when the client subscribes, and again while the connection is open. The server re-reads the session about once a minute (on the first heartbeat after 60 seconds) and, on a WebSocket, on every `subscribe`. Then it runs every channel's `authorize` rule again. When the user has signed out, been banned or lost the permission:

- **SSE:** the server sends `event: close` with `{ reason }` and ends the stream. The client reconnects and gets the usual 401 or 403.
- **WebSocket:** for each channel the rule now denies, the server sends `{ type: 'error', channel, status, message }` and then `{ type: 'unsubscribed', channel }`. The socket stays open for the channels that are still allowed.

From that point nothing more is delivered on the dropped channels, including messages already waiting in the queue. If the session can't be read (for example, the database is briefly unreachable), the connection keeps its current session and the server tries again at the next check. A sign-out therefore takes effect within about a minute plus one heartbeat.

**Filtering per subscriber.** `filter(message, ctx)` runs for every message and every subscriber. Return `true` to deliver, `false` to skip, or `{ event?, data? }` to deliver a modified message:

```ts
export const orderUpdates = defineChannel('shop:orders', {
  authorize: 'authenticated',
  filter(message, ctx) {
    const order = message.data as { id: number, customerId: string }
    return ctx.can('shop.view_order') || order.customerId === ctx.user?.id // staff, or your own order
  },
})
```

For model broadcasts, prefer a [row-level policy](permissions.md) on the model to a `filter`: the same rule then covers the API and the admin too. The blog's comment moderation is one (see below).

### Typed channels

Channel names and params are checked at compile time from the patterns you declare:

```ts
export const postComments = defineChannel('comments:post:{id}', {
  authorize: ctx => /^\d+$/.test(ctx.params.id),              // ctx.params is { id: string }
})

await publish(`comments:post:${post.id}`, 'created', data)     // ok: matches a declared pattern
await publish('comments:nope:1', 'created', data)              // compile error
useRealtime(() => `comments:post:${post.value.id}`, onMessage) // checked the same way
```

A name held in a plain `string` variable isn't checked, and `useRealtime<MyEvent>(…)` with an explicit
type argument skips the name check. `Knit.Channels` maps each pattern to its params.

## Publishing

```ts
import { publish } from '@knit-framework/core/realtime'   // auto-imported in Nitro code

await publish('site:announcements', 'posted', { title: 'Maintenance at 22:00' })
```

`data` must be JSON-serializable and is sent as JSON, so dates arrive as ISO strings. A message, envelope included, may be at most `NUXT_KNIT_REALTIME_MAX_PAYLOAD` bytes (64 KiB by default); a larger one throws `RealtimeError`. Send ids and small display fields, and let clients fetch the rest through their normal API. That keeps permissions in one place too.

`publish` works in route handlers, signal receivers, tasks (`server/tasks/*.ts`), `manage` commands and `pnpm manage shell`. Outside Nitro, the broker configures itself from `NUXT_KNIT_REALTIME_BACKEND` and `DATABASE_URL`. With the `memory` backend, an event published by a separate `manage worker` process reaches nobody, because no browser is connected to that process. Use `postgres` when a worker publishes.

## Broadcasting model writes

With a [row-level policy](permissions.md) on the model, `broadcastModel` sends a row's events only to subscribers who may see that row (its `scope` and `view` rule), on top of the channel's `authorize` and `filter`. An update that takes a row out of a subscriber's view reaches them as `deleted` with only the primary key (`{ id }`), so the row disappears from their page. They get that only if they could see the row before, or if Knit can't tell (a scope written as SQL). The blog's comments work this way: unapproving a comment removes it for visitors, live, with no `filter` on the channel.

This check applies to every delivery: live events, `Last-Event-ID` replays, and events from other instances through the `postgres` backend. Each model message carries a server-side marker (the table name and the primary key) that is removed before the message goes to a client. How the row is checked depends on where the message comes from:

- **Published by this process, still in the replay history:** the row is checked in memory, from the copy kept with the message. A `{ field: value }` scope needs no query, and an SQL scope needs one. The copy is kept only for models that have a policy, and only while the message is in the history (or, when the history is off or the message never came back from Postgres, for one minute).
- **Anything else** (an older replay, or another instance): the row is loaded from the database by primary key, as the subscriber, so its current `scope` and `view` apply. If it is visible, the event is delivered. A missing `updated` row arrives as `deleted` with only the id. A missing `created` row isn't sent. A `deleted` event always goes out with only the id, because the row can't be checked any more.
- **A table this process doesn't know** (another instance runs code that calls `broadcastModel` for a table this one doesn't): if that model had a policy when the message was published, the message is not delivered.

Subscribers with the same user and the same permissions share one check per message, so ten tabs of one user cost one query, not ten.

`broadcastModel(table, options)` connects `postSave` / `postDelete` receivers that publish `created`, `updated` and `deleted`. Call it at the bottom of the layer's `server/database/schema.ts`, next to the other signal receivers, so that the server and `manage` processes both broadcast:

```ts
broadcastModel(comment, {
  channel: row => `comments:post:${row.postId}`,                      // string, string[] or null to skip
  events: ['created', 'updated', 'deleted'],                          // default: all three
  serialize: row => ({ id: row.id, authorId: row.authorId, approved: row.approved }), // default: the whole row
})
```

**Transactions.** Events are published **after the write commits**, through `onCommit()`. A write that fails validation, or whose signal receiver throws, publishes nothing. `serialize` runs inside the transaction, so query with the `db` it receives. Writes nested inside another model write (made with `{ db: tx }` from a receiver) publish when the outermost write commits. If you wrap model writes in your own `db.transaction(...)`, Knit can't see that outer transaction: events go out when each inner write's savepoint is released, so they still go out if your transaction later rolls back. Use `atomic(db, tx => …)` from `@knit-framework/core/models` instead of `db.transaction` to get the deferred behaviour.

Only `useModel()` writes fire signals: the admin, resources, admin actions such as "Approve selected", seeds and your own code. Raw `useDB()` inserts, updates and deletes don't broadcast. `onCommit(db, fn)` is also available on its own. Its callbacks run in order before the write returns. Errors are logged, never thrown, because the data is already committed.

## Client: `useRealtime`

```ts
const live = useRealtime<{ id: number }>(() => `comments:post:${postId.value}`, {
  transport: 'sse',                       // or 'ws'
  onEvent: e => console.info(e.channel, e.event, e.data, e.id),
})
live.on('created', e => toast.add({ title: `Comment #${e.data.id}` }))   // '*' = every event
live.status.value     // 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'
live.lastEvent.value  // the last { channel, event, data, id }
live.error.value      // e.g. a denied WebSocket subscription
live.close()          // stop; live.open() starts again
```

- **SSR-safe.** On the server it returns inert refs and never connects.
- **Lifecycle.** Connects on mount (or immediately outside a component; pass `immediate: false` to call `open()` yourself) and closes when the component unmounts.
- **Reactive channels.** Pass a getter or ref. A falsy value or an empty list disconnects, and a change reconnects.
- **Reconnects** with exponential backoff and jitter (1 s, 2 s, 4 s, … up to `maxBackoff`, 30 s by default). The browser's built-in `EventSource` retry is replaced so that backoff applies. After an SSE reconnect, the last event id is sent so missed events are replayed where possible.

Pass `onResync` to hear when the server may have dropped events: after its Postgres connection comes back, events sent in the meantime are lost. Re-read what you show when it fires.

`useRealtimeModel(list, channels, options?)` keeps a list fresh. On `created` / `updated` / `deleted` it calls `list.refresh()` (debounced, 150 ms). It also refreshes once after any reconnect and on every resync. The list re-reads through its own API (for example `useResource().list()`), so scoping and permissions apply exactly as on the first load.

### Wire protocol

Use it from non-Vue clients.

- **SSE:** `GET /api/_realtime/sse?channel=a&channel=b` (at most `NUXT_KNIT_REALTIME_MAX_CHANNELS`, 20 by default). The server first sends an `event: ready` with `{ channels, replayed }`, then sends each event as a default `message` event whose `data` is `{ channel, event, data, id }` and whose SSE `id` is the same id. `event: ping` arrives every `NUXT_KNIT_REALTIME_HEARTBEAT` seconds (25 by default). `event: resync` means events may have been lost, so re-read your state. `event: close` (`{ reason }`) comes just before the server ends the stream, either because access was revoked or because the client fell too far behind.
- **WebSocket:** connect to `/api/_realtime/ws`, then send `{ "type": "subscribe", "channel": "…" }` or `{ "type": "unsubscribe", "channel": "…" }`. The server pushes events as `{ channel, event, data, id }` (no `type` key) and control frames with a `type`: `subscribed`, `unsubscribed`, `error` (`{ channel?, status, message }`), `resync` and a periodic `ping`. **Answer every `ping` with `{ "type": "pong" }`.** Any frame from the client counts as a sign of life, and after about two and a half heartbeats without one the server closes the socket with code 4408. A client may send `{ "type": "ping" }` and gets `pong`.

**Slow clients.** Each connection queues at most 1000 messages that are waiting to be filtered and sent. A client that falls further behind is disconnected so that it reconnects: an SSE stream gets `event: close` and ends (the reconnect then replays from `Last-Event-ID` where possible), and a WebSocket is closed with code 1013. A WebSocket is also closed when more than 64 times `NUXT_KNIT_REALTIME_MAX_PAYLOAD` bytes (4 MiB by default) sit unsent in its socket buffer.

Types and parsers for both live in `@knit-framework/core/realtime/types`.

### `Last-Event-ID`: best effort

Each process keeps its most recent `NUXT_KNIT_REALTIME_HISTORY` messages (200 by default) in memory. A reconnecting SSE client that sends `Last-Event-ID` (or `?lastEventId=`) gets the later messages for its channels, filtered as usual, and `ready.replayed` says how many. Replay is skipped (`replayed: null`) when:

- the id has already been dropped from the history,
- the server restarted, or
- the reconnect reached a different instance that never saw that id, or
- this instance's Postgres `LISTEN` connection was lost and restored in the meantime (the history has a gap, so it is cleared).

In those cases, re-fetch the state, as `useRealtimeModel` does. Messages are never stored in the database, and WebSockets have no replay.

## Backends and scaling

| `NUXT_KNIT_REALTIME_BACKEND` | Delivery | Use it for |
| --- | --- | --- |
| `memory` (default) | In-process | Development, PGlite, a single server process |
| `postgres` | `LISTEN/NOTIFY` on `DATABASE_URL` | Several app instances, or a separate `pnpm manage worker` that publishes |

With `postgres`, each process opens one dedicated `LISTEN knit_realtime` connection (only once something subscribes) and a small pool (at most 2 connections) for `NOTIFY`. Every instance receives every message and delivers it to its own subscribers. Things to know:

- **8000-byte NOTIFY limit.** Postgres rejects larger notification payloads, so Knit splits bigger messages into base64 chunks and reassembles them on the listening side (incomplete sets are dropped after 30 s). `maxPayload` caps the total size either way.
- **At most once.** Notifications aren't persisted. A listener that is reconnecting (after a database restart or a network blip, retried with backoff) misses what was sent meanwhile. When the connection comes back, every open connection on that instance gets a `resync` (SSE `event: resync`, WebSocket `{ type: 'resync' }`), and `useRealtimeModel` refreshes its list.
- **Dead connections are noticed.** The `LISTEN` connection uses TCP keepalive and runs `SELECT 1` every 30 seconds. A probe that fails or takes longer than 10 seconds counts as a lost connection and starts a reconnect. If the first connection fails at startup, it is retried with the same backoff (500 ms, doubling, up to 30 s). There is no need to wait for the next subscriber.
- **Poolers.** `LISTEN` needs a session-level connection. With PgBouncer in transaction mode, point `DATABASE_URL` for the app at a session-mode pool or straight at Postgres.
- **PGlite** is single-process, so the `postgres` backend requires a real server and fails at startup without a `postgres://` `DATABASE_URL`.

Open connections are cheap but not free: each SSE stream or socket holds a request, one listener per channel, a heartbeat timer and a session check about once a minute (one session read plus each channel's `authorize` rule). Plan for your peak number of concurrent tabs, and raise the process's file-descriptor limit if needed.

## Behind a proxy

**nginx**

```nginx
location /api/_realtime/ {
    proxy_pass http://knit;
    proxy_http_version 1.1;
    proxy_buffering off;                    # SSE; Knit also sends X-Accel-Buffering: no
    proxy_read_timeout 1h;                  # heartbeats every 25 s keep it alive anyway
    proxy_set_header Upgrade $http_upgrade; # WebSocket
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
# in http {}: map $http_upgrade $connection_upgrade { default upgrade; '' close; }
```

- Keep the heartbeat (`NUXT_KNIT_REALTIME_HEARTBEAT`) below every idle timeout on the path (nginx `proxy_read_timeout` defaults to 60 s, AWS ALB to 60 s, Cloudflare to 100 s).
- Don't compress `text/event-stream` at the proxy: gzip buffers it.
- Behind TLS termination, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true` so the WebSocket origin check sees `https://your.site` rather than the internal `http://` address.

## Security

- **Cross-site WebSocket hijacking.** Browsers attach cookies to WebSocket handshakes from any site, so the handshake is refused with 403 unless its `Origin` is the site itself, `NUXT_BETTER_AUTH_URL`, or one of `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS` (the origins the [CSRF guard](security.md) trusts). Clients that send no `Origin` (curl, servers) are allowed, because they don't carry a victim's cookies.
- SSE is a `GET` protected by the same-origin policy. A cross-site page can't read the stream.
- The CSP default `connect-src 'self'` already allows both endpoints on the same origin.
- Treat channel payloads like API responses. Everyone allowed on a channel receives them unless `filter` says otherwise.

## Limits and caveats

- At most 20 channels per connection (`NUXT_KNIT_REALTIME_MAX_CHANNELS`) and 64 KiB per message (`NUXT_KNIT_REALTIME_MAX_PAYLOAD`).
- Delivery is at most once and ordered per publisher. There are no acknowledgements or persistence. Treat events as hints to refresh, not as the source of truth.
- Authorization happens at subscribe time and is re-checked about once a minute (and on every WebSocket `subscribe`), so a revoked session can keep receiving for up to that long.
- WebSocket messages from the client are limited to subscribe, unsubscribe and ping.
- Serverless and edge deployments that cannot hold connections open are not supported. Use a long-running Node server.

## See also

- [Models & data](models.md): signals and `useModel`
- [Resources & forms](resources.md): permission rules and `useResource`
- [Background tasks](tasks.md): publishing from a worker
- [Security](security.md): trusted origins
- [Configuration](configuration.md): every `NUXT_KNIT_REALTIME_*` variable

Coming from Django? See the [mapping](coming-from-django.md#realtime).
