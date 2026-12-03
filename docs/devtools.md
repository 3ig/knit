# Knit in Nuxt DevTools

While `pnpm dev` runs, Nuxt DevTools has a **Knit** tab: what the running dev server knows about your project, refreshed every two seconds while the tab is shown (not while the DevTools panel is closed, another DevTools tab is open or the browser tab is in the background). The refresh button in its header reloads it at once. You can also open it on its own at `http://localhost:3000/__knit/devtools`.

It exists only under `nuxt dev`. A production build has no page, no route and no DevTools code for it.

## What it shows

| Tab | What's in it |
| --- | --- |
| **Models** | Every table of the merged schema: its admin page (`/admin/<slug>`) if it is registered, the number of fields, which model options are on (`policy`, soft delete, change history, search) and the row count. Tables of 10,000 rows or more show Postgres' estimate, marked `~`, instead of being counted every two seconds |
| **Routes** | Pages (path, file, layer), server routes from every layer's `server/api` and `server/routes` plus the handlers modules add, the permission and summary of routes declared with [`defineEndpoint()`](endpoints.md), and every [resource](resources.md) with the rule for each action |
| **Tasks** | Registered [tasks](tasks.md) with their schedules, the queue's counts per status (database backend) and the recent runs in this process. **Run now** enqueues a task through `enqueue()`, as your code would |
| **Mail** | The emails the dev server sent, from every mailer. Click one to see the sender, recipients, the text body and the HTML body (shown in a sandboxed frame: no scripts) |
| **Realtime** | Declared [channels](realtime.md), who may subscribe, and the live subscriptions in this process per channel pattern, with the concrete channel names (`comments:post:3 · 2`) |
| **Errors** | Server errors (5xx) since the dev server started, with the stack, Knit's hint and a link to the [error code](errors/index.md)'s page |

Above the tabs, the **migrations** line says whether every migration is applied. When some are pending, it lists them with an **Apply** button that runs the same code as `pnpm manage migrate`.

Mail, errors and task runs are kept in memory, newest first (the last 50 emails, 100 errors and 100 runs), and start empty each time `pnpm dev` starts. They are the same records the `knit` MCP server's `knit_outbox`, `knit_errors` and `knit_tasks` read (see [Working with AI agents](ai-agents.md)).

## Getting the tab

Nuxt DevTools itself must be installed. If it isn't, Nuxt shows a floating button that offers to install it (`pnpm add -D @nuxt/devtools` does the same). The Knit tab then appears in the DevTools panel; no setting is needed.

## Who can read it

The tab's data comes from `/api/_knit/dev/overview` (and `POST /api/_knit/dev/run-task`, `POST /api/_knit/dev/migrate` for the buttons). These routes exist only under `nuxt dev` and answer only:

- a request with the dev bridge token in the `x-knit-dev-token` header, the token `pnpm manage` and the `knit` MCP server read from `<dataDir>.dev.json`, or
- a same-origin request from the page itself: loading `/__knit/devtools` sets an httpOnly, `SameSite=Strict` cookie, and the routes require that cookie together with `Sec-Fetch-Site: same-origin` and a local `Host`.

The cookie holds a token of its own, not the dev bridge token: it is refused in the `x-knit-dev-token` header, so reading the cookie does not open the bridge's routes (migrations, recent errors, mail and tasks).

The page gets the cookie only when it is opened on this machine: the request comes from a loopback address and is addressed to `localhost`, a `*.localhost` name, `127.0.0.1` or `[::1]`. Another device on your network, or a page on another site that points its own host name at your machine, gets the page without the cookie, and the routes refuse a cookie sent under any other host name. Anything else, including a request from another site, gets 403.

### Using it under another host name

To use the tab through a tunnel, from a dev container or under a name on your network, list the host names:

```bash
NUXT_KNIT_DEV_ALLOWED_HOSTS=myapp.test,.tunnel.example.dev
```

A leading dot also covers subdomains. A listed host gets the cookie from any address, so list only names you control; anyone who can open the page under that name can run tasks and apply migrations on your dev server. Vite checks host names too: add the same name to `vite.server.allowedHosts` in `nuxt.config.ts`, or the dev server answers "Blocked request" before Knit sees it. Without the setting, the page explains that it is not available under that host and names the variable.

## See also

- [Development environment](development.md)
- [Working with AI agents](ai-agents.md)
- [`manage` CLI](cli.md): `routes`, `describe`, `showmigrations` and `runtask` cover the same ground from a terminal
