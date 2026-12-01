# Roadmap

Where Knit is going. The goal is simple to state: the best full-stack TypeScript framework for people **and** coding agents. That means a new project is productive in minutes, the framework explains itself, mistakes are caught early with a message that says what to do, and upgrades are boring.

Nothing here is a promise or a date. Sizes are rough: **S** is days, **M** is a week or two, **L** is more. If one of these matters to you, [open an issue](https://github.com/3ig/knit/issues) and say why.

## Learn it faster

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **A full tutorial.** Build the example blog step by step: models, admin, a public API, forms, permissions, a background task, live comments, tests, deployment. | The guides are reference material. A tutorial is how most people decide whether a framework fits them. | M |
| **A cookbook.** Short, tested recipes: soft delete, slugs, image thumbnails, CSV import, webhooks, multi-step forms, a JSON API for a mobile app. | Recipes are the most searched-for kind of documentation, and the easiest for agents to apply. | M |

## Catch mistakes earlier

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Lint rules for Knit conventions.** Writes that bypass `useModel`, a resource with no explicit `fields`, a channel without `authorize`, a missing translation key. | Conventions that are only written in a guide get broken; a lint rule teaches at the moment of the mistake. | M |

## Built for agents

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Agent evals in CI.** A fixed set of tasks ("add a model with an API and a test", "make this endpoint staff-only", "fix this failing migration") run by a coding agent against every release, with success rate and step count tracked over time. | "Good for agents" should be a number that can regress, not a claim. | L |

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
