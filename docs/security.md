# Security

CSRF protection, security headers, the Content-Security-Policy and rate limits, all on by default.

Knit sets security headers, protects against CSRF and clickjacking, and sends a Content-Security-Policy with nonces. All of it is on by default and configured through `runtimeConfig.knit.security` (`NUXT_KNIT_SECURITY_*`, see `apps/web/.env.example`).

- **Headers on every response:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` (`SAMEORIGIN` in dev, so Nuxt DevTools works), `Cross-Origin-Opener-Policy: same-origin`, and `Strict-Transport-Security` for HTTPS requests in production. Behind a TLS-terminating proxy, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true`.
- **Content-Security-Policy with per-request nonces:** every `<script>`, `<style>` and preload `<link>` that Nuxt renders gets the nonce, including the payload, the color-mode script and streamed chunks. Scripts are limited to `'self'` plus the nonce. Dev also allows `'unsafe-eval'` and websockets for Vite and, while [Nuxt DevTools](devtools.md) is on (`devtools.enabled`), what DevTools loads from other hosts: its icons from the Iconify API (`connect-src https://api.iconify.design https://api.simplesvg.com https://api.unisvg.com`), module favicons (`img-src https:`) and the Icônes tab (`frame-src https://icones.js.org`). None of this reaches a production build. Add sources with `NUXT_KNIT_SECURITY_CSP_EXTRA="img-src https://cdn.example.com"`. If you render your own inline script, use `useCspNonce(event)`.
- **CSRF:** cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` requests to `/api/**`, and to [`defineEndpoint()`](endpoints.md) routes outside it (files under `server/routes/`), are rejected with **403** when `Sec-Fetch-Site` or `Origin` says they are cross-site. A plain handler under `server/routes/` that changes state is not covered: call `assertCsrf(event, { endpoint: true })` in it, or declare it with `defineEndpoint()`. Same-origin requests, `NUXT_BETTER_AUTH_URL` and `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS` pass. `/api/auth/**` keeps BetterAuth's own origin check. Requests without cookies (API clients, curl) aren't affected. Exempt webhooks with `NUXT_KNIT_SECURITY_CSRF_EXEMPT=/api/webhooks/`.

## Rate limiting

Knit counts requests per caller and answers **429** when a caller goes over a limit. On by default:

| What | Default per caller | Setting |
| --- | --- | --- |
| Writes (`POST`, `PATCH`, `PUT`, `DELETE`) to resources and `defineEndpoint()` routes | 120 a minute | `NUXT_KNIT_RATE_LIMIT_WRITES` |
| Uploads (`POST /api/_knit/files`) | 30 a minute | `NUXT_KNIT_RATE_LIMIT_UPLOADS` |
| Reads from resources and endpoints | no limit | `NUXT_KNIT_RATE_LIMIT_READS` |
| Sign-in, sign-up, password reset | BetterAuth's limits | `NUXT_BETTER_AUTH_RATE_LIMIT` |

`0` turns one of them off; `NUXT_KNIT_RATE_LIMIT_ENABLED=false` turns off everything but the sign-in limits.

**Who is a caller:** the [API token](api-tokens.md) of a token request, else the signed-in user, else the client's IP address. Behind a proxy, set `NUXT_BETTER_AUTH_TRUST_PROXY=true` so the address comes from `X-Forwarded-For`; without it every visitor behind the proxy counts as one.

**Per route.** The defaults are one budget per caller across all routes. A resource or endpoint with its own rule gets its own budget:

```ts
export default defineResource(comment, {
  rateLimit: { write: { max: 10, window: 60 }, read: { max: 600, window: 60 } },   // or one rule for both, or false
})

export default defineEndpoint({
  permission: 'public',
  rateLimit: { max: 5, window: 3600 },   // five an hour
  // …
})
```

In a plain handler, call `await assertRateLimit(event, 'export', { max: 5, window: 3600 })`: it throws the 429 for you. `checkRateLimit(key, rule)` from `@knit-framework/core/rate-limit` counts against any key and returns `{ allowed, remaining, resetAt }`.

**The response.** A refused request gets `Retry-After` (seconds), and every limited response carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`. Limited operations list the 429 in the OpenAPI document.

**Where counts are kept.** `NUXT_KNIT_RATE_LIMIT_STORE=database` (the default) keeps them in the `knit_rate_limit` table, one small upsert per limited request, so the limits hold across every instance; the sign-in limits use the same store. `memory` keeps them in the process: faster, and each instance counts alone. The hourly task `knit.prune-rate-limits` removes expired rows (it needs the [database task backend](tasks.md); without it, rows are reused and the table stays as large as the number of callers).

If the store fails (the database is down, the table is not migrated yet), requests are let through and the error is logged: a broken limiter must not take the site down.

Windows are fixed: a caller can make `max` requests at the end of one window and `max` more at the start of the next. Treat the numbers as protection against runaway scripts and abuse, not as exact quotas, and keep heavy protection (DDoS) at your proxy or CDN.

`pnpm manage check --deploy` runs the deployment checks: secret strength, an HTTPS `NUXT_BETTER_AUTH_URL`, CSP and CSRF enabled, HSTS, the setup wizard not `always`, whether anyone can create an account (`knit.accounts.allowSignup`, see [Sign-up](auth.md#sign-up)), the auto-migrate mode, a real mail backend, the tasks backend and the storage settings.

## See also

- [API tokens](api-tokens.md)
- [Deployment](deployment/index.md)
- [Configuration](configuration.md)
