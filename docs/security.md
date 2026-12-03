# Security

CSRF protection, security headers and the Content-Security-Policy, all on by default.

Knit sets security headers, protects against CSRF and clickjacking, and sends a Content-Security-Policy with nonces. All of it is on by default and configured through `runtimeConfig.knit.security` (`NUXT_KNIT_SECURITY_*`, see `apps/web/.env.example`).

- **Headers on every response:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` (`SAMEORIGIN` in dev, so Nuxt DevTools works), `Cross-Origin-Opener-Policy: same-origin`, and `Strict-Transport-Security` for HTTPS requests in production. Behind a TLS-terminating proxy, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true`.
- **Content-Security-Policy with per-request nonces:** every `<script>`, `<style>` and preload `<link>` that Nuxt renders gets the nonce, including the payload, the color-mode script and streamed chunks. Scripts are limited to `'self'` plus the nonce. Dev also allows `'unsafe-eval'` and websockets for Vite. Add sources with `NUXT_KNIT_SECURITY_CSP_EXTRA="img-src https://cdn.example.com"`. If you render your own inline script, use `useCspNonce(event)`.
- **CSRF:** cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` requests to `/api/**`, and to [`defineEndpoint()`](endpoints.md) routes outside it (files under `server/routes/`), are rejected with **403** when `Sec-Fetch-Site` or `Origin` says they are cross-site. A plain handler under `server/routes/` that changes state is not covered: call `assertCsrf(event, { endpoint: true })` in it, or declare it with `defineEndpoint()`. Same-origin requests, `NUXT_BETTER_AUTH_URL` and `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS` pass. `/api/auth/**` keeps BetterAuth's own origin check. Requests without cookies (API clients, curl) aren't affected. Exempt webhooks with `NUXT_KNIT_SECURITY_CSRF_EXEMPT=/api/webhooks/`.

`pnpm manage check --deploy` runs the deployment checks: secret strength, an HTTPS `NUXT_BETTER_AUTH_URL`, CSP and CSRF enabled, HSTS, the setup wizard not `always`, the auto-migrate mode, a real mail backend, the tasks backend and the storage settings.

## See also

- [Deployment](deployment/index.md)
- [Configuration](configuration.md)
