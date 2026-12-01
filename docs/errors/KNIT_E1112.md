# KNIT_E1112: A name from before Knit 0.4 is still in use

The project still uses a `framework` name that Knit 0.4 renamed to `knit`, and Knit now ignores it.

## What you see

From `pnpm manage check`:

```text
Environment variables with the pre-0.4 name are ignored: NUXT_FRAMEWORK_AUTO_MIGRATE, FRAMEWORK_SUPERUSER_PASSWORD
  → Rename them: NUXT_FRAMEWORK_* → NUXT_KNIT_*, FRAMEWORK_*_PASSWORD → KNIT_*_PASSWORD (docs/upgrading.md).
package.json still has a "framework" settings key
  → Rename it to "knit" (docs/upgrading.md).
```

## Why

Knit 0.4 replaced the leftover `framework` name with `knit` everywhere. The old names don't cause an error on their own, they just do nothing: `NUXT_FRAMEWORK_AUTO_MIGRATE=always` leaves auto-migrate at its default, and a `"framework"` block in `package.json` is skipped, so the CLI falls back to the default paths. `check` reports them so the upgrade doesn't break silently.

## How to fix it

Rename them (search and replace is enough):

| Before 0.4 | Now |
| --- | --- |
| `NUXT_FRAMEWORK_*` | `NUXT_KNIT_*` |
| `FRAMEWORK_SUPERUSER_PASSWORD`, `FRAMEWORK_NEW_PASSWORD` | `KNIT_SUPERUSER_PASSWORD`, `KNIT_NEW_PASSWORD` |
| `"framework": { … }` in the root `package.json` | `"knit": { … }` |

Check `apps/web/.env`, your CI configuration and your production environment. The upgrade guide lists the other renames too (`#framework/…` imports, `/api/_framework/…` URLs, `runtimeConfig.framework`). Then run:

```bash
pnpm manage check
```

## See also

- [Upgrading: 0.3 → 0.4](../upgrading.md)
- [All error codes](index.md)
