# Security

CSRF checks, security headers and Content-Security-Policy helpers. For concepts and examples, read the [guide](../security.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/security`

### buildCsp

Default policy: nonce-based scripts (works with Nuxt SSR, the color-mode script and the
payload), inline styles allowed (Vue style bindings, Nuxt UI theme variables need them),
no plugins, no framing. Dev adds what Vite HMR and DevTools need.

```ts
function buildCsp(ctx: CspContext): string;
```

`import { buildCsp } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L198)

### checkCsrf

Origin-based CSRF protection (an Origin / Sec-Fetch-Site check, which replaces CSRF tokens):
- safe methods, paths outside `/api/` that are not a `defineEndpoint()` route, BetterAuth's
  `/api/auth/` (it has its own origin check) and exempt prefixes pass;
- requests without cookies carry no ambient credentials, so they pass;
- `Sec-Fetch-Site: same-origin | none` passes; `cross-site`/`same-site` must come from a trusted origin;
- without Fetch Metadata, an `Origin` header must match the request origin or a trusted origin;
- with neither header (curl, server-to-server) the request passes.

```ts
function checkCsrf(req: CsrfRequest, options: CsrfOptions): CsrfVerdict;
```

`import { checkCsrf } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L134)

### CspContext

What `buildCsp()` needs for one response.

```ts
interface CspContext {
    nonce: string;
    dev: boolean;
    https: boolean;
    frameOptions: string;
    extra: string;
}
```

`import { CspContext } from '@knit-framework/core/security'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `nonce` | `string` |  | This response's nonce (`generateNonce()`). |
| `dev` | `boolean` |  | Development mode: allows what Vite HMR and DevTools need. |
| `https` | `boolean` |  | The request came over HTTPS; adds `upgrade-insecure-requests` in production. |
| `frameOptions` | `string` |  | The `X-Frame-Options` setting; `DENY` maps to `frame-ancestors 'none'`, anything else to `'self'`. |
| `extra` | `string` |  | Extra directives merged into the defaults (`SecuritySettings.cspExtra`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L168)

### CsrfOptions

What `checkCsrf()` checks against.

```ts
interface CsrfOptions {
    trustedOrigins: readonly string[];
    exempt: readonly string[];
}
```

`import { CsrfOptions } from '@knit-framework/core/security'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `trustedOrigins` | `readonly string[]` |  | Origins besides the request's own that may send state-changing requests. |
| `exempt` | `readonly string[]` |  | Path prefixes that skip the check. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L115)

### CsrfRequest

The parts of a request `checkCsrf()` looks at.

```ts
interface CsrfRequest {
    method: string;
    path: string;
    header: (name: string) => string | undefined;
    requestOrigin: string;
    endpoint?: boolean;
}
```

`import { CsrfRequest } from '@knit-framework/core/security'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `method` | `string` |  | HTTP method. |
| `path` | `string` |  | Request path. |
| `header` | `(name: string) => string | undefined` |  | Lower-cased header lookup. |
| `requestOrigin` | `string` |  | Origin of the request as the server sees it, e.g. `http://localhost:3000`. |
| `endpoint?` | `boolean` |  | The request runs a `defineEndpoint()` handler: it is checked wherever the route is mounted (a file under `server/routes/` has no `/api/` prefix). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L98)

### CsrfVerdict

What `checkCsrf()` returns: allowed, or blocked with a reason for the log.

```ts
type CsrfVerdict = {
    ok: true;
} | {
    ok: false;
    reason: string;
};
```

`import { CsrfVerdict } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L123)

### effectiveFrameOptions

DENY in production; dev relaxes DENY to SAMEORIGIN so Nuxt DevTools can frame the app.

```ts
function effectiveFrameOptions(settings: SecuritySettings, dev: boolean): string;
```

`import { effectiveFrameOptions } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L259)

### generateNonce

128-bit random nonce, base64.

```ts
function generateNonce(): string;
```

`import { generateNonce } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L159)

### HeaderContext

What `securityHeaders()` needs for one response.

```ts
interface HeaderContext {
    dev: boolean;
    https: boolean;
}
```

`import { HeaderContext } from '@knit-framework/core/security'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `dev` | `boolean` |  | Development mode: no HSTS, and `DENY` framing relaxed to `SAMEORIGIN`. |
| `https` | `boolean` |  | The request came over HTTPS (HSTS is only sent then). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L234)

### injectNonce

Adds `nonce` to every `<script>`, `<style>` and script/style `<link>` tag in an HTML fragment.

```ts
function injectNonce(html: string, nonce: string): string;
```

`import { injectNonce } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L226)

### parseCspDirectives

Parses `name src src; name2 src` into an ordered map.

```ts
function parseCspDirectives(value: string): Map<string, string[]>;
```

`import { parseCspDirectives } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L182)

### parseList

Accepts a list or a comma/space separated string (env vars).

```ts
function parseList(value: string | readonly string[] | undefined | null): string[];
```

`import { parseList } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L68)

### securityHeaders

Static security headers for every response (CSP is added separately for HTML).

```ts
function securityHeaders(settings: SecuritySettings, ctx: HeaderContext): Record<string, string>;
```

`import { securityHeaders } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L242)

### SecuritySettings

Knit's security settings (`NUXT_KNIT_SECURITY_*`), as the middleware and `securityHeaders()` use them.

```ts
interface SecuritySettings {
    csrf: boolean;
    trustedOrigins: string[];
    csrfExempt: string[];
    csp: boolean;
    cspReportOnly: boolean;
    cspExtra: string;
    frameOptions: string;
    referrerPolicy: string;
    crossOriginOpenerPolicy: string;
    hstsSeconds: number;
    hstsIncludeSubdomains: boolean;
    hstsPreload: boolean;
    trustProxy: boolean;
}
```

`import { SecuritySettings } from '@knit-framework/core/security'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `csrf` | `boolean` | `true` | Reject cross-site, cookie-authenticated POST, PUT, PATCH and DELETE requests to `/api/**` and to every `defineEndpoint()` route, wherever it is mounted. |
| `trustedOrigins` | `string[]` |  | More origins allowed to send state-changing requests, e.g. `https://admin.example.com`. |
| `csrfExempt` | `string[]` |  | Path prefixes the CSRF check skips (webhooks), e.g. `/api/webhooks/`. |
| `csp` | `boolean` | `true` | Send a Content-Security-Policy with per-request nonces. |
| `cspReportOnly` | `boolean` | `false` | Send `Content-Security-Policy-Report-Only` instead of enforcing. |
| `cspExtra` | `string` |  | Extra CSP sources merged into the defaults, e.g. `img-src https://cdn.example.com`. |
| `frameOptions` | `string` | `'DENY'` | `X-Frame-Options`: `DENY`, `SAMEORIGIN` or empty (not sent). Development relaxes `DENY` to `SAMEORIGIN`. |
| `referrerPolicy` | `string` | `'same-origin'` | `Referrer-Policy`; empty: not sent. |
| `crossOriginOpenerPolicy` | `string` | `'same-origin'` | `Cross-Origin-Opener-Policy`; empty: not sent. |
| `hstsSeconds` | `number` | `31536000` | `Strict-Transport-Security` max-age for HTTPS responses in production; `0` turns it off. |
| `hstsIncludeSubdomains` | `boolean` | `true` | Add `includeSubDomains` to HSTS. |
| `hstsPreload` | `boolean` | `false` | Add `preload` to HSTS. |
| `trustProxy` | `boolean` | `false` | Trust `X-Forwarded-Proto` and `X-Forwarded-Host` from a reverse proxy. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L7)

### toBool

Env-style booleans: `false`, `0`, `off`, `no`, `never` are false.

```ts
function toBool(value: unknown, fallback: boolean): boolean;
```

`import { toBool } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L87)

### toOrigin

Normalises `https://Example.com/path` → `https://example.com`; invalid input → null.

```ts
function toOrigin(value: string | undefined | null): string | null;
```

`import { toOrigin } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L75)

### UNSAFE_METHODS

The HTTP methods the CSRF check applies to.

```ts
const UNSAFE_METHODS: ReadonlySet<string>
```

`import { UNSAFE_METHODS } from '@knit-framework/core/security'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/security/index.ts#L95)

## See also

- [API reference](index.md)
