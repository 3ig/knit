# VPS with systemd and Caddy

Your own Linux server (Debian or Ubuntu here): Node runs the app, systemd keeps it running, Caddy terminates HTTPS and gets the certificate. This page sets up Postgres on the same machine and a separate task worker. For the smallest setup, skip Postgres and the worker: see [With the embedded database](#with-the-embedded-database).

The files are in [`docs/deployment/files/`](files/):

| File | Goes to |
| --- | --- |
| [`knit.service`](files/knit.service) | `/etc/systemd/system/knit.service` |
| [`knit-worker.service`](files/knit-worker.service) | `/etc/systemd/system/knit-worker.service` |
| [`knit.env.example`](files/knit.env.example) | `/etc/knit/knit.env` |
| [`Caddyfile`](files/Caddyfile) | `/etc/caddy/Caddyfile` |

## Install Node, pnpm, Postgres and Caddy

Install Node 24 from [nodejs.org](https://nodejs.org/en/download) or the NodeSource packages, so that `node` is `/usr/bin/node` (the unit files use that path; change it if `which node` says otherwise). Then enable pnpm through corepack, which ships with Node 24 and picks the version pinned in `package.json`:

```bash
sudo corepack enable
```

Postgres and Caddy come from the distribution (Caddy's own repository has newer versions):

```bash
sudo apt install postgresql caddy
sudo -u postgres createuser --pwprompt knit
sudo -u postgres createdb --owner knit knit
```

## Get the code and build

The checkout stays owned by root (or your deploy user); the app runs as its own `knit` user, which only reads it. `pnpm manage` needs the checkout too.

```bash
sudo useradd --system --home-dir /var/lib/knit --create-home --shell /usr/sbin/nologin knit
sudo git clone https://github.com/you/your-app.git /srv/knit
cd /srv/knit
sudo COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile
sudo pnpm build
```

## Settings

Secrets go in `/etc/knit/knit.env`, readable by root and the `knit` group:

```bash
sudo mkdir -p /etc/knit
sudo cp docs/deployment/files/knit.env.example /etc/knit/knit.env
sudo chown root:knit /etc/knit/knit.env
sudo chmod 640 /etc/knit/knit.env
sudoedit /etc/knit/knit.env    # DATABASE_URL, NUXT_BETTER_AUTH_SECRET, NUXT_BETTER_AUTH_URL, mail
```

The rest is in the unit files' `Environment=` lines:

```ini [knit.service]
[Service]
Type=simple
User=knit
Group=knit
WorkingDirectory=/srv/knit
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
Environment=NUXT_KNIT_AUTO_MIGRATE=never
Environment=NUXT_KNIT_TASKS_BACKEND=database
Environment=NUXT_KNIT_TASKS_SERVER_WORKER=never
Environment=NUXT_KNIT_STORAGE_DIR=/var/lib/knit/uploads
Environment=NUXT_KNIT_SECURITY_TRUST_PROXY=true
Environment=NUXT_BETTER_AUTH_TRUST_PROXY=true
EnvironmentFile=/etc/knit/knit.env
ExecStart=/usr/bin/node apps/web/.output/server/index.mjs
Restart=on-failure
StateDirectory=knit
ProtectSystem=strict
```

That is an excerpt; the [full file](files/knit.service) also has the `[Unit]` and `[Install]` sections and a few more hardening lines. The server listens on `127.0.0.1` only: Caddy is the way in. `StateDirectory=knit` makes systemd create `/var/lib/knit`, owned by `knit`, and `ProtectSystem=strict` makes everything else read-only for the app, so uploads go to `/var/lib/knit/uploads`.

## Migrate and create the first admin

`pnpm manage` reads `apps/web/.env`, not the systemd files, so load the settings into the shell first. A small helper keeps it short:

```bash
knit-manage() { sudo -u knit bash -c 'set -a; . /etc/knit/knit.env; set +a; cd /srv/knit && pnpm manage "$@"' _ "$@"; }
knit-manage migrate
knit-manage createsuperuser       # asks for the email and password
```

Put the function in your shell profile for later releases.

## The server and the worker

[`knit-worker.service`](files/knit-worker.service) runs `node packages/cli/bin/knit.mjs worker`, which is what `pnpm manage worker` runs, without needing pnpm in the unit. It processes the task queue and runs the cron schedule; the web server has `NUXT_KNIT_TASKS_SERVER_WORKER=never`. On `SIGTERM` the worker finishes its running tasks first, so the unit allows two minutes to stop.

```bash
sudo cp docs/deployment/files/knit.service docs/deployment/files/knit-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now knit knit-worker
curl -s http://127.0.0.1:3000/api/_knit/health   # {"ok":true}
journalctl -u knit -f                             # JSON logs
```

## Caddy

```caddy [Caddyfile]
example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000 {
		# Matching request ids in Caddy's and Knit's logs.
		header_up X-Request-Id {http.request.uuid}
	}
}
```

Replace `example.com` with your domain, point its DNS at the server, open ports 80 and 443, then `sudo systemctl reload caddy`. Caddy gets a certificate, redirects HTTP to HTTPS, sets `X-Forwarded-For`, `-Proto` and `-Host`, and passes WebSockets and SSE through.

## Releasing a new version

```bash
cd /srv/knit
sudo git pull
sudo pnpm install --frozen-lockfile
sudo pnpm build
knit-manage migrate
sudo systemctl restart knit knit-worker
```

The restart drops open connections for a second or two. Build while the old version runs, and keep migrations backwards compatible ([Changes without downtime](../postgres.md#changes-without-downtime)).

## With the embedded database

One process, no Postgres: leave `DATABASE_URL` out of `knit.env`, skip `knit-worker.service`, and change these lines in `knit.service`:

```ini
Environment=NUXT_KNIT_DATA_DIR=/var/lib/knit/pglite
Environment=NUXT_KNIT_TASKS_SERVER_WORKER=always
Environment=NUXT_KNIT_AUTO_MIGRATE=always
```

The server then runs the queue and applies migrations when it starts. Back up `/var/lib/knit` with the service stopped. Don't run `pnpm manage` while the server runs: PGlite allows one process.

### Verified

Run locally in containers, not on a real VPS:

- In a plain `node:24-slim` container with a clean copy of the repository: `corepack enable`, `pnpm install --frozen-lockfile`, `pnpm build`, and `pnpm manage migrate` with the variables from `knit.env`, against a `postgres:17-alpine` container.
- As a system user `knit`, with the checkout owned by root and not writable: `node apps/web/.output/server/index.mjs` with exactly the `Environment=` lines of `knit.service`, and `node packages/cli/bin/knit.mjs worker`. Health returned `{"ok":true}`, pages rendered, the worker listed the scheduled task and processed queued tasks. A request with `X-Forwarded-Proto: https` got an HSTS header, and its `X-Request-Id` showed up in the JSON log. The `knit-manage` helper ran `migrate` and `showmigrations` through `sudo`.
- `systemd-analyze verify` (systemd 257, Debian trixie) passes for both unit files.
- `caddy validate --adapter caddyfile` (Caddy 2.11) says the Caddyfile is valid.

Not tested: systemd starting the units (so the hardening options were not exercised), Caddy getting a certificate and proxying, and the `apt` steps.

## See also

- [Deployment checklist](index.md#checklist)
- [Postgres in production](../postgres.md)
- [Background tasks](../tasks.md)
- [Docker](docker.md)
