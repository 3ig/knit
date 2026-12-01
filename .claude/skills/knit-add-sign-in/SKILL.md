---
name: knit-add-sign-in
description: Add sign-in options to a Knit app - GitHub, Google or other social providers, a generic OpenID Connect provider (Keycloak, Okta, Entra ID, …), two-factor authentication (and requiring it for staff), passkeys - with the callback URL, settings, pages and a test. Use when asked for "sign in with GitHub/Google", SSO, OAuth, OIDC, 2FA, MFA, TOTP, authenticator apps, passkeys or WebAuthn in a Knit project.
---

# Add a sign-in option

Sign-in options are settings, not code: Knit always runs BetterAuth's provider, two-factor and passkey plugins, and the account pages show whatever the settings turn on.

1. **Look first.**
   - `pnpm -s manage describe --section settings` (MCP: `knit_describe` with `section: "settings"`) lists the enabled methods under `knit.auth.signInMethods`.
   - `knit_reference { "symbol": "useSignInOptions" }` and `knit_docs { "topic": "auth" }`, section "Sign-in options", for the details.
2. **A social provider** (`github`, `google`, `microsoft`, `discord`, `gitlab`, `apple`):
   - Register an OAuth app at the provider with the callback URL `<site>/api/auth/callback/<provider>`, e.g. `http://localhost:3000/api/auth/callback/github` in development and `https://example.com/api/auth/callback/github` in production.
   - Put both values in `apps/web/.env` (production: the host's secrets): `NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_ID=…` and `NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_SECRET=…`. One without the other stops startup (`knit_docs { "topic": "errors/KNIT_E1002" }`).
   - Production needs `NUXT_BETTER_AUTH_URL` set to the public URL, so the callback BetterAuth sends matches the registered one.
3. **A generic OpenID Connect provider** (one per site, provider id `oidc`): register a client with the redirect URI `<site>/api/auth/callback/oidc`, then set `NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL` (the `.well-known/openid-configuration` URL), `NUXT_KNIT_AUTH_OIDC_CLIENT_ID`, `NUXT_KNIT_AUTH_OIDC_CLIENT_SECRET` (empty for a public client) and `NUXT_KNIT_AUTH_OIDC_LABEL` (the button text).
4. **Two-factor authentication:** `NUXT_KNIT_AUTH_TWO_FACTOR=optional` (default: users turn it on at `/accounts/security`), `staff` (staff and superusers must enrol before using the admin; the admin API answers 403 with `KNIT_E1908` until they do), or `off`. Use `staff` in production; `pnpm manage check --deploy` warns otherwise.
5. **Passkeys:** on by default; `NUXT_KNIT_AUTH_PASSKEYS=false` turns them off. The relying party is the host of `NUXT_KNIT_SITE_URL` or `NUXT_BETTER_AUTH_URL`, `localhost` in development (test at `http://localhost:3000`).
6. **Restart `pnpm dev`** (settings are read at startup). `/accounts/login`, `/accounts/signup` and `/admin/login` now show the buttons; `/accounts/security` manages two-factor, passkeys and connected accounts.
7. **Your own pages** (optional): `const { data: options } = await useSignInOptions()`, then `useSignInButtons(options, '/after-sign-in')` for `<UAuthForm :providers>`, or `useAuth().signInWith('github', '/after-sign-in')` and `useAuth().signInWithPasskey()`.
8. **Verify.**
   - `pnpm -s manage check --json` (MCP: `knit_check`) has no errors.
   - `curl http://localhost:3000/api/_knit/auth/options` lists the provider, the two-factor mode and passkeys.
   - Sign in with the provider in a browser. A provider route for a provider that isn't configured answers 404 (`knit_docs { "topic": "errors/KNIT_E1909" }`).
   - For two-factor, an e2e test (follow the `knit-write-e2e-test` skill): enrol with `POST /api/auth/two-factor/enable` and `verify-totp` using `totpCode(totpURI)` from `@knit-framework/core/testing`, then `client.signIn(email, password, { totp: totpURI })`. With `staff` mode, check `/api/_admin` answers 403 before enrolment and 200 after.

Guides: `knit_docs { "topic": "auth" }` (or `docs/auth.md`), section "Sign-in options"; `knit_docs { "topic": "configuration" }` for every `NUXT_KNIT_AUTH_*` setting.
