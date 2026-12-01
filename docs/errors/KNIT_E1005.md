# KNIT_E1005: Telemetry is on but OpenTelemetry isn't installed

`NUXT_KNIT_TELEMETRY_ENABLED=true` asks Knit to send traces, but the OpenTelemetry packages it needs couldn't be loaded.

## What you see

In the server log at startup:

```text
[knit:telemetry] Telemetry is on (NUXT_KNIT_TELEMETRY_ENABLED), but @opentelemetry/api is not installed. Install them at the workspace root (so every package shares one drizzle-orm): pnpm add -w @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/exporter-trace-otlp-http
```

or, when the API is there but the SDK can't start:

```text
[knit:telemetry] Telemetry is on, but the OpenTelemetry Node SDK could not start. …
```

The server keeps running without traces.

## Why

OpenTelemetry is an optional dependency of Knit: projects that don't trace don't install it, and Knit only loads it when tracing is on. With tracing on, Knit needs `@opentelemetry/api` and, unless your project registers its own tracer provider, `@opentelemetry/sdk-node` and `@opentelemetry/exporter-trace-otlp-http`.

## How to fix it

Install the three packages at the workspace root:

```bash
pnpm add -w @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/exporter-trace-otlp-http
```

Install them at the root, not in one app: `drizzle-orm` lists `@opentelemetry/api` as an optional peer, so installing it in one package gives that package its own copy of `drizzle-orm`, and tables from other layers stop being recognised. `pnpm manage doctor` reports two copies.

If you build a Docker image or deploy `.output`, make sure the packages are installed where the server runs (the image's `pnpm install` includes root dependencies).

Not tracing after all? Unset `NUXT_KNIT_TELEMETRY_ENABLED`.

## See also

- [Observability](../observability.md)
- [All error codes](index.md)
