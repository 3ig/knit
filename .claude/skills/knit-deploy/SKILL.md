---
name: knit-deploy
description: Deploy a Knit app to production - pick a host, set secrets, database, migrations, first admin, email and tasks, then verify with check --deploy and the health check. Use when asked to deploy, host, go live, ship to production, or prepare a Knit project for a server, Docker, Fly.io, Railway, Render, Vercel or Netlify.
---

# Deploy to production

1. **Look first.**
   - `knit_docs { "topic": "deployment" }` has the host table and the checklist this skill follows.
   - `knit_describe` with `section: "settings"` shows the current settings; `knit_describe` with `section: "tasks"` and `section: "channels"` tell you whether you need a worker and WebSockets.
2. **Pick the host.** Long-running Node with a persistent disk works best (Docker, a VPS, Fly.io, Railway, Render). Vercel and Netlify have no WebSockets, worker or scheduled tasks. Read the host's page, e.g. `knit_docs { "topic": "deployment/fly" }`.
3. **Make sure the build is clean.** `pnpm manage makemigrations --check` (no forgotten migration), `pnpm typecheck`, `pnpm manage test`, then `pnpm build`.
4. **Set the production environment**, step by step from the guide's checklist:
   - `NUXT_BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `NUXT_BETTER_AUTH_URL=https://your.domain`.
   - Database: the embedded one for a single process with a persistent disk; otherwise `DATABASE_URL` (Postgres).
   - Migrations: `NUXT_KNIT_AUTO_MIGRATE=always`, or `pnpm manage migrate` as a release step.
   - `NUXT_MAIL_URL` and `NUXT_MAIL_FROM`; `NUXT_KNIT_TASKS_BACKEND=database` if there are tasks.
   - Behind a TLS proxy: `NUXT_KNIT_SECURITY_TRUST_PROXY=true` and `NUXT_BETTER_AUTH_TRUST_PROXY=true`.
   - Never commit secrets: set them in the host's settings, not in `apps/web/.env`.
5. **Check before going live.** With those variables set, `pnpm -s manage check --deploy --json` (MCP: `knit_check` with `deploy: true`) has no errors. An error code has a page: `knit_docs { "topic": "errors/<code>" }`.
6. **Deploy**, then create the first admin (the setup wizard is off in production): `KNIT_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --no-input --email you@example.com`, where the CLI can reach the production database.
7. **Verify.**
   - The host's health check points at `/api/_knit/health`, and `curl https://your.domain/api/_knit/health` returns `{ "ok": true }`.
   - Sign in at `/admin`; request a password reset to see that email is delivered.
   - With tasks: enqueue one and see it succeed in the logs.

Guide: `knit_docs { "topic": "deployment" }` (or `docs/deployment/index.md`); settings in `knit_docs { "topic": "configuration" }`.
