# Roadmap

Where Knit is going. The goal is simple to state: the best full-stack TypeScript framework for people **and** coding agents. That means a new project is productive in minutes, the framework explains itself, mistakes are caught early with a message that says what to do, and upgrades are boring.

Nothing here is a promise or a date. Sizes are rough: **S** is days, **M** is a week or two, **L** is more. If one of these matters to you, [open an issue](https://github.com/3ig/knit/issues) and say why.

## Learn it faster

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **A full tutorial.** Build the example blog step by step: models, admin, a public API, forms, permissions, a background task, live comments, tests, deployment. | The guides are reference material. A tutorial is how most people decide whether a framework fits them. | M |
| **API reference generated from the source.** Every exported function and option, from TSDoc, searchable on the site. | The guides explain concepts; the reference answers "what does this option do?" without reading source. Agents use it as ground truth. | M |
| **A playground in the browser.** Knit's default database (PGlite) runs in the browser, so the admin and an example app can run with no install. Plus a StackBlitz starter. | Trying a framework should not need a terminal. | L |
| **A cookbook.** Short, tested recipes: soft delete, slugs, image thumbnails, CSV import, webhooks, multi-step forms, a JSON API for a mobile app. | Recipes are the most searched-for kind of documentation, and the easiest for agents to apply. | M |

## Run it anywhere

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Deployment guides beyond Docker.** Fly, Railway, Render, a plain VPS with systemd, and what works (and what doesn't) on Vercel, Netlify and Cloudflare. | Today only the Docker path is documented. | M |
| **Production Postgres guide.** Managed providers, connection pooling, backups and restores, zero-downtime migrations. | The embedded database is for development and small sites; the path to production should be written down. | S |
| **OpenTelemetry.** Traces for requests, queries, tasks and realtime messages, with the request id that logs already carry. | You can't operate what you can't see. | M |
| **`knit doctor`.** One command that checks the machine and the project: Node and pnpm versions, ports, database reachability, mismatched package versions, stale generated files. | Most "it doesn't work" reports are environment problems. | S |

## Catch mistakes earlier

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Validated configuration.** One typed schema for every setting; a missing or wrong environment variable fails at startup with the variable's name, what it does and an example. | Misconfiguration is the most common production failure, and today some of it only shows up at the first request that needs it. | M |
| **Error codes with a page each.** Every Knit error carries a code (`KNIT_E1042`) and a link to a page that explains the cause and the fix. | A stable code can be searched, linked in an issue and looked up by an agent. | M |
| **`knit upgrade`.** Bumps the packages, runs codemods for breaking changes, generates the migration for Knit's own tables and prints what's left to do by hand. | Upgrades should be one command, especially before 1.0 while names still change. | M |
| **Lint rules for Knit conventions.** Writes that bypass `useModel`, a resource with no explicit `fields`, a channel without `authorize`, a missing translation key. | Conventions that are only written in a guide get broken; a lint rule teaches at the moment of the mistake. | M |

## Built for agents

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Agent evals in CI.** A fixed set of tasks ("add a model with an API and a test", "make this endpoint staff-only", "fix this failing migration") run by a coding agent against every release, with success rate and step count tracked over time. | "Good for agents" should be a number that can regress, not a claim. | L |
| **More in the MCP server.** Recent server errors with their hints, the mail outbox, task queue state, and a dry-run mode for every write tool. | An agent that can see what the running app is doing fixes problems in one pass instead of three. | M |
| **Skills for the common jobs.** Add a permission, add a translation, add a background task, write an e2e test, deploy. | Step-by-step recipes make agents faster and more consistent. | S |
| **Versioned `llms.txt` and docs.** The docs an agent reads match the installed version. | Agents (and people) following newer docs against an older install is a common source of wrong code. | S |

## More batteries

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Sign-in options.** OAuth providers, passkeys, two-factor authentication and organizations, through BetterAuth plugins, with admin screens. | Email and password is a starting point; most real projects need at least one of these. | M |
| **Row-level permissions.** "Editors can change their own posts" as a declared rule that the admin, resources and channels all respect. | Today row-level rules exist for resources and channels but not in the admin. | M |
| **Admin extension points.** Custom pages, dashboard cards, field widgets, list columns and theming, without overriding whole components. | Every admin eventually needs one screen the generator can't produce. | L |
| **Data features.** Soft delete, change history for any model, Postgres full-text search, and a typed client SDK generated from the OpenAPI document. | Common needs that are easy to get subtly wrong. | M each |
| **A Nuxt DevTools tab.** Models, routes, tasks, the mail outbox and realtime channels, live. | The information `describe` prints, where developers are already looking. | M |
| **Multi-tenancy.** One deployment, many isolated customers, by row or by schema. | Common for SaaS; hard to retrofit. | L |

## Ecosystem and stability

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Publishable apps.** Document and test the path for sharing an app (a layer) on npm, with a small directory of community apps. | A framework's value compounds when apps can be reused across projects. | M |
| **Stability policy and 1.0.** What counts as public API, how deprecations work, how long versions are supported. | Teams adopt frameworks they can plan around. | S |
| **Benchmarks.** Cold start, requests per second for a resource endpoint, admin list time at 1M rows, build time, published and tracked per release. | Performance claims should be measured, and regressions noticed. | M |

## See also

- [Changelog](../CHANGELOG.md)
- [Working with AI agents](ai-agents.md)
