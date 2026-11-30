# Logging

Knit logs through [LogLayer](https://loglayer.dev): colourful, readable lines while you develop and structured JSON in production. Secrets are always redacted.

```text
19:29:01 ▶ INFO [knit:tasks] 2 task(s) (immediate backend): blog.stats, blog.word-count
19:29:01 ▶ INFO [knit:db] Applied 3 migration(s): 0000_initial, 0001_django_parity, 0002_blog_comments
19:31:04 ▶ INFO GET /blog 200 226ms requestId=29483868 method=GET path=/blog status=200 ms=226
19:30:24 ▶ WARN GET /api/_admin 401 17ms requestId=e79fbd07 method=GET path=/api/_admin status=401 ms=17
```

```json
{"level":"info","time":"2026-11-30T14:02:14.512Z","msg":"GET /admin/blog_post 200 38ms","requestId":"3f9c2a1b","method":"GET","path":"/admin/blog_post","userId":"7yqO…","status":200,"ms":38}
```

| Django | Knit |
| --- | --- |
| `logging.getLogger(__name__)` | `useLogger('billing')` (server) / `getLogger('billing')` (anywhere, incl. CLI and tasks) |
| `LOGGING` dict (handlers, formatters, levels) | `NUXT_KNIT_LOG_LEVEL` / `NUXT_KNIT_LOG_FORMAT` (or `runtimeConfig.knit.log`) |
| `request` in log records | `useRequestLogger(event)`: every line carries `requestId`, `method`, `path`, `userId` |
| `django.request` logger | One line per request (status, duration) and every unhandled 5xx with its stack |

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

Code that also runs outside Nitro (tasks run by `pnpm manage worker`, custom commands, seeds) imports the same logger: `import { getLogger } from '@framework/core/logger'`.

The full LogLayer API is available: `withMetadata`, `withContext`, `withError`, `child()`, `withPrefix`, plus [transports](https://loglayer.dev/transports/) (Datadog, OpenTelemetry, Pino, files…) and [plugins](https://loglayer.dev/plugins/).

## Configuration

| Env var | Default | Description |
| --- | --- | --- |
| `NUXT_KNIT_LOG_LEVEL` | `debug` in dev, `info` in production | Minimum level: `trace` · `debug` · `info` · `warn` · `error` · `fatal` |
| `NUXT_KNIT_LOG_FORMAT` | `pretty` in dev, `json` in production | `pretty` (Simple Pretty Terminal) · `json` (one object per line on stdout) |
| `NUXT_KNIT_LOG_REQUESTS` | `true` | One line per page view or API call; 4xx log as `warn`, 5xx as `error` with the stack. Assets, HMR and the server's own in-process fetches during SSR are skipped |
| `NUXT_KNIT_LOG_REDACT` | — | Extra keys to redact, comma-separated ([fast-redact](https://github.com/davidmarkclements/fast-redact) paths, e.g. `ssn,card.number`) |

`password`, `newPassword`, `currentPassword`, `token`, `accessToken`, `refreshToken`, `secret`, `authorization`, `cookie` and `apiKey` are redacted at the top level and one level deep, whatever you configure.

The request id comes from an incoming `X-Request-Id` header when a proxy sets one, so logs line up across services.

## See also

- [Configuration](configuration.md)
- [Deployment](deployment.md)
- [Background tasks](tasks.md)
