# Knit documentation

New to Knit? Start with **[Getting started](getting-started.md)**: it installs Knit and walks you through your first app. The other guides each cover one feature and can be read in any order.

## Guides

| Guide | What's in it |
| --- | --- |
| [Development environment](development.md) | Native Node, or Docker Compose with Postgres and Mailpit |
| [Getting started](getting-started.md) | Install, project layout, your first app end to end |
| [Models & data](models.md) | Tables, migrations, `useModel`, validators, `clean()`, signals, Postgres |
| [Resources & forms](resources.md) | `defineResource` REST APIs, permissions, scoping, OpenAPI, `useResource`, `<KnitModelForm>` |
| [Custom endpoints](endpoints.md) | `defineEndpoint` routes with a permission, validated input and an entry in the OpenAPI document |
| [Rendering modes](rendering.md) | SSR by default; SPA per route, per path or per layer; prerender and caching |
| [Admin](admin.md) | `registerAdminModel` options, filters, actions, inlines, history, user tools, REST API |
| [Auth & permissions](auth.md) | Users, staff, superusers, groups, permissions, `/accounts/*` pages |
| [Row-level permissions](permissions.md) | Policies on a model ("editors change their own posts") that the admin, resources and realtime respect |
| [API tokens](api-tokens.md) | Bearer tokens for scripts, apps and other servers: turning them on, narrowing permissions, revoking, testing |
| [Organizations](organizations.md) | Users create organizations, invite members by email and switch the active one; policies scope rows to it |
| [Internationalization](i18n.md) | Translations, locales per layer, translating models, the language switcher |
| [Email](email.md) | `sendMail()`, `queueMail()`, mailers, templates, auth emails |
| [Background tasks](tasks.md) | `defineTask`, `enqueue`, the worker, cron schedules |
| [Realtime](realtime.md) | Channels over SSE and WebSocket, `publish`, `broadcastModel`, `useRealtime`, scaling with Postgres |
| [Files & uploads](files.md) | `fileColumn`, uploads, disk/S3 storage |
| [Cache, messages & humanize](utilities.md) | `cached()`, flash messages, formatting helpers |
| [Sitemaps & feeds](sitemaps-and-feeds.md) | `/sitemap.xml`, RSS and Atom |
| [Observability](observability.md) | OpenTelemetry traces for requests, queries, tasks, realtime, mail and cache |
| [Logging](logging.md) | LogLayer: pretty dev output, JSON in production, request logs, redaction |
| [Security](security.md) | CSRF, security headers, CSP, rate limiting |
| [Testing](testing.md) | Test databases, factories, the HTTP client, `pnpm test` |
| [Knit in Nuxt DevTools](devtools.md) | The dev-only Knit tab: models, routes, tasks, mail, realtime, errors, migrations |
| [`manage` CLI](cli.md) | Every command, seeds, custom commands |
| [Configuration](configuration.md) | Every environment variable and setting |
| [Deployment](deployment/index.md) | Production checklist, what Knit needs from a host, one page per host: Docker, VPS, Fly.io, Railway, Render, Vercel, Netlify, Cloudflare |
| [Postgres in production](postgres.md) | Moving off the embedded database, pooling, zero-downtime migrations, backups, several instances |
| [Upgrading](upgrading.md) | `pnpm up "@knit-framework/*"`, migrating Knit's tables, removing the examples |
| [How Knit works](architecture.md) | Discovery, generated modules, request lifecycle |
| [Working with AI agents](ai-agents.md) | AGENTS.md, MCP servers, conventions |
| [Coming from Django](coming-from-django.md) | Every Django concept and where it lives in Knit |
| [Troubleshooting](troubleshooting.md) | Common errors and fixes |
| [API reference](reference/index.md) | Every public function, type, component, setting and command, generated from the source |
| [Error codes](errors/index.md) | Every `KNIT_E…` code: what it means and how to fix it |
| [Roadmap](roadmap.md) | What's proposed next, and why |
