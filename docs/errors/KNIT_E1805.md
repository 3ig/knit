# KNIT_E1805: A byte range is outside the file

`openFile(storage, key, { start, end })` was asked for bytes the file doesn't have.

## What you see

```text
Byte range 2048-4095 is outside 2026/12/3f2a…/take.wav (1024 bytes) (KNIT_E1805: https://3ig.github.io/knit/docs/errors/KNIT_E1805)
```

## Why

`start` must be at least 0 and smaller than the file's size, and `end` must not be smaller than `start`. An `end` past the last byte is fine: it is cut to the file. Knit's own file route never asks for such a range, because it answers 416 first; this comes from code of yours that calls `openFile()`.

## How to fix it

Check the range against the size before opening the file. `readFileMeta()` gives the size without reading the bytes:

```ts
import { openFile, readFileMeta } from '@knit-framework/core/storage'

const meta = await readFileMeta(useFileStorage(), key)
if (!meta || start >= meta.size) throw createError({ statusCode: 416 })
const opened = await openFile(useFileStorage(), key, { start, end: Math.min(end, meta.size - 1) })
```

## See also

- [Files & uploads](../files.md)
- [All error codes](index.md)
