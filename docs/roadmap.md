# Roadmap

Where Knit is going. The goal is simple to state: the best full-stack TypeScript framework for people **and** coding agents. That means a new project is productive in minutes, the framework explains itself, mistakes are caught early with a message that says what to do, and upgrades are boring.

Nothing here is a promise or a date. Sizes are rough: **S** is days, **M** is a week or two, **L** is more. If one of these matters to you, [open an issue](https://github.com/3ig/knit/issues) and say why.

## Learn it faster

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **A full tutorial.** Build the example blog step by step: models, admin, a public API, forms, permissions, a background task, live comments, tests, deployment. | The guides are reference material. A tutorial is how most people decide whether a framework fits them. | M |
| **A cookbook.** Short, tested recipes: slugs, image thumbnails, CSV import, webhooks, multi-step forms, a JSON API for a mobile app. | Recipes are the most searched-for kind of documentation, and the easiest for agents to apply. | M |

## Catch mistakes earlier

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Lint rules for Knit conventions.** Writes that bypass `useModel`, a custom API route that reads its input without `defineEndpoint`, a channel without `authorize`, a missing translation key. | Conventions that are only written in a guide get broken; a lint rule teaches at the moment of the mistake. | M |

## Built for agents

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Agent evals in CI.** A fixed set of tasks ("add a model with an API and a test", "make this endpoint staff-only", "fix this failing migration") run by a coding agent against every release, with success rate and step count tracked over time. | "Good for agents" should be a number that can regress, not a claim. | L |

## More batteries

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **API tokens.** Keys for scripts, mobile apps and other servers to call resources and endpoints, with their own permissions and an admin screen to revoke them. | Today the APIs only accept a browser session. | M |
| **Rate limiting for APIs.** Limits for resources, endpoints and uploads, with a store shared between instances. | Only sign-in is limited today, and only per process. | M |
| **Account deletion and data export.** A user can delete their account or download their data; history and logs are anonymised. | Privacy laws require it, and it touches every table that points at a user. | M |
| **Queued email.** Emails sent from a background task, with retries. | An SMTP hiccup shouldn't fail the request that triggered the email. | S |
| **Cursor pagination.** Lists that don't count every row, for large tables and infinite scroll. | `count(*)` on every list request gets slow at millions of rows. | M |
| **Multi-tenancy.** One deployment, many isolated customers, by schema or by database, beyond what organizations and row-level policies give today. | Common for SaaS; hard to retrofit. | L |

## Ecosystem and stability

| Proposal | Why it matters | Size |
| --- | --- | --- |
| **Migrations owned by their layer.** Knit ships the migrations for its own tables, data migrations included, and a layer can ship its own. | Today every project generates the SQL for Knit's tables itself, and a published app can't bring its tables along. | L |
| **Publishable apps.** Document and test the path for sharing an app (a layer) on npm, with a small directory of community apps. Needs layer-owned migrations first. | A framework's value compounds when apps can be reused across projects. | M |
| **Ready for Nuxt 5 and Drizzle 1.0.** Stop relying on internals of Nuxt, h3 and drizzle-kit that the next major versions remove. | Upgrading Knit should not have to wait for Knit to catch up. | L |
| **Stability policy and 1.0.** What counts as public API, how deprecations work, how long versions are supported. The public API is marked since 0.10 ([what counts as public](upgrading.md#what-counts-as-public)); the policy itself comes after real projects have used it. | Teams adopt frameworks they can plan around. | S |
| **Benchmarks.** Cold start, requests per second for a resource endpoint, admin list time at 1M rows, build time, published and tracked per release. | Performance claims should be measured, and regressions noticed. | M |

## See also

- [Changelog](../CHANGELOG.md)
- [Working with AI agents](ai-agents.md)
