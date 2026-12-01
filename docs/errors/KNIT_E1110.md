# KNIT_E1110: app.vue doesn't render layouts

The app's `app/app.vue` doesn't contain `<NuxtLayout>`, so the admin renders without its layout.

## What you see

From `pnpm manage check`:

```text
app/app.vue does not render <NuxtLayout>
  → Wrap it: <UApp><NuxtLayout><NuxtPage /></NuxtLayout></UApp>
```

In the browser, `/admin` shows its content with no sidebar or header.

## Why

Knit's admin pages pick their layout with `definePageMeta({ layout: 'admin' })`, which draws the sidebar and header. Nuxt only applies layouts when `app.vue` renders `<NuxtLayout>`. An `app.vue` with just `<NuxtPage />`, or a custom shell, skips them. Nuxt UI components also need the `<UApp>` wrapper for toasts, modals and tooltips.

## How to fix it

Make `app.vue` render the layout around the page:

```vue [apps/web/app/app.vue]
<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
```

If you want your own site chrome (a header, a footer), put it in a layout such as `app/layouts/default.vue` rather than in `app.vue`. Pages without a `layout` use `default`, and the admin keeps its own.

Then check:

```bash
pnpm manage check
```

## See also

- [Troubleshooting](../troubleshooting.md)
- [All error codes](index.md)
