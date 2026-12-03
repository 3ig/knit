# Errors and settings

Coded errors (`KnitError`) and the settings schema. Every setting is listed on the [Configuration](configuration.md) page. For concepts and examples, read the [guide](configuration.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/errors`

### ERROR_CODES

Every Knit error code with its area and title (the heading of its docs page).

```ts
const ERROR_CODES: Record<KnitErrorCode, ErrorCodeInfo>
```

`import { ERROR_CODES } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/error-codes.ts#L54)

### ERROR_DOCS_BASE

Where the error pages live on the documentation site.

```ts
const ERROR_DOCS_BASE: "https://3ig.github.io/knit/docs/errors"
```

`import { ERROR_DOCS_BASE } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/error-codes.ts#L170)

### errorDocsUrl

The page that explains `code`.

```ts
function errorDocsUrl(code: KnitErrorCode): string;
```

`import { errorDocsUrl } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/error-codes.ts#L173)

### errorReference

`KNIT_E1203 · https://…/KNIT_E1203`, for printing under an error message.

```ts
function errorReference(code: KnitErrorCode): string;
```

`import { errorReference } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/errors.ts#L84)

### getErrorCode

The Knit error code of `error` or of an error in its `cause` chain (Drizzle and h3 wrap errors),
or `undefined`.

```ts
function getErrorCode(error: unknown): KnitErrorCode | undefined;
```

`import { getErrorCode } from '@knit-framework/core/errors'`

**Example**

```ts
import { getErrorCode } from '@knit-framework/core/errors'

try { await applyMigrations(db, dir) }
catch (error) {
  if (getErrorCode(error) === 'KNIT_E1203') console.warn('Unknown migration; check the folder.')
  else throw error
}
```

**Example**

```ts
import { getErrorCode } from '@knit-framework/core/errors'

try { await applyMigrations(db, dir) }
catch (error) {
  if (getErrorCode(error) === 'KNIT_E1203') console.warn('Unknown migration; check the folder.')
  else throw error
}
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/errors.ts#L71)

### isKnitErrorCode

True if `value` is a known Knit error code.

```ts
function isKnitErrorCode(value: unknown): value is KnitErrorCode;
```

`import { isKnitErrorCode } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/error-codes.ts#L178)

### knitError

Creates a `KnitError`: `throw knitError('KNIT_E1203', 'Unknown migration "0009".')`.

```ts
function knitError(code: KnitErrorCode, message: string, options?: KnitErrorOptions): KnitError;
```

`import { knitError } from '@knit-framework/core/errors'`

| Parameter | Type | Description |
| --- | --- | --- |
| `code` | `"KNIT_E1001" | "KNIT_E1002" | "KNIT_E1003" | "KNIT_E1004" | "KNIT_E1005" | "KNIT_E1101" | "KNIT_E1102" | "KNIT_E1103" | "KNIT_E1104" | "KNIT_E1105" | "KNIT_E1106" | "KNIT_E1107" | "KNIT_E1108" | "KNIT_E1109" | "KNIT_E1110" | "KNIT_E1111" | "KNIT_E1112" | "KNIT_E1201" | "KNIT_E1202" | "KNIT_E1203" | "KNIT_E1204" | "KNIT_E1205" | "KNIT_E1206" | "KNIT_E1207" | "KNIT_E1208" | "KNIT_E1209" | "KNIT_E1210" | "KNIT_E1211" | "KNIT_E1212" | "KNIT_E1213" | "KNIT_E1301" | "KNIT_E1302" | "KNIT_E1303" | "KNIT_E1304" | "KNIT_E1305" | "KNIT_E1306" | "KNIT_E1307" | "KNIT_E1401" | "KNIT_E1402" | "KNIT_E1403" | "KNIT_E1404" | "KNIT_E1405" | "KNIT_E1406" | "KNIT_E1501" | "KNIT_E1502" | "KNIT_E1503" | "KNIT_E1504" | "KNIT_E1505" | "KNIT_E1506" | "KNIT_E1601" | "KNIT_E1602" | "KNIT_E1603" | "KNIT_E1604" | "KNIT_E1701" | "KNIT_E1702" | "KNIT_E1703" | "KNIT_E1704" | "KNIT_E1801" | "KNIT_E1802" | "KNIT_E1901" | "KNIT_E1902" | "KNIT_E1903" | "KNIT_E1904" | "KNIT_E1905" | "KNIT_E1906" | "KNIT_E1907" | "KNIT_E1908" | "KNIT_E1909" | "KNIT_E1910" | "KNIT_E2001" | "KNIT_E2002" | "KNIT_E2003" | "KNIT_E2004" | "KNIT_E2005" | "KNIT_E2006" | "KNIT_E2007" | "KNIT_E2008" | "KNIT_E2009" | "KNIT_E2010" | "KNIT_E2011" | "KNIT_E2012" | "KNIT_E2013" | "KNIT_E2014" | "KNIT_E2101" | "KNIT_E2102" | "KNIT_E2103"` | A code from `ERROR_CODES`. |
| `message` | `string` | What went wrong, specifically. |
| `options` | `KnitErrorOptions | undefined` | `cause`: the underlying error. |

**Example**

```ts
import { knitError } from '@knit-framework/core/errors'

if (!migration) throw knitError('KNIT_E1203', `Unknown migration "${name}".`)
```

**Example**

```ts
import { knitError } from '@knit-framework/core/errors'

if (!migration) throw knitError('KNIT_E1203', `Unknown migration "${name}".`)
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/errors.ts#L53)

### KnitError

An error with a stable code and a docs page explaining it. Create one with `knitError()`.
Throw it for mistakes a developer can fix (a wrong setting, an API called the wrong way), not
for HTTP answers such as 401, 403, 404 or 422.

```ts
class KnitError extends Error {
    readonly code: KnitErrorCode;
    readonly docsUrl: string;
    constructor(code: KnitErrorCode, message: string, options: KnitErrorOptions = {});
}
```

`import { KnitError } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/errors.ts#L27)

### KnitErrorCode

A Knit error code such as `KNIT_E1203`.

```ts
type KnitErrorCode = keyof typeof ERROR_CODES;
```

`import { KnitErrorCode } from '@knit-framework/core/errors'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/error-codes.ts#L167)

### KnitErrorOptions

Options for `KnitError` and `knitError()`.

```ts
interface KnitErrorOptions {
    cause?: unknown;
}
```

`import { KnitErrorOptions } from '@knit-framework/core/errors'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `cause?` | `unknown` |  | The underlying error, kept as the error's `cause`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/errors.ts#L17)

## `@knit-framework/core/config`

### closestSetting

The known variable closest to `name`, when it is close enough to be a typo.

```ts
function closestSetting(name: string): SettingSpec | undefined;
```

`import { closestSetting } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L646)

### ConfigProblem

One thing wrong with the configuration.

```ts
interface ConfigProblem {
    code: 'KNIT_E1001' | 'KNIT_E1002' | 'KNIT_E1003' | 'KNIT_E1004';
    env: string;
    path: string;
    message: string;
    level: 'error' | 'warning';
}
```

`import { ConfigProblem } from '@knit-framework/core/config'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `code` | `'KNIT_E1001' | 'KNIT_E1002' | 'KNIT_E1003' | 'KNIT_E1004'` |  | The error code; its page explains the fix (docs/errors/<code>.md). |
| `env` | `string` |  | The environment variable to change. |
| `path` | `string` |  | The `runtimeConfig` path, or `env:NAME`. |
| `message` | `string` |  | One line: what is wrong, what the setting does, and an example. |
| `level` | `'error' | 'warning'` |  | `error` stops startup; `warning` is reported only. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L399)

### enabledSignInMethods

The sign-in methods the settings turn on, e.g. `['password', 'github', 'oidc', 'two-factor (staff)', 'passkeys']`.
Used by `manage describe`.

```ts
function enabledSignInMethods(config: KnitConfig): string[];
```

`import { enabledSignInMethods } from '@knit-framework/core/config'`

| Parameter | Type | Description |
| --- | --- | --- |
| `config` | `KnitConfig` | Validated settings from `parseKnitConfig()` (or `useKnitConfig()`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L619)

### ENV_PREFIXES

The prefixes whose unknown variables are reported (Nuxt drops them without a word).

```ts
const ENV_PREFIXES: readonly ["NUXT_KNIT_", "NUXT_BETTER_AUTH_", "NUXT_MAIL_"]
```

`import { ENV_PREFIXES } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L197)

### envName

`knit.tasks.backend` → `NUXT_KNIT_TASKS_BACKEND` (Nuxt's own mapping).

```ts
function envName(path: string): string;
```

`import { envName } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L67)

### formatConfigProblems

All problems as one message, for an error thrown at startup; each line ends with its code and page.

```ts
function formatConfigProblems(problems: readonly ConfigProblem[]): string;
```

`import { formatConfigProblems } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L674)

### KnitConfig

Every setting, checked and normalised: booleans are booleans, lists are arrays, enums are their choice.

```ts
interface KnitConfig {
    databaseUrl: string;
    databaseDirectUrl: string;
    knit: {
        database: {
            poolMax: number;
            idleTimeout: number;
            statementTimeout: number;
            ssl: '' | 'require' | 'no-verify';
        };
        dataDir: string;
        rootDir: string;
        devToken: string;
        devToolsToken: string;
        dev: {
            allowedHosts: string[];
        };
        migrationsDir: string;
        autoMigrate: Toggle;
        allowSetup: Toggle;
        history: {
            keepDays: number;
        };
        log: {
            level: '' | 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';
            format: '' | 'pretty' | 'json';
            requests: boolean;
            redact: string[];
        };
        siteUrl: string;
        auth: {
            providers: Record<SocialProviderId, {
                clientId: string;
                clientSecret: string;
            }>;
            oidc: {
                discoveryUrl: string;
                clientId: string;
                clientSecret: string;
                label: string;
            };
            twoFactor: TwoFactorMode;
            passkeys: boolean;
            organizations: {
                enabled: boolean;
                allowUserToCreate: boolean;
                creatorRole: 'owner';
                invitationExpiresIn: number;
                membershipLimit: number;
            };
        };
        telemetry: {
            enabled: boolean;
            serviceName: string;
        };
        security: {
            csrf: boolean;
            trustedOrigins: string[];
            csrfExempt: string[];
            csp: boolean;
            cspReportOnly: boolean;
            cspExtra: string;
            frameOptions: '' | 'DENY' | 'SAMEORIGIN';
            referrerPolicy: string;
            crossOriginOpenerPolicy: string;
            hstsSeconds: number;
            hstsIncludeSubdomains: boolean;
            hstsPreload: boolean;
            trustProxy: boolean;
            maxBodySize: number;
            maxBodySizeExempt: string[];
        };
        tasks: {
            backend: 'immediate' | 'database';
            serverWorker: Toggle;
            pollInterval: number;
            maxAttempts: number;
            retryDelay: number;
            staleAfter: number;
        };
        cache: {
            driver: 'memory' | 'fs' | 'redis';
            base: string;
            url: string;
            ttl: number;
            maxEntries: number;
        };
        realtime: {
            backend: 'memory' | 'postgres';
            heartbeat: number;
            history: number;
            maxPayload: number;
            maxChannels: number;
        };
        storage: {
            driver: 'fs' | 's3';
            dir: string;
            maxSize: number;
            allowedTypes: string[];
            s3: {
                endpoint: string;
                region: string;
                bucket: string;
                accessKeyId: string;
                secretAccessKey: string;
            };
        };
    };
    betterAuth: {
        secret: string;
        url: string;
        appName: string;
        requireEmailVerification: boolean;
        rateLimit: boolean;
        trustProxy: boolean;
    };
    mail: {
        mailer: '' | 'console' | 'smtp' | 'memory';
        url: string;
        from: string;
    };
}
```

`import { KnitConfig } from '@knit-framework/core/config'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `databaseUrl` | `string` |  | `DATABASE_URL`: the Postgres connection URL; empty means PGlite. |
| `databaseDirectUrl` | `string` |  | `DATABASE_DIRECT_URL`: a direct (not pooled) connection for migrations and the realtime listener; empty means `databaseUrl`. |
| `knit` | `{ database: { poolMax: number, idleTimeout: number, statementTimeout: number, ssl: '' | 'require' | 'no-verify' } dataDir: string rootDir: string devToken: string /** The token in the Knit DevTools page's cookie (dev only). */ devToolsToken: string /** Development server settings ('knit.dev.*'). */ dev: { allowedHosts: string[] } migrationsDir: string autoMigrate: Toggle allowSetup: Toggle /** Model change history. */ history: { keepDays: number } log: { level: '' | 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal', format: '' | 'pretty' | 'json', requests: boolean, redact: string[] } siteUrl: string /** Sign-in options: social providers, the generic OpenID Connect provider, two-factor, passkeys and organizations. */ auth: { providers: Record<SocialProviderId, { clientId: string, clientSecret: string }> oidc: { discoveryUrl: string, clientId: string, clientSecret: string, label: string } twoFactor: TwoFactorMode passkeys: boolean /** Organizations ('knit.auth.organizations.*'). */ organizations: { enabled: boolean, allowUserToCreate: boolean, creatorRole: 'owner', invitationExpiresIn: number, membershipLimit: number } } telemetry: { enabled: boolean, serviceName: string } security: { csrf: boolean trustedOrigins: string[] csrfExempt: string[] csp: boolean cspReportOnly: boolean cspExtra: string frameOptions: '' | 'DENY' | 'SAMEORIGIN' referrerPolicy: string crossOriginOpenerPolicy: string hstsSeconds: number hstsIncludeSubdomains: boolean hstsPreload: boolean trustProxy: boolean maxBodySize: number maxBodySizeExempt: string[] } tasks: { backend: 'immediate' | 'database', serverWorker: Toggle, pollInterval: number, maxAttempts: number, retryDelay: number, staleAfter: number } cache: { driver: 'memory' | 'fs' | 'redis', base: string, url: string, ttl: number, maxEntries: number } realtime: { backend: 'memory' | 'postgres', heartbeat: number, history: number, maxPayload: number, maxChannels: number } storage: { driver: 'fs' | 's3' dir: string maxSize: number allowedTypes: string[] s3: { endpoint: string, region: string, bucket: string, accessKeyId: string, secretAccessKey: string } } }` |  | Knit's own settings (`NUXT_KNIT_*`): database, logging, security, tasks, cache, realtime, storage. |
| `betterAuth` | `{ secret: string, url: string, appName: string, requireEmailVerification: boolean, rateLimit: boolean, trustProxy: boolean }` |  | Auth settings (`NUXT_BETTER_AUTH_*`). |
| `mail` | `{ mailer: '' | 'console' | 'smtp' | 'memory', url: string, from: string }` |  | Email settings (`NUXT_MAIL_*`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L332)

### ParseConfigOptions

Options for `parseKnitConfig()`.

```ts
interface ParseConfigOptions {
    production: boolean;
    env?: Readonly<Record<string, string | undefined>>;
}
```

`import { ParseConfigOptions } from '@knit-framework/core/config'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `production` | `boolean` |  | Production rules apply (the auth secret is required). |
| `env?` | `Readonly<Record<string, string | undefined>>` |  | The environment, for `DATABASE_URL` and unknown-variable warnings. Default: none. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L413)

### ParsedConfig

What `parseKnitConfig()` returns.

```ts
interface ParsedConfig {
    config: KnitConfig;
    problems: ConfigProblem[];
}
```

`import { ParsedConfig } from '@knit-framework/core/config'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `config` | `KnitConfig` |  | The checked, normalised settings (defaults in place of invalid values). |
| `problems` | `ConfigProblem[]` |  | Everything wrong with the input; empty when the configuration is valid. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L421)

### parseKnitConfig

Checks and normalises Knit's settings. `source` is `useRuntimeConfig()` on the server (values
already coerced by Nuxt) or the CLI's view of it (raw strings from the environment): both work.
Invalid values fall back to their defaults in `config` and are listed in `problems`.

```ts
function parseKnitConfig(source: unknown, options: ParseConfigOptions): ParsedConfig;
```

`import { parseKnitConfig } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L563)

### runtimeConfigDefaults

The `runtimeConfig` Knit declares, filled with defaults. Each key maps to its `NUXT_*` variable.

```ts
function runtimeConfigDefaults();
```

`import { runtimeConfigDefaults } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L204)

### SETTING_GROUPS

The setting groups, in the order docs/configuration.md lists them.

```ts
const SETTING_GROUPS: readonly SettingGroup[]
```

`import { SETTING_GROUPS } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L60)

### SettingGroup

The docs section a setting is listed under.

```ts
type SettingGroup = 'Database' | 'Site' | 'Logging' | 'Telemetry' | 'Security' | 'Auth' | 'Sign-in' | 'Email' | 'Tasks' | 'Cache' | 'Realtime' | 'Storage';
```

`import { SettingGroup } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L57)

### SettingKind

How a value is read and checked.

```ts
type SettingKind = {
    type: 'string';
} | {
    type: 'boolean';
} | {
    type: 'integer';
    min?: number;
    max?: number;
} | {
    type: 'enum';
    choices: readonly string[];
    aliases?: Readonly<Record<string, string>>;
    caseSensitive?: boolean;
    refused?: Readonly<Record<string, string>>;
} | {
    type: 'toggle';
} | {
    type: 'url';
    protocols: readonly string[];
} | {
    type: 'list';
    item?: 'origin' | 'path' | 'mime' | 'host';
};
```

`import { SettingKind } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L18)

### SETTINGS

Every setting, in documentation order within each group.

```ts
const SETTINGS: readonly SettingSpec[]
```

`import { SETTINGS } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L84)

### SETTINGS_BY_PATH

The settings, by `path`.

```ts
const SETTINGS_BY_PATH: ReadonlyMap<string, SettingSpec>
```

`import { SETTINGS_BY_PATH } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L194)

### settingsMarkdown

The settings tables for docs/configuration.md, one per group (between the
`<!-- settings:start -->` and `<!-- settings:end -->` markers). Kept in step by a unit test;
regenerate with `pnpm docs:config`.

```ts
function settingsMarkdown(): string;
```

`import { settingsMarkdown } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L699)

### SettingSpec

One setting: where it lives, its environment variable, how it is checked, its default and docs.

```ts
interface SettingSpec {
    path: string;
    env: string;
    kind: SettingKind;
    default: string | number | boolean;
    description: string;
    example?: string;
    group: SettingGroup;
    secret?: boolean;
    internal?: boolean;
}
```

`import { SettingSpec } from '@knit-framework/core/config'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Where it lives: a `runtimeConfig` path (`knit.tasks.backend`), or `env:NAME` for a plain environment variable. |
| `env` | `string` |  | The environment variable that sets it. |
| `kind` | `SettingKind` |  | How the value is read and checked. |
| `default` | `string | number | boolean` |  | The default; for `''` the description says what an empty value means. |
| `description` | `string` |  | What it does, one or two sentences. |
| `example?` | `string` |  | A realistic value, shown in error messages and the docs. |
| `group` | `SettingGroup` |  | Docs section. |
| `secret?` | `boolean` |  | Never printed (passwords, keys). |
| `internal?` | `boolean` |  | Set by Knit itself; not documented or validated. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L35)

### unknownEnvProblems

`NUXT_KNIT_*`, `NUXT_BETTER_AUTH_*` and `NUXT_MAIL_*` variables that set nothing.

```ts
function unknownEnvProblems(env: Readonly<Record<string, string | undefined>>): ConfigProblem[];
```

`import { unknownEnvProblems } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L656)

### withSettingsTables

`markdown` with the generated settings tables put between the markers.

```ts
function withSettingsTables(markdown: string): string;
```

`import { withSettingsTables } from '@knit-framework/core/config'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/config-schema.ts#L716)

## See also

- [API reference](index.md)
