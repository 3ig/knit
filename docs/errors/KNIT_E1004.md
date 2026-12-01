# KNIT_E1004: An environment variable sets nothing

A variable starts with `NUXT_KNIT_`, `NUXT_BETTER_AUTH_` or `NUXT_MAIL_`, but no Knit setting has that name, so it has no effect.

## What you see

A warning in the `pnpm dev` log and in `pnpm manage check`:

```text
[knit:config] NUXT_KNIT_AUTOMIGRATE is not a Knit setting, so it does nothing. Did you mean NUXT_KNIT_AUTO_MIGRATE? Every setting is listed in docs/configuration.md.
```

## Why

Knit reads only the variables it knows. A typo, a name from an older version or a setting that never existed is ignored, and that is easy to miss: the value you meant to set silently stays at its default. So Knit lists every variable with one of its prefixes that matches no setting, and suggests the closest real name when one is near.

It is a warning in development. Under `pnpm manage check --deploy` it is an error, because a production setting that does nothing is usually a mistake.

## How to fix it

- **A typo:** rename the variable to the suggested name in `apps/web/.env` or the server's environment.
- **A variable you don't need:** delete it.
- **Your own variable with a Knit prefix:** give it another prefix (for example `NUXT_PUBLIC_…` or your app's own name), so it doesn't look like a Knit setting.

Then check again:

```bash
pnpm manage check
```

Names from before Knit 0.4 (`NUXT_FRAMEWORK_*`) are reported separately; see [KNIT_E1112](KNIT_E1112.md).

## See also

- [Configuration: every setting](../configuration.md#settings)
- [All error codes](index.md)
