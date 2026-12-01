# Observability

Knit can send OpenTelemetry traces for its own work: every request, the database queries it makes, background tasks (from the request that enqueued them to the worker that ran them), realtime messages, emails and cache lookups. Logs carry the same trace id, so you can jump from a log line to its trace.

Tracing is off by default and costs nothing while it is off: the OpenTelemetry packages aren't even loaded.

## Turn it on

Install the OpenTelemetry packages at the workspace root, so every package in the project shares one copy of `drizzle-orm` (installing them in one app only makes pnpm give that app its own copy, which breaks Drizzle's table checks across layers; `pnpm manage doctor` reports it):

```bash
pnpm add -w @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/exporter-trace-otlp-http
```

Then turn tracing on and say where to send traces, with the standard OpenTelemetry variables:

```bash
NUXT_KNIT_TELEMETRY_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_SERVICE_NAME=acme-web            # default: NUXT_KNIT_TELEMETRY_SERVICE_NAME, then "knit"
```

Knit starts the OpenTelemetry Node SDK with the OTLP/HTTP trace exporter. If your project registers its own tracer provider before Knit starts (to add auto-instrumentation, another exporter, or sampling), Knit uses that one and starts nothing.

Every exporter setting the SDK reads works as usual: `OTEL_EXPORTER_OTLP_HEADERS` for an API key, `OTEL_TRACES_SAMPLER` and `OTEL_TRACES_SAMPLER_ARG` to keep a share of traces, `OTEL_RESOURCE_ATTRIBUTES` for the environment name.

## Try it locally with Jaeger

```bash
docker run --rm -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one
NUXT_KNIT_TELEMETRY_ENABLED=true OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 pnpm dev
```

Open a few pages, then look at http://localhost:16686 (service `knit`).

## Hosted backends

Any backend that accepts OTLP over HTTP works. Set the endpoint and, usually, an API key header:

| Backend | `OTEL_EXPORTER_OTLP_ENDPOINT` | `OTEL_EXPORTER_OTLP_HEADERS` |
| --- | --- | --- |
| Grafana Cloud | the OTLP endpoint from your stack's "OpenTelemetry" page | `Authorization=Basic <instance id:token, base64>` |
| Honeycomb | `https://api.honeycomb.io` | `x-honeycomb-team=<API key>` |
| Datadog | your Datadog Agent's OTLP receiver, e.g. `http://datadog-agent:4318` | (none; the Agent forwards) |
| A collector you run | `http://otel-collector:4318` | (as configured) |

## What each span contains

| Span | When | Attributes |
| --- | --- | --- |
| `GET /blog/hello` (server) | Every request | `http.request.method`, `url.path`, `http.route`, `http.response.status_code`, `knit.request_id`. An incoming `traceparent` header continues the caller's trace |
| `db SELECT` (client) | Every query on Postgres or the embedded database | `db.system.name`, `db.operation.name`, `db.query.text` (the statement, without parameter values) |
| `enqueue blog.digest` (producer) | `enqueue()` with the database backend | `knit.task.name` |
| `task blog.digest` (consumer) | Every task run | `knit.task.name`, `knit.task.id`, `knit.task.attempt`, `knit.task.backend` |
| `realtime.publish comments:post:1` (producer) | `publish()` and model broadcasts | `knit.realtime.channel`, `knit.realtime.event`, `knit.realtime.bytes`, `knit.realtime.backend` |
| `mail.send` (client) | `sendMail()` and the auth emails | `knit.mail.mailer` |
| `cache.get_or_set` | `cached()` and `useCache().getOrSet()` | `knit.cache.key`, `knit.cache.hit` |

A task queued with the database backend stores its trace context in `knit_task.trace_context`, so the run, on whichever worker picks it up, joins the trace of the request that enqueued it. With the `immediate` backend the run is simply a child of the request.

Errors are recorded on the span that failed (status `ERROR`, with the exception as an event).

Every log line written during a request also carries `traceId` and `spanId`, next to `requestId`; responses send the request id back as `X-Request-Id`.

## Your own spans

`withSpan` runs a function in a child span of whatever is current:

```ts
import { withSpan } from '@knit-framework/core/telemetry'

const report = await withSpan('reports.build', { 'report.kind': 'monthly' }, async () => {
  return buildMonthlyReport()
})
```

It does nothing (and costs nothing) when tracing is off. For anything more, use `@opentelemetry/api` directly: spans you create there join the same traces.

## Limits

- Queries inside a transaction on the embedded database (PGlite) are not traced individually; on Postgres they are.
- A realtime message delivered to another instance (the `postgres` backend) starts no span on the receiving side.
- Only traces: Knit sends no OpenTelemetry metrics or logs. Ship logs as JSON from stdout, as [Logging](logging.md) describes; their `traceId` links them to traces.

## See also

- [Logging](logging.md)
- [Configuration](configuration.md#telemetry)
- [Postgres in production](postgres.md)
- [API reference: errors and settings](reference/errors.md)
