# KNIT_E1108: No layer schemas found

The app was found, but none of the layers it extends has a `server/database/schema.ts`.

## What you see

```text
No layer schemas found. Is `@knit-framework/core` in the app's `extends`?
```

## Why

`pnpm manage` loads the app's `nuxt.config.ts` with Nuxt's own loader and looks for `server/database/schema.ts` in every layer it extends. `@knit-framework/core` always has one (users, sessions, permissions), so finding none means Knit itself is not among the layers. Without a schema there is nothing to migrate, inspect or query.

Common causes:

- `@knit-framework/core` was removed from `extends`, or `extends` was overwritten.
- `"knit".app` in the root `package.json` points at a different Nuxt app than the one that extends Knit.
- Dependencies aren't installed, so `@knit-framework/core` can't be resolved.

## How to fix it

Make sure the app extends Knit first, then your layers:

```ts [apps/web/nuxt.config.ts]
export default defineNuxtConfig({
  extends: ['@knit-framework/core', '../../layers/shop'],
})
```

Install dependencies and check:

```bash
pnpm install
pnpm manage check
```

If the app is right but in another folder, fix `"knit": { "app": … }` in the root `package.json`.

## See also

- [Layers are apps](../architecture.md#layers-are-apps)
- [Project settings](../configuration.md#project-settings)
- [All error codes](index.md)
