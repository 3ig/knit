# Contributing to Knit

Thanks for helping! Bug reports, docs fixes, features and ideas are all welcome.

## Setup

```bash
git clone https://github.com/3ig/knit.git && cd knit
pnpm install        # Node 22+, pnpm 10+
pnpm dev            # http://localhost:3000/admin, then create the first admin in the wizard
```

## Before you open a pull request

```bash
pnpm typecheck      # core, cli, web and the test code
pnpm test           # unit (~3 s) and e2e (builds the app, ~15 s)
pnpm check          # project health check
```

- **Add a test** for every behaviour change: framework internals in `packages/core/test/unit`, HTTP behaviour in `packages/core/test/e2e`, app features in `layers/<app>/test`. Check that a regression test fails without your fix.
- **Update the guide** in `docs/` that covers the feature you changed, and `CHANGELOG.md` under the unreleased version.
- **UI changes:** use Nuxt UI components and semantic color tokens (so light and dark both work), put every string through `t()` with keys in all of `en`, `de` and `es`, and check the result in the browser in both themes.
- **Schema changes:** run `pnpm manage makemigrations --name <what_changed>` and commit the generated migration.
- Strict TypeScript: no `any`, no `// TODO` stubs.

[AGENTS.md](AGENTS.md) maps the codebase and lists the conventions and pitfalls; it's worth reading even if you're not an AI.

## Screenshots

`pnpm screenshots` regenerates `docs/screenshots/` (needs Google Chrome). Start a fresh server with no admin yet first, for example a production build run with `NUXT_FRAMEWORK_ALLOW_SETUP=always NUXT_FRAMEWORK_AUTO_MIGRATE=always`.

## Reporting bugs

Open an issue with the steps to reproduce, what you expected, and what happened. `pnpm check` output and the server log (set `NUXT_KNIT_LOG_LEVEL=debug`) help a lot. Security issues: see [SECURITY.md](SECURITY.md).
