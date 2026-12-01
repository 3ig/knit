# Render

Render builds the [Docker image](docker.md) from your repository. This page uses a Blueprint, [`render.yaml`](files/render.yaml): Render Postgres, a web service, a background worker, and uploads on S3.

## The Blueprint

Copy [`render.yaml`](files/render.yaml) to the repository root, push it, and in the Render Dashboard choose **New → Blueprint** and pick the repository. Render asks for the values marked `sync: false` (your URL, mail and S3 settings) when it creates the services. The web service, shortened:

```yaml [render.yaml]
databases:
  - name: knit-db
    databaseName: knit
    user: knit
    postgresMajorVersion: "17"

envVarGroups:
  - name: knit-settings
    envVars:
      - key: NUXT_BETTER_AUTH_SECRET
        generateValue: true
      - key: NUXT_KNIT_TASKS_BACKEND
        value: database
      - key: NUXT_KNIT_REALTIME_BACKEND
        value: postgres
      - key: NUXT_KNIT_STORAGE_DRIVER
        value: s3
      # … and the two *_TRUST_PROXY settings

services:
  - type: web
    name: knit
    runtime: docker
    plan: starter
    dockerfilePath: ./docker/Dockerfile
    dockerContext: .
    healthCheckPath: /api/_knit/health
    envVars:
      - fromGroup: knit-settings
      - key: DATABASE_URL
        fromDatabase:
          name: knit-db
          property: connectionString
      - key: NUXT_KNIT_TASKS_SERVER_WORKER
        value: never
      - key: PORT
        value: "3000"
      - key: NUXT_BETTER_AUTH_URL
        sync: false
      # … mail and S3 settings, sync: false
```

- **The secret** is generated once, in the group, so the web service and the worker share it.
- **`PORT`** tells Render which port the server listens on (Render's default is 10000).
- **`healthCheckPath`**: Render waits for `/api/_knit/health` to answer 200 before it switches traffic to a new deploy.
- **The database** has no `plan`, so Render picks its default; set one for production. Render Postgres has no pooler in front, so `DATABASE_DIRECT_URL` isn't needed.

## Migrations

The image applies pending migrations when it starts (`NUXT_KNIT_AUTO_MIGRATE=always`); on Postgres, the web service and the worker wait for each other on a lock and apply each migration once.

Render's `preDeployCommand` can't run them instead: Render builds the image's final stage, which has the server but not the `manage` CLI, and has no setting to build the `tools` stage. To migrate as a separate step, set `NUXT_KNIT_AUTO_MIGRATE=never` and run `pnpm manage migrate` from your machine or CI with the database's external URL.

## The worker

The Blueprint's second service is a background worker (`type: worker`) built from the same image. It starts the same server with `NUXT_KNIT_TASKS_SERVER_WORKER=always`: it receives no traffic and processes the task queue and the cron schedule. Background workers aren't available on Render's free plan; remove the service and set the web service's `NUXT_KNIT_TASKS_SERVER_WORKER` to `always` to run without one.

## Uploads: S3 or a disk

S3 works with any number of instances and with the worker. To keep uploads on a Render disk instead, add one to the web service and remove the S3 settings:

```yaml
    disk:
      name: knit-data
      mountPath: /data
      sizeGB: 1
```

The image keeps uploads in `/data/uploads`. A service with a disk can't scale beyond one instance, and the worker can't see the files. The same disk can hold the embedded database instead of Postgres (remove `DATABASE_URL` and the worker).

## First admin

The image has no `manage` CLI, so a shell on the service won't help. Run it from your machine, in a checkout of your app, with the database's external URL:

```bash
DATABASE_URL='postgres://…' pnpm manage createsuperuser
```

### Verified

Not deployed to Render. Render builds the same Dockerfile, so the local Docker checks cover the image ([Docker](docker.md#verified)). Also checked:

- `render.yaml` parses as YAML, and every field was compared with Render's Blueprint specification and its JSON schema (no unknown fields or values).
- Locally, with the default `runtime` image against `postgres:17-alpine`: a web container (`NUXT_KNIT_TASKS_SERVER_WORKER=never`) and a worker container (`always`) started together on an empty database; the web container applied the migrations, health returned 200, and a task queued with `pnpm manage runtask --enqueue` was processed by the worker container.

Not tested: creating the Blueprint, Render's build, health checks and proxy, Render Postgres, and disks.

## See also

- [Deployment checklist](index.md#checklist)
- [Docker](docker.md)
- [Postgres in production](../postgres.md)
- [Render Blueprint specification](https://render.com/docs/blueprint-spec)
