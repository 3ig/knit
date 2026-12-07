# Files and storage

File columns, uploads and storage drivers. For concepts and examples, read the [guide](../files.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/storage`

### ByteRange

An inclusive byte range, as HTTP and `fs.createReadStream` count it.

```ts
interface ByteRange {
    start: number;
    end: number;
}
```

`import { ByteRange } from '@knit-framework/core/storage'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `start` | `number` |  | The first byte, counted from 0. |
| `end` | `number` |  | The last byte (inclusive). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/streams.ts#L18)

### ByteSource

A stream of bytes, as the storage functions accept it.

```ts
type ByteSource = ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;
```

`import { ByteSource } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/streams.ts#L26)

### createFileStorage

Opens an unstorage instance for the given settings. Inside the server, use `useFileStorage()`,
which does this once with the project's settings.

```ts
function createFileStorage(settings: StorageSettings): Storage;
```

`import { createFileStorage } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L38)

### deleteFile

Deletes a stored file and its metadata. Missing files are ignored.

```ts
async function deleteFile(storage: Storage, key: string): Promise<void>;
```

`import { deleteFile } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L188)

### fileColumn

Drizzle column holding a stored file's metadata (jsonb): `avatar: fileColumn('avatar')`.
The admin shows an upload widget for it.

```ts
function fileColumn(name: string);
```

`import { fileColumn } from '@knit-framework/core/storage'`

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | `string` | The database column name. |

**Example**

```ts
import { fileColumn } from '@knit-framework/core/fields'

export const doc = pgTable('docs_doc', {
  id: serial('id').primaryKey(),
  attachment: fileColumn('attachment'),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/column.ts#L20)

### isAllowedType

True when `type` is in `allowed`. `type/*` wildcards are supported; an empty list allows everything.

```ts
function isAllowedType(type: string, allowed: readonly string[]): boolean;
```

`import { isAllowedType } from '@knit-framework/core/storage'`

**Example**

```ts
isAllowedType('image/png', ['image/*', 'application/pdf']) // true
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L41)

### isValidFileKey

Validates a key taken from a URL (no traversal, no metadata access).

```ts
function isValidFileKey(key: string): boolean;
```

`import { isValidFileKey } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L61)

### openFile

> **Experimental.** May change in a minor release; the changelog says when it does.

Opens a stored file for reading as a stream, all of it or only `range` (inclusive byte offsets,
as HTTP counts them; `end` is clamped to the file). Returns `null` if the file doesn't exist.
The size is in `file.size`; `readFileMeta()` gives it without opening the bytes.

```ts
async function openFile(storage: Storage, key: string, range?: ByteRange): Promise<{
    file: StoredFile;
    stream: ReadableStream<Uint8Array>;
} | null>;
```

`import { openFile } from '@knit-framework/core/storage'`

**Example**

```ts
const opened = await openFile(useFileStorage(), key, { start: 0, end: 1023 })
if (opened) return sendStream(event, opened.stream)
```

**Example**

```ts
const opened = await openFile(useFileStorage(), key, { start: 0, end: 1023 })
if (opened) return sendStream(event, opened.stream)
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L162)

### readFile

Reads a stored file (bytes + metadata), or null if it doesn't exist. For large files, use `openFile()`.

```ts
async function readFile(storage: Storage, key: string): Promise<{
    file: StoredFile;
    data: Uint8Array;
} | null>;
```

`import { readFile } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L178)

### readFileMeta

Reads a stored file's metadata (no bytes), or `null` if it doesn't exist.

```ts
async function readFileMeta(storage: Storage, key: string): Promise<StoredFile | null>;
```

`import { readFileMeta } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L146)

### safeFileName

Keeps letters, digits, `.`, `-` and `_`; never empty, never a dotfile.

```ts
function safeFileName(name: string): string;
```

`import { safeFileName } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L54)

### saveFile

Stores the bytes plus a metadata sidecar; returns what a `fileColumn` should hold. The key is
`<year>/<month>/<uuid>/<safe name>`, so names never collide. For large files, `saveFileStream()`
writes without holding the file in memory.

```ts
async function saveFile(storage: Storage, input: {
    data: Uint8Array;
    name: string;
    type: string;
    uploadedBy?: string | null;
}): Promise<StoredFile>;
```

`import { saveFile } from '@knit-framework/core/storage'`

**Example**

```ts
const file = await saveFile(useFileStorage(), {
  data: new Uint8Array(await blob.arrayBuffer()),
  name: 'report.pdf',
  type: 'application/pdf',
  uploadedBy: session.user.id,
})
await useModel(doc).update(id, { attachment: file })
```

**Example**

```ts
const file = await saveFile(useFileStorage(), {
  data: new Uint8Array(await blob.arrayBuffer()),
  name: 'report.pdf',
  type: 'application/pdf',
  uploadedBy: session.user.id,
})
await useModel(doc).update(id, { attachment: file })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L100)

### saveFileStream

> **Experimental.** May change in a minor release; the changelog says when it does.

Stores a file from a stream, without holding it in memory: like `saveFile()`, with the size
counted while writing. With the `fs` driver the bytes go to a temporary file that is renamed
into place; with `s3`, larger files use a multipart upload. If the stream fails (or a caller's
limit throws from it), nothing is left in storage: no partial file and no metadata.

```ts
async function saveFileStream(storage: Storage, input: {
    stream: ByteSource;
    name: string;
    type: string;
    uploadedBy?: string | null;
}): Promise<StoredFile>;
```

`import { saveFileStream } from '@knit-framework/core/storage'`

**Example**

```ts
const file = await saveFileStream(useFileStorage(), {
  stream: response.body!,
  name: 'export.csv',
  type: 'text/csv',
})
```

**Example**

```ts
const file = await saveFileStream(useFileStorage(), {
  stream: response.body!,
  name: 'export.csv',
  type: 'text/csv',
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L125)

### StorageSettings

File storage settings (`NUXT_KNIT_STORAGE_*`), as `createFileStorage()` takes them.

```ts
interface StorageSettings {
    driver: 'fs' | 's3';
    dir: string;
    s3: {
        endpoint: string;
        region: string;
        bucket: string;
        accessKeyId: string;
        secretAccessKey: string;
    };
}
```

`import { StorageSettings } from '@knit-framework/core/storage'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `driver` | `'fs' | 's3'` | `'fs'` | `fs` (a local folder) or `s3` (any S3-compatible service). |
| `dir` | `string` |  | fs directory. |
| `s3` | `{ endpoint: string region: string bucket: string accessKeyId: string secretAccessKey: string }` |  | Connection details for the `s3` driver; all five are required with it. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L16)

### StoredFile

What a `fileColumn()` stores (jsonb): enough to serve and describe the file.

```ts
interface StoredFile {
    key: string;
    name: string;
    size: number;
    type: string;
}
```

`import { StoredFile } from '@knit-framework/core/storage'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` |  | Storage key, e.g. `2026/11/3f2a…/report.pdf`. |
| `name` | `string` |  | Original file name. |
| `size` | `number` |  | Size in bytes. |
| `type` | `string` |  | MIME type. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L7)

## `@knit-framework/core/fields`

### fileColumn

Drizzle column holding a stored file's metadata (jsonb): `avatar: fileColumn('avatar')`.
The admin shows an upload widget for it.

```ts
function fileColumn(name: string);
```

`import { fileColumn } from '@knit-framework/core/fields'`

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | `string` | The database column name. |

**Example**

```ts
import { fileColumn } from '@knit-framework/core/fields'

export const doc = pgTable('docs_doc', {
  id: serial('id').primaryKey(),
  attachment: fileColumn('attachment'),
})
```

**Example**

```ts
import { fileColumn } from '@knit-framework/core/fields'

export const doc = pgTable('docs_doc', {
  id: serial('id').primaryKey(),
  attachment: fileColumn('attachment'),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/column.ts#L20)

## `@knit-framework/core/files-types`

### FILE_COLUMN_MARK

Marks a column built by `fileColumn()` so the admin can infer the file widget.
Stored on the column's config object (which drizzle shares between builder and column);
`Symbol.for` keeps it working across duplicated module instances.

```ts
const FILE_COLUMN_MARK: typeof FILE_COLUMN_MARK
```

`import { FILE_COLUMN_MARK } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L74)

### FILE_WIDGET

Admin widget type for file columns (inferred automatically for `fileColumn()`).

```ts
const FILE_WIDGET: "file"
```

`import { FILE_WIDGET } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L19)

### FILES_ENDPOINT

Base URL that uploads are posted to and served from.

```ts
const FILES_ENDPOINT: "/api/_knit/files"
```

`import { FILES_ENDPOINT } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L24)

### FILES_LIMITS_ENDPOINT

Where the upload limits are published (`GET`, public): `UploadLimits`.

```ts
const FILES_LIMITS_ENDPOINT: "/api/_knit/files/_limits"
```

`import { FILES_LIMITS_ENDPOINT } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L27)

### fileUrl

Public URL for a stored file (or key).

```ts
function fileUrl(file: StoredFile | string): string;
```

`import { fileUrl } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L57)

### FileWidget

The admin widget type for file columns: `'file'`.

```ts
type FileWidget = typeof FILE_WIDGET;
```

`import { FileWidget } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L21)

### isAllowedType

True when `type` is in `allowed`. `type/*` wildcards are supported; an empty list allows everything.

```ts
function isAllowedType(type: string, allowed: readonly string[]): boolean;
```

`import { isAllowedType } from '@knit-framework/core/files-types'`

**Example**

```ts
isAllowedType('image/png', ['image/*', 'application/pdf']) // true
```

**Example**

```ts
isAllowedType('image/png', ['image/*', 'application/pdf']) // true
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L41)

### isFileColumn

True when `column` was built by `fileColumn()`.

```ts
function isFileColumn(column: unknown): boolean;
```

`import { isFileColumn } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L77)

### isStoredFile

True when `value` has the shape of a `StoredFile`.

```ts
function isStoredFile(value: unknown): value is StoredFile;
```

`import { isStoredFile } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L63)

### StoredFile

What a `fileColumn()` stores (jsonb): enough to serve and describe the file.

```ts
interface StoredFile {
    key: string;
    name: string;
    size: number;
    type: string;
}
```

`import { StoredFile } from '@knit-framework/core/files-types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` |  | Storage key, e.g. `2026/11/3f2a…/report.pdf`. |
| `name` | `string` |  | Original file name. |
| `size` | `number` |  | Size in bytes. |
| `type` | `string` |  | MIME type. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L7)

### UploadLimits

The upload limits of this server, as `GET FILES_LIMITS_ENDPOINT` returns them.

```ts
interface UploadLimits {
    maxSize: number;
    allowedTypes: string[];
}
```

`import { UploadLimits } from '@knit-framework/core/files-types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `maxSize` | `number` |  | Largest upload, in bytes (`NUXT_KNIT_STORAGE_MAX_SIZE`). |
| `allowedTypes` | `string[]` |  | Accepted MIME types; `type/*` wildcards; empty: everything (`NUXT_KNIT_STORAGE_ALLOWED_TYPES`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L30)

### UploadResponse

The JSON body a `POST` to `FILES_ENDPOINT` returns.

```ts
interface UploadResponse {
    files: StoredFile[];
}
```

`import { UploadResponse } from '@knit-framework/core/files-types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `files` | `StoredFile[]` |  | The stored files, in upload order. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L51)

## See also

- [API reference](index.md)
