# KNIT_E1604: Publishing after the broker closed

Code called `publish` on a realtime broker that had already been closed.

## What you see

```text
The broker is closed.
```

## Why

Each process has one realtime broker. It is closed when the server shuts down, when `closeRealtime()` runs, and when `configureRealtime()` replaces it with a new one. The module-level `publish()` asks for the current broker on every call, so it does not hit this error. It happens when your code keeps a broker object around, from `getBroker()` or `configureRealtime()`, and publishes through it after it was closed or replaced. It can also happen in tests that close realtime in `afterEach` while a publish is still pending, or in work that runs during shutdown.

## How to fix it

Call the module-level `publish()` instead of holding a broker:

```ts [layers/blog/server/tasks/digest.ts]
import { publish } from '@knit-framework/core/realtime'

await publish('site:announcements', 'posted', { title: 'Digest ready' })
```

In tests, wait for pending publishes before you close realtime, and configure a fresh broker for each test that needs one:

```ts [layers/blog/test/realtime.test.ts]
import { closeRealtime, configureRealtime } from '@knit-framework/core/realtime'
import { afterEach, beforeEach } from 'vitest'

beforeEach(async () => { await configureRealtime({ backend: 'memory' }) })
afterEach(() => closeRealtime())
```

## See also

- [Realtime](../realtime.md)
- [Backends and scaling](../realtime.md#backends-and-scaling)
- [All error codes](index.md)
