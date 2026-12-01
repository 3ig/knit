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

`pnpm screenshots` regenerates `docs/screenshots/` (needs Google Chrome). Start a fresh server with no admin yet first, for example a production build run with `NUXT_KNIT_ALLOW_SETUP=always NUXT_KNIT_AUTO_MIGRATE=always`.

## Reporting bugs

Open an issue with the steps to reproduce, what you expected, and what happened. `pnpm check` output and the server log (set `NUXT_KNIT_LOG_LEVEL=debug`) help a lot. Security issues: see [SECURITY.md](SECURITY.md).

## Releasing

`@knit-framework/core`, `@knit-framework/cli` and `create-knit` are released together, with one version:

1. Move the CHANGELOG's Unreleased entries under the new version, with the date. Mark changes that need action from users with **Upgrade note**.
2. `node scripts/set-version.mjs 0.3.0`, then commit ("Release 0.3.0").
3. `git tag v0.3.0 && git push --follow-tags`. The Release workflow checks that the versions match the tag, runs the checks and tests, and publishes the three packages to npm through **trusted publishing** (no stored token; each package on npmjs.com lists `3ig/knit` → `release.yml` as its trusted publisher, and npm adds provenance).
4. The workflow then creates the GitHub release, with notes from the version's CHANGELOG section (`node scripts/release-notes.mjs 0.3.0` previews them; the workflow refuses to publish without that section), and rebuilds the documentation site.

### First release (once)

npm can only attach a trusted publisher to a package that exists, so the first version is published by hand, from a clean checkout of the release commit:

```bash
npm login                                                  # your npm account (member of @knit-framework)
pnpm -r --filter "./packages/*" publish --access public    # asks for your one-time code
```

Then, on npmjs.com, open each package (`@knit-framework/core`, `@knit-framework/cli`, `create-knit`) → Settings → Trusted Publisher → GitHub Actions: user `3ig`, repository `knit`, workflow `release.yml`. Later releases need only the tag.

To try the packages locally before a release:

```bash
for p in core cli create-knit; do (cd packages/$p && pnpm pack --pack-destination /tmp/knit-tarballs); done
KNIT_CREATE_TARBALLS=/tmp/knit-tarballs node packages/create-knit/index.mjs /tmp/my-app --examples
```

