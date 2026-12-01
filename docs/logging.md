# Logging

Knit logs through [LogLayer](https://loglayer.dev): colourful, readable lines while you develop and structured JSON in production. Secrets are always redacted.

```text
19:29:01 ▶ INFO [knit:tasks] 2 task(s) (immediate backend): blog.stats, blog.word-count
19:29:01 ▶ INFO [knit:db] Applied 3 migration(s): 0000_initial, 0001_auth_groups, 0002_blog_comments
19:31:04 ▶ INFO GET /blog 200 226ms requestId=29483868 method=GET path=/blog status=200 ms=226
19:30:24 ▶ WARN GET /api/_admin 401 17ms requestId=e79fbd07 method=GET path=/api/_admin status=401 ms=17
```

```json
{"level":"info","time":"2026-11-30T17:34:57.868Z","msg":"GET /admin/blog_post 200 37ms","requestId":"c1992bee","method":"GET","path":"/admin/blog_post","status":200,"ms":37}
{"level":"info","time":"2026-11-30T17:35:06.300Z","msg":"GET /api/_admin/blog_category/_choices?limit=25 200 2ms","requestId":"f66fa21f","method":"GET","path":"/api/_admin/blog_category/_choices","userId":"Hqo3jkaeKfirXHoDoVnfpSLOVPnVjJ2Z","status":200,"ms":2}
```

Requests that authenticate (API calls, `requireAuth`) also carry `userId`.

| You want | Use |
| --- | --- |
| A logger with a scope | `useLogger('billing')` (server) / `getLogger('billing')` (anywhere, incl. CLI and tasks) |
| To set the level and format | `NUXT_KNIT_LOG_LEVEL` / `NUXT_KNIT_LOG_FORMAT` (or `runtimeConfig.knit.log`) |
| Request context on every line | `useRequestLogger(event)`: every line carries `requestId`, `method`, `path`, `userId` |
| Request logs | Built in: one line per request (status, duration) and every unhandled 5xx with its stack |

## Usage

```ts
// server/api/orders.post.ts
export default defineEventHandler(async (event) => {
  const log = useRequestLogger(event)          // carries requestId, method, path, userId
  const order = await useModel(tables.order).createFromInput(await readBody(event))
  log.withMetadata({ orderId: order.id, total: order.total }).info('Order created')
  return order
})
```

```ts
// Anywhere on the server: an app-wide or scoped logger
const log = useLogger('billing')               // prints "[knit:billing] …"
log.withError(error).error('Charge failed')    // error serialized with message + stack
log.debug('Retrying', { attempt })              // levels: trace, debug, info, warn, error, fatal
```

Code that also runs outside Nitro (tasks run by `pnpm manage worker`, custom commands, seeds) imports the same logger: `import { getLogger } from '@knit-framework/core/logger'`.

The full LogLayer API is available: `withMetadata`, `withContext`, `withError`, `child()`, `withPrefix`, plus [transports](https://loglayer.dev/transports/) (Datadog, OpenTelemetry, Pino, files…) and [plugins](https://loglayer.dev/plugins/).

## Configuration

| Env var | Default | Description |
| --- | --- | --- |
| `NUXT_KNIT_LOG_LEVEL` | `debug` in dev, `info` in production | Minimum level: `trace` · `debug` · `info` · `warn` · `error` · `fatal` |
| `NUXT_KNIT_LOG_FORMAT` | `pretty` in dev, `json` in production | `pretty` (Simple Pretty Terminal) · `json` (one object per line on stdout) |
| `NUXT_KNIT_LOG_REQUESTS` | `true` | One line per page view or API call; 4xx log as `warn`, 5xx as `error` with the stack. Assets, HMR and the server's own in-process fetches during SSR are skipped |
| `NUXT_KNIT_LOG_REDACT` | — | Extra keys to redact, comma-separated ([fast-redact](https://github.com/davidmarkclements/fast-redact) paths, e.g. `ssn,card.number`) |

`password`, `newPassword`, `currentPassword`, `token`, `accessToken`, `refreshToken`, `secret`, `authorization`, `cookie` and `apiKey` are redacted at the top level and one level deep, whatever you configure.

Request lines and the `path` field never carry secrets: the query string keeps only pagination and sorting keys (`page`, `limit`, `offset`, `sort`, …), so `?token=…` or an OAuth `?code=…&state=…` never reach the logs, and the token in `/api/auth/reset-password/<token>` is logged as `[redacted]`.

The request id comes from an incoming `X-Request-Id` header when a proxy sets one, so logs line up across services.

## Traces

With OpenTelemetry turned on, every log line written during a request also carries `traceId` and `spanId`, so a log line leads to its trace. See [Observability](observability.md).

## See also

- [Observability](observability.md)
- [Configuration](configuration.md)
- [Deployment](deployment/index.md)
- [Background tasks](tasks.md)
