# API reference

Every public function, type, component, setting and command in Knit, generated from the source. The guides explain how the pieces fit together; this reference answers "what exactly does this take and return".

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

| Page | What's on it |
| --- | --- |
| [Models](models.md) | The model service (`useModel`), model metadata, validation errors and signals. |
| [Database and migrations](database.md) | Opening a database, applying migrations, and Knit's own tables. |
| [Admin](admin.md) | Registering models in the admin, actions, inlines and the admin's data types. |
| [Resources](resources.md) | REST APIs from models: `defineResource`, permission rules and the client types. |
| [Endpoints](endpoints.md) | Custom API routes with a permission, validated input and an OpenAPI entry: `defineEndpoint`, `runEndpoint`. |
| [Auth and permissions](auth.md) | The BetterAuth instance, sessions, access checks, permission management and API tokens. |
| [Tasks](tasks.md) | Background tasks: `defineTask`, `enqueue`, the queue and the worker. |
| [Realtime](realtime.md) | Channels, publishing, model broadcasts and the broker. |
| [Email](mail.md) | Sending mail, mailers, templates and the test outbox. |
| [Files and storage](files.md) | File columns, uploads and storage drivers. |
| [Cache](cache.md) | The cache behind `cached()` and `useCache()`. |
| [Sitemaps and feeds](sitemaps-and-feeds.md) | Sitemap sources and RSS/Atom feeds. |
| [Logging and telemetry](logging.md) | Knit's logger, and OpenTelemetry tracing (`withSpan`). |
| [Security](security.md) | CSRF checks, security headers, Content-Security-Policy helpers and rate limiting. |
| [Commands and seeds](commands.md) | Custom `pnpm manage` commands and seed files. |
| [Testing](testing.md) | Test databases, factories and the HTTP test client. |
| [Errors and settings](errors.md) | Coded errors (`KnitError`) and the settings schema. |
| [Server utilities](server-utilities.md) | Auto-imported server functions: `useDB`, auth checks, permissions, cache, storage, realtime |
| [Composables](composables.md) | Auto-imported Vue composables: `useAuth`, `useResource`, `useRealtime`, … |
| [Components](components.md) | `<KnitModelForm>`, `<KnitFieldInput>`, `<KnitFileInput>`, `<KnitLocaleSelect>` |
| [Project types](types.md) | `Knit.Permission`, `Knit.Tasks`, `Knit.Channels`, `Knit.Resources` |
| [Configuration](configuration.md) | Every setting and its environment variable |
| [Command line](cli.md) | Every `pnpm manage` command and its options |

## How stable is it

571 public names (functions, classes, types and constants; 47 of them experimental), 4 components and 29 commands. This page is the whole public API:

- **Listed here** is public. It changes only with a changelog entry, and `pnpm manage upgrade` says what to do.
- **Marked Experimental** is public but young (added in the last releases): it may change in a minor release.
- **Not listed** is internal, even when it can be imported: exports tagged `@internal` and the `kernel` import paths are Knit's own plumbing and change without notice.

Agents: the `knit` MCP server answers from the same data with `knit_reference` (`{ "symbol": "defineResource" }`).
