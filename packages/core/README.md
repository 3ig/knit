# @knit-framework/core

The core layer of [Knit](https://github.com/3ig/knit), the Django-inspired, batteries-included TypeScript framework on Nuxt: models (Drizzle) with validation and signals, an auto-generated admin, auth with groups and permissions (BetterAuth), REST resources and forms, background tasks, realtime, email, files, i18n and security.

Start a project with:

```bash
pnpm create knit my-app
```

Projects extend this layer in `apps/web/nuxt.config.ts` (`extends: ['@knit-framework/core', …]`) and import its APIs from subpaths such as `@knit-framework/core/models`, `@knit-framework/core/admin`, `@knit-framework/core/resources` and `@knit-framework/core/tasks`. The guides ship in `docs/`, and an agent guide to the internals in `AGENTS.md`.

Documentation: https://github.com/3ig/knit/tree/main/docs · License: MIT
