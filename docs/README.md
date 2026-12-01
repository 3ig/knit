# Knit documentation

New to Knit? Read **[Getting started](getting-started.md)**. Coming from Django? **[Django → Knit](django.md)** maps every concept.

## Guides

| Guide | What's in it |
| --- | --- |
| [Development environment](development.md) | Native Node, or Docker Compose with Postgres and Mailpit |
| [Getting started](getting-started.md) | Install, project layout, your first app end to end |
| [Django → Knit](django.md) | Every Django feature and its Knit equivalent |
| [Models & data](models.md) | Tables, migrations, `useModel`, validators, `clean()`, signals, Postgres |
| [Resources & forms](resources.md) | `defineResource` REST APIs, permissions, scoping, OpenAPI, `useResource`, `<KnitModelForm>` |
| [Rendering modes](rendering.md) | SSR by default; SPA per route, per path or per layer; prerender and caching |
| [Admin](admin.md) | `registerAdminModel` options, filters, actions, inlines, history, user tools, REST API |
| [Auth & permissions](auth.md) | Users, staff, superusers, groups, permissions, `/accounts/*` pages |
| [Internationalization](i18n.md) | Translations, locales per layer, translating models, the language switcher |
| [Email](email.md) | `sendMail()`, mailers, templates, auth emails |
| [Background tasks](tasks.md) | `defineTask`, `enqueue`, the worker, cron schedules |
| [Realtime](realtime.md) | Channels over SSE and WebSocket, `publish`, `broadcastModel`, `useRealtime`, scaling with Postgres |
| [Files & uploads](files.md) | `fileColumn`, uploads, disk/S3 storage |
| [Cache, messages & humanize](utilities.md) | `cached()`, flash messages, formatting helpers |
| [Sitemaps & feeds](sitemaps-and-feeds.md) | `/sitemap.xml`, RSS and Atom |
| [Logging](logging.md) | LogLayer: pretty dev output, JSON in production, request logs, redaction |
| [Security](security.md) | CSRF, security headers, CSP |
| [Testing](testing.md) | Test databases, factories, the HTTP client, `pnpm test` |
| [`manage` CLI](cli.md) | Every command, seeds, custom commands |
| [Configuration](configuration.md) | Every environment variable and setting |
| [Deployment](deployment.md) | Production checklist, build and run |
| [Upgrading](upgrading.md) | `pnpm up "@knit-framework/*"`, migrating Knit's tables, moving a cloned project to the npm packages, removing the examples |
| [How Knit works](architecture.md) | Discovery, generated modules, request lifecycle |
| [Working with AI agents](ai-agents.md) | AGENTS.md, MCP servers, conventions |
| [Troubleshooting](troubleshooting.md) | Common errors and fixes |
