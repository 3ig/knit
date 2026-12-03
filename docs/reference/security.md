# Security

CSRF checks, security headers and Content-Security-Policy helpers. For concepts and examples, read the [guide](../security.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/security`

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

## See also

- [API reference](index.md)
