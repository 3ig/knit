# Logging and telemetry

Knit's logger, and OpenTelemetry tracing (`withSpan`). For concepts and examples, read the [guide](../observability.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/logger`

### configureLogger

Installs the process-wide logger (Nitro's plugin and the CLI call this once).

```ts
function configureLogger(settings: LoggerSettings): ILogLayer;
```

`import { configureLogger } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L95)

### createLogger

Creates a standalone LogLayer logger with Knit's transports and secret redaction. Most code
wants the shared one instead: `getLogger()`, or `useLogger()` in Nitro.

```ts
function createLogger(settings: LoggerSettings): ILogLayer;
```

`import { createLogger } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L56)

### DEFAULT_REDACT_PATHS

Keys redacted wherever they appear (top level and one level deep).

```ts
const DEFAULT_REDACT_PATHS: readonly string[]
```

`import { DEFAULT_REDACT_PATHS } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L34)

### formatLogArgs

Joins console-style arguments into one message (for APIs that take `(...args) => void`).

```ts
function formatLogArgs(args: readonly unknown[]): string;
```

`import { formatLogArgs } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L123)

### getLogger

The process-wide logger, optionally scoped: `getLogger('tasks').info('…')` prints `[knit:tasks] …`.
Falls back to env-based settings (`NUXT_KNIT_LOG_*`) if nothing configured it yet.

```ts
function getLogger(scope?: string): ILogLayer;
```

`import { getLogger } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L106)

### LOG_LEVELS

The log levels, from most to least verbose.

```ts
const LOG_LEVELS: readonly ["trace", "debug", "info", "warn", "error", "fatal"]
```

`import { LOG_LEVELS } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L17)

### LogFormat

Log output: `pretty` (readable, colourful lines) or `json` (one JSON object per line).

```ts
type LogFormat = 'pretty' | 'json';
```

`import { LogFormat } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L21)

### Logger

Interface for implementing a LogLayer logger instance.

```ts
interface ILogLayer<This = ILogLayer<any>> {
    info(strings: TemplateStringsArray, ...values: any[]): void;
    info(...messages: MessageDataType[]): void;
    warn(strings: TemplateStringsArray, ...values: any[]): void;
    warn(...messages: MessageDataType[]): void;
    error(strings: TemplateStringsArray, ...values: any[]): void;
    error(...messages: MessageDataType[]): void;
    debug(strings: TemplateStringsArray, ...values: any[]): void;
    debug(...messages: MessageDataType[]): void;
    trace(strings: TemplateStringsArray, ...values: any[]): void;
    trace(...messages: MessageDataType[]): void;
    fatal(strings: TemplateStringsArray, ...values: any[]): void;
    fatal(...messages: MessageDataType[]): void;
    withMetadata<M extends LogLayerMetadata>(metadata?: M): ILogBuilder<any, ContainsAsyncLazy<NonNullable<M>>>;
    withError(error: any): ILogBuilder<any, false>;
    enableLogging(): ILogLayer<This>;
    disableLogging(): ILogLayer<This>;
    withPrefix(string: string): ILogLayer<This>;
    withGroup(group: string | string[]): ILogLayer<This>;
    addGroup(name: string, config: LogGroupConfig): ILogLayer<This>;
    removeGroup(name: string): ILogLayer<This>;
    enableGroup(name: string): ILogLayer<This>;
    disableGroup(name: string): ILogLayer<This>;
    setGroupLevel(name: string, level: LogLevelType): ILogLayer<This>;
    setActiveGroups(groups: string[] | null): ILogLayer<This>;
    getGroups(): LogGroupsConfig;
    withContext(context?: LogLayerContext): ILogLayer<This>;
    clearContext(keys?: string | string[]): ILogLayer<This>;
    errorOnly(error: any, opts?: ErrorOnlyOpts): void;
    metadataOnly<M extends LogLayerMetadata>(metadata?: M, logLevel?: LogLevelType): LogReturnType<ContainsAsyncLazy<NonNullable<M>>>;
    getContext(options?: {
        raw?: boolean;
    }): LogLayerContext;
    child(): ILogLayer<This>;
    muteContext(): ILogLayer<This>;
    unMuteContext(): ILogLayer<This>;
    muteMetadata(): ILogLayer<This>;
    unMuteMetadata(): ILogLayer<This>;
    enableIndividualLevel(logLevel: LogLevelType): ILogLayer<This>;
    disableIndividualLevel(logLevel: LogLevelType): ILogLayer<This>;
    setLevel(logLevel: LogLevelType): ILogLayer<This>;
    isLevelEnabled(logLevel: LogLevelType): boolean;
    enableLogging(): ILogLayer<This>;
    disableLogging(): ILogLayer<This>;
    getLoggerInstance<Library>(id: string): Library | undefined;
    withFreshTransports(transports: LogLayerTransport | Array<LogLayerTransport>): ILogLayer<This>;
    addTransport(transports: LogLayerTransport | Array<LogLayerTransport>): ILogLayer<This>;
    removeTransport(id: string): boolean;
    withFreshPlugins(plugins: Array<LogLayerPlugin>): ILogLayer<This>;
    withContextManager(manager: IContextManager): ILogLayer<This>;
    getContextManager<M extends IContextManager = IContextManager>(): M;
    withLogLevelManager(manager: ILogLevelManager): ILogLayer<This>;
    getLogLevelManager<M extends ILogLevelManager = ILogLevelManager>(): M;
    getConfig(): {
        prefix?: string;
        enabled?: boolean;
        consoleDebug?: boolean;
        transport: LogLayerTransport | Array<LogLayerTransport>;
        plugins?: Array<LogLayerPlugin>;
        errorSerializer?: (err: any) => Record<string, any> | string;
        errorFieldName?: string;
        copyMsgOnOnlyError?: boolean;
        errorFieldInMetadata?: boolean;
        contextFieldName?: string;
        metadataFieldName?: string;
        muteContext?: boolean;
        muteMetadata?: boolean;
        groups?: LogGroupsConfig;
        activeGroups?: string[] | null;
        ungroupedBehavior?: "all" | "none" | string[];
    };
    raw<R extends RawLogEntry>(rawEntry: R): LogReturnType<ContainsAsyncLazy<NonNullable<R["metadata"]>>>;
}
```

`import { Logger } from '@knit-framework/core/logger'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `info` | `{ (strings: TemplateStringsArray, ...values: any[]): void; (...messages: MessageDataType[]): void; }` |  | Sends a log message to the logging library under an info log level. Supports tagged template syntax: ```typescript log.info`User ${userId} logged in`; ``` |
| `warn` | `{ (strings: TemplateStringsArray, ...values: any[]): void; (...messages: MessageDataType[]): void; }` |  | Sends a log message to the logging library under the warn log level. Supports tagged template syntax: ```typescript log.warn`Request ${requestId} timed out`; ``` |
| `error` | `{ (strings: TemplateStringsArray, ...values: any[]): void; (...messages: MessageDataType[]): void; }` |  | Sends a log message to the logging library under the error log level. Supports tagged template syntax: ```typescript log.error`Failed to process ${taskId}`; ``` |
| `debug` | `{ (strings: TemplateStringsArray, ...values: any[]): void; (...messages: MessageDataType[]): void; }` |  | Sends a log message to the logging library under the debug log level. Supports tagged template syntax: ```typescript log.debug`Cache hit for ${cacheKey}`; ``` |
| `trace` | `{ (strings: TemplateStringsArray, ...values: any[]): void; (...messages: MessageDataType[]): void; }` |  | Sends a log message to the logging library under the trace log level. Supports tagged template syntax: ```typescript log.trace`Entering ${functionName}`; ``` |
| `fatal` | `{ (strings: TemplateStringsArray, ...values: any[]): void; (...messages: MessageDataType[]): void; }` |  | Sends a log message to the logging library under the fatal log level. Supports tagged template syntax: ```typescript log.fatal`System crash: ${reason}`; ``` |
| `withMetadata` | `<M extends LogLayerMetadata>(metadata?: M) => ILogBuilder<any, ContainsAsyncLazy<NonNullable<M>>>` |  | Specifies metadata to include with the log message. If the metadata contains async lazy values, the builder's log methods will return `Promise<void>`. |
| `withError` | `(error: any) => ILogBuilder<any, false>` |  | Specifies an Error to include with the log message |
| `enableLogging` | `{ (): ILogLayer<This>; (): ILogLayer<This>; }` |  | Enable sending logs to the logging library. |
| `disableLogging` | `{ (): ILogLayer<This>; (): ILogLayer<This>; }` |  | All logging inputs are dropped and stops sending logs to the logging library. |
| `withPrefix` | `(string: string) => ILogLayer<This>` |  | Calls child() and sets the prefix to be included with every log message. |
| `withGroup` | `(group: string | string[]) => ILogLayer<This>` |  | Creates a child logger with the specified group(s) persistently assigned. All logs from the child will be tagged with these groups. |
| `addGroup` | `(name: string, config: LogGroupConfig) => ILogLayer<This>` |  | Adds a new group definition at runtime. |
| `removeGroup` | `(name: string) => ILogLayer<This>` |  | Removes a group definition at runtime. |
| `enableGroup` | `(name: string) => ILogLayer<This>` |  | Enables a group by name (sets enabled: true). |
| `disableGroup` | `(name: string) => ILogLayer<This>` |  | Disables a group by name (sets enabled: false). Logs tagged with a disabled group will not be routed through that group. |
| `setGroupLevel` | `(name: string, level: LogLevelType) => ILogLayer<This>` |  | Sets the minimum log level for a group at runtime. |
| `setActiveGroups` | `(groups: string[] | null) => ILogLayer<This>` |  | Sets which groups are active. Only active groups will route logs. Pass null to clear the filter (all groups active). |
| `getGroups` | `() => LogGroupsConfig` |  | Returns a snapshot of all group configurations. |
| `withContext` | `(context?: LogLayerContext) => ILogLayer<This>` |  | Appends context data which will be included with every log entry. Passing in an empty value / object will *not* clear the context. To clear the context, use {@link clearContext}. |
| `clearContext` | `(keys?: string | string[]) => ILogLayer<This>` |  | Clears the context data. If keys are provided, only those keys will be removed. If no keys are provided, all context data will be cleared. |
| `errorOnly` | `(error: any, opts?: ErrorOnlyOpts) => void` |  | Logs only the error object without a log message |
| `metadataOnly` | `<M extends LogLayerMetadata>(metadata?: M, logLevel?: LogLevelType) => LogReturnType<ContainsAsyncLazy<NonNullable<M>>>` |  | Logs only metadata without a log message. Returns a Promise when async lazy values are present in metadata. |
| `getContext` | `(options?: { raw?: boolean; }) => LogLayerContext` |  | Returns the context used. By default, lazy values are resolved before returning. Pass `{ raw: true }` to return the raw lazy wrappers without resolving them. Async lazy values in context are not supported and will be replaced with `"[LazyEvalError]"`. |
| `child` | `() => ILogLayer<This>` |  | Creates a new instance of LogLayer but with the initialization configuration and context data copied over. The copied context data is a *shallow copy*. |
| `muteContext` | `() => ILogLayer<This>` |  | Disables inclusion of context data in the print |
| `unMuteContext` | `() => ILogLayer<This>` |  | Enables inclusion of context data in the print |
| `muteMetadata` | `() => ILogLayer<This>` |  | Disables inclusion of metadata data in the print |
| `unMuteMetadata` | `() => ILogLayer<This>` |  | Enables inclusion of metadata data in the print |
| `enableIndividualLevel` | `(logLevel: LogLevelType) => ILogLayer<This>` |  | Enables a specific log level |
| `disableIndividualLevel` | `(logLevel: LogLevelType) => ILogLayer<This>` |  | Disables a specific log level |
| `setLevel` | `(logLevel: LogLevelType) => ILogLayer<This>` |  | Sets the minimum log level to be used by the logger. Only messages with this level or higher severity will be logged. For example, if you setLevel(LogLevel.warn), this will: Enable: - warn - error - fatal Disable: - info - debug - trace |
| `isLevelEnabled` | `(logLevel: LogLevelType) => boolean` |  | Checks if a specific log level is enabled |
| `getLoggerInstance` | `<Library>(id: string) => Library | undefined` |  | Returns a logger instance for a specific transport |
| `withFreshTransports` | `(transports: LogLayerTransport | Array<LogLayerTransport>) => ILogLayer<This>` |  | Replaces all existing transports with new ones while preserving other logger configuration. Transport changes only affect the current logger instance. Child loggers created before the change will retain their original transports, and parent loggers are not affected when a child modifies its transports. |
| `addTransport` | `(transports: LogLayerTransport | Array<LogLayerTransport>) => ILogLayer<This>` |  | Adds one or more transports to the existing transports. If a transport with the same ID already exists, it will be replaced. Transport changes only affect the current logger instance. Child loggers created before the change will retain their original transports, and parent loggers are not affected when a child modifies its transports. |
| `removeTransport` | `(id: string) => boolean` |  | Removes a transport by its ID. Transport changes only affect the current logger instance. Child loggers created before the change will retain their original transports, and parent loggers are not affected when a child modifies its transports. |
| `withFreshPlugins` | `(plugins: Array<LogLayerPlugin>) => ILogLayer<This>` |  | Replaces all existing plugins with new ones. When used with child loggers, it only affects the current logger instance and does not modify the parent's plugins. |
| `withContextManager` | `(manager: IContextManager) => ILogLayer<This>` |  | Sets the context manager to use for managing context data. |
| `getContextManager` | `<M extends IContextManager = IContextManager>() => M` |  | Gets the context manager used by the logger. |
| `withLogLevelManager` | `(manager: ILogLevelManager) => ILogLayer<This>` |  | Sets the log level manager to use for managing log levels. |
| `getLogLevelManager` | `<M extends ILogLevelManager = ILogLevelManager>() => M` |  | Gets the log level manager used by the logger. |
| `getConfig` | `() => { prefix?: string; enabled?: boolean; consoleDebug?: boolean; transport: LogLayerTransport | Array<LogLayerTransport>; plugins?: Array<LogLayerPlugin>; errorSerializer?: (err: any) => Record<string, any> | string; errorFieldName?: string; copyMsgOnOnlyError?: boolean; errorFieldInMetadata?: boolean; contextFieldName?: string; metadataFieldName?: string; muteContext?: boolean; muteMetadata?: boolean; groups?: LogGroupsConfig; activeGroups?: string[] | null; ungroupedBehavior?: "all" | "none" | string[]; }` |  | Returns the configuration object used to initialize the logger. |
| `raw` | `<R extends RawLogEntry>(rawEntry: R) => LogReturnType<ContainsAsyncLazy<NonNullable<R["metadata"]>>>` |  | Logs a raw log entry with complete control over all log parameters. This method allows you to bypass the normal LogLayer API and directly specify all aspects of a log entry including log level, messages, metadata, and error. It's useful for scenarios where you need to log structured data that doesn't fit the standard LogLayer patterns, or when integrating with external logging systems that provide pre-formatted log entries. The raw entry will still go through all LogLayer processing. Returns a Promise when async lazy values are present in the entry's metadata. |

[Source](https://github.com/3ig/knit/blob/main/node_modules/.pnpm/@loglayer+shared@4.4.0/node_modules/@loglayer/shared/dist/index.d.ts#L863)

### LoggerSettings

What `createLogger()` and `configureLogger()` take.

```ts
interface LoggerSettings {
    level: LogLevelName;
    format: LogFormat;
    redact?: readonly string[];
}
```

`import { LoggerSettings } from '@knit-framework/core/logger'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `level` | `LogLevelName` |  | Lowest level logged. `loggerSettingsFrom()` defaults it to `debug` in development and `info` in production. |
| `format` | `LogFormat` |  | Output format. `loggerSettingsFrom()` defaults it to `pretty` in development and `json` in production. |
| `redact?` | `readonly string[]` |  | Extra redaction paths (fast-redact syntax), on top of `DEFAULT_REDACT_PATHS`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L24)

### loggerSettingsFrom

Settings from `runtimeConfig.knit.log` (or env), with dev/prod defaults.

```ts
function loggerSettingsFrom(config: {
    level?: string | undefined;
    format?: string | undefined;
    redact?: string | readonly string[] | undefined;
} | undefined, dev: boolean): LoggerSettings;
```

`import { loggerSettingsFrom } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L75)

### LogLevelName

A log level: `trace`, `debug`, `info`, `warn`, `error` or `fatal`.

```ts
type LogLevelName = (typeof LOG_LEVELS)[number];
```

`import { LogLevelName } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L19)

### usePrettyTransport

Registers the transport used for the `pretty` format (`prettyTransport` from `./pretty`). Until
one is registered, `pretty` falls back to JSON lines.

```ts
function usePrettyTransport(factory: () => LogLayerTransport): void;
```

`import { usePrettyTransport } from '@knit-framework/core/logger'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/logger/index.ts#L48)

## `@knit-framework/core/telemetry`

### currentTraceCarrier

The current trace context as W3C headers (to store with a queued task), or `undefined`.

```ts
function currentTraceCarrier(): TraceCarrier | undefined;
```

`import { currentTraceCarrier } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L246)

### currentTraceIds

The ids of the current span, for log lines.

```ts
function currentTraceIds(): {
    traceId: string;
    spanId: string;
} | undefined;
```

`import { currentTraceIds } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L253)

### setupTelemetry

Turns tracing on in this process. Imports `@opentelemetry/api` (and, when nothing registered a
tracer provider yet, the Node SDK with the OTLP trace exporter); throws `KNIT_E1005` when they
are not installed.

```ts
async function setupTelemetry(options: TelemetryOptions): Promise<void>;
```

`import { setupTelemetry } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L78)

### shutdownTelemetry

Flushes and stops the SDK Knit started (server shutdown).

```ts
async function shutdownTelemetry(): Promise<void>;
```

`import { shutdownTelemetry } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L112)

### SpanAttributes

Span attributes: plain values only.

```ts
type SpanAttributes = Record<string, string | number | boolean | undefined>;
```

`import { SpanAttributes } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L43)

### telemetryEnabled

Whether `setupTelemetry()` has run in this process.

```ts
function telemetryEnabled(): boolean;
```

`import { telemetryEnabled } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L121)

### TelemetryOptions

Options for `setupTelemetry()`.

```ts
interface TelemetryOptions {
    serviceName: string;
    startSdk?: boolean;
}
```

`import { TelemetryOptions } from '@knit-framework/core/telemetry'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `serviceName` | `string` |  | The service name on every span, unless `OTEL_SERVICE_NAME` is set. |
| `startSdk?` | `boolean` | `true` | Start the OpenTelemetry Node SDK with the OTLP exporter when no tracer provider is registered yet. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L63)

### TraceCarrier

W3C trace context, as stored with a queued task (`traceparent`, `tracestate`).

```ts
type TraceCarrier = Record<string, string>;
```

`import { TraceCarrier } from '@knit-framework/core/telemetry'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L46)

### withSpan

Runs `fn` in a span named `name` (a child of the current one), recording an exception and an
error status when it throws. Without telemetry, just runs `fn`.

```ts
function withSpan<T>(name: string, attributes: SpanAttributes, fn: (span: Span | undefined) => T, options: {
    parent?: TraceCarrier | undefined;
    kind?: 'server' | 'client' | 'producer' | 'consumer' | 'internal';
} = {}): T;
```

`import { withSpan } from '@knit-framework/core/telemetry'`

**Example**

```ts
import { withSpan } from '@knit-framework/core/telemetry'

const report = await withSpan('reports.build', { 'report.kind': 'monthly' }, () => buildReport())
```

**Example**

```ts
import { withSpan } from '@knit-framework/core/telemetry'

const report = await withSpan('reports.build', { 'report.kind': 'monthly' }, () => buildReport())
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/telemetry/index.ts#L171)

## See also

- [API reference](index.md)
