---
name: knit-add-translation
description: Add or translate UI strings in a Knit app - t() in pages, layer locale files in every language, model and field labels for the admin, and a test that keeps the languages in step. Use when asked to translate a page or the admin, add a language, or add user-facing text in a Knit project.
---

# Add or translate UI strings

1. **Look first.**
   - List `layers/<app>/i18n/locales/`: `pnpm manage startapp` writes `en.json`, `de.json` and `es.json` with the same keys.
   - `knit_describe` with `section: "models"` gives each model's admin slug, the key used for model labels.
2. **Use `t()` for every string** in pages and components: `const { t } = useI18n()`, then `t('shop.cart.title')`. Put your own keys under your app's namespace, never under `knit.*`. Plurals: `t('shop.cart.items', { count: n(items.length) }, items.length)`.
3. **Admin labels** go under `knit.models.<slug>` (`label`, `labelPlural`, `fields.<field>`, `help.<field>`) and `knit.groups.<group key>`. English already comes from `admin.ts`; add other languages there.
4. **Add the key to every locale file of the layer**, in the same place. A missing key silently falls back to English.
   - A literal `{`, `}`, `@` or `|` breaks the whole language: write `{'@'}` for `@`.
   - Pass sentence parts as named placeholders (`{model}`); don't glue fragments or lowercase in code.
5. **A new language** is a new file, e.g. `layers/<app>/i18n/locales/fr.json`. Restart `pnpm dev` after adding a file; that is the only change that needs a restart.
6. **Verify.**
   - Add the key-parity test from the i18n guide ("Keep an app's languages in step") to `layers/<app>/test/locales.test.ts` if the layer has none, then run `pnpm manage test --unit`.
   - `pnpm typecheck` passes.
   - Open the page and the admin, switch the language in the user menu or with `<KnitLocaleSelect />`, and check that no English is left.

Guide: `knit_docs { "topic": "i18n" }` (or `docs/i18n.md`).
