# Security

CSRF checks, security headers, Content-Security-Policy helpers and rate limiting. For concepts and examples, read the [guide](../security.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/security`

### CsrfOptions

What `checkCsrf()` checks against.

```ts
interface CsrfOptions {
    trustedOrigins: readonly string[];
    exempt: readonly string[];
    apiTokens?: boolean;
}
```

`import { CsrfOptions } from '@knit-framework/core/security'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `trustedOrigins` | `readonly string[]` |  | Origins besides the request's own that may send state-changing requests. |
| `exempt` | `readonly string[]` |  | Path prefixes that skip the check. |
| `apiTokens?` | `boolean` |  | API tokens are on (`knit.auth.apiTokens.enabled`): a request carrying one skips the check. |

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

## `@knit-framework/core/rate-limit`

### checkRateLimit

> **Experimental.** May change in a minor release; the changelog says when it does.

Counts one request against `key` and says whether it is within `rule`. When the store fails
(the database is down, the table is missing) the request is allowed and the error is logged:
a broken limiter must not take the site down.

```ts
async function checkRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitResult>;
```

`import { checkRateLimit } from '@knit-framework/core/rate-limit'`

**Example**

```ts
const result = await checkRateLimit(`export:${user.id}`, { max: 5, window: 3600 })
if (!result.allowed) throw createError({ statusCode: 429, statusMessage: 'Too many exports' })
```

**Example**

```ts
const result = await checkRateLimit(`export:${user.id}`, { max: 5, window: 3600 })
if (!result.allowed) throw createError({ statusCode: 429, statusMessage: 'Too many exports' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/rate-limit/index.ts#L165)

### RateLimitError

> **Experimental.** May change in a minor release; the changelog says when it does.

Thrown when a caller is over a limit: a 429 with `data.retryAfter` (seconds). h3 recognises it
by the static flag, as it does the model errors.

```ts
class RateLimitError extends Error {
    static readonly __h3_error__;
    readonly statusCode;
    readonly statusMessage;
    readonly fatal;
    readonly unhandled;
    readonly data: {
        retryAfter: number;
    };
    constructor(readonly result: RateLimitResult);
    toJSON(): {
        message: string;
        statusCode: number;
        statusMessage: string;
        data: {
            retryAfter: number;
        };
    };
}
```

`import { RateLimitError } from '@knit-framework/core/rate-limit'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/rate-limit/index.ts#L186)

### RateLimitOption

> **Experimental.** May change in a minor release; the changelog says when it does.

What a limited route may set: a rule, or `false` for no limit.

```ts
type RateLimitOption = RateLimitRule | false;
```

`import { RateLimitOption } from '@knit-framework/core/rate-limit'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/rate-limit/index.ts#L31)

### RateLimitResult

> **Experimental.** May change in a minor release; the changelog says when it does.

The outcome of one `checkRateLimit()` call.

```ts
interface RateLimitResult {
    allowed: boolean;
    limit: number;
    remaining: number;
    resetAt: Date;
}
```

`import { RateLimitResult } from '@knit-framework/core/rate-limit'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `allowed` | `boolean` |  | Whether the request is within the limit. |
| `limit` | `number` |  | The rule's `max`. |
| `remaining` | `number` |  | Requests left in this window. |
| `resetAt` | `Date` |  | When the window ends and the count starts over. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/rate-limit/index.ts#L37)

### RateLimitRule

> **Experimental.** May change in a minor release; the changelog says when it does.

A limit: at most `max` requests per `window` seconds for one caller.

```ts
interface RateLimitRule {
    max: number;
    window?: number;
}
```

`import { RateLimitRule } from '@knit-framework/core/rate-limit'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `max` | `number` |  | Requests allowed in one window. |
| `window?` | `number` | `60` | Window length in seconds. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/rate-limit/index.ts#L17)

## See also

- [API reference](index.md)
