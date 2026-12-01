# Files and storage

File columns, uploads and storage drivers. For concepts and examples, read the [guide](../files.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/storage`

### createFileStorage

Opens an unstorage instance for the given settings. Inside the server, use `useFileStorage()`,
which does this once with the project's settings.

```ts
function createFileStorage(settings: StorageSettings): Storage;
```

`import { createFileStorage } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L36)

### deleteFile

Deletes a stored file and its metadata. Missing files are ignored.

```ts
async function deleteFile(storage: Storage, key: string): Promise<void>;
```

`import { deleteFile } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L126)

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

`type/*` wildcards are supported; an empty list allows everything.

```ts
function isAllowedType(type: string, allowed: readonly string[]): boolean;
```

`import { isAllowedType } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L63)

### isValidFileKey

Validates a key taken from a URL (no traversal, no metadata access).

```ts
function isValidFileKey(key: string): boolean;
```

`import { isValidFileKey } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L58)

### readFile

Reads a stored file (bytes + metadata), or null if it doesn't exist.

```ts
async function readFile(storage: Storage, key: string): Promise<{
    file: StoredFile;
    data: Uint8Array;
} | null>;
```

`import { readFile } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L116)

### readFileMeta

Reads a stored file's metadata (no bytes), or `null` if it doesn't exist.

```ts
async function readFileMeta(storage: Storage, key: string): Promise<StoredFile | null>;
```

`import { readFileMeta } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L108)

### safeFileName

Keeps letters, digits, `.`, `-` and `_`; never empty, never a dotfile.

```ts
function safeFileName(name: string): string;
```

`import { safeFileName } from '@knit-framework/core/storage'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L51)

### saveFile

Stores the bytes plus a metadata sidecar; returns what a `fileColumn` should hold. The key is
`<year>/<month>/<uuid>/<safe name>`, so names never collide.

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L89)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/storage/index.ts#L14)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L50)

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

### fileUrl

Public URL for a stored file (or key).

```ts
function fileUrl(file: StoredFile | string): string;
```

`import { fileUrl } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L33)

### FileWidget

The admin widget type for file columns: `'file'`.

```ts
type FileWidget = typeof FILE_WIDGET;
```

`import { FileWidget } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L21)

### isFileColumn

True when `column` was built by `fileColumn()`.

```ts
function isFileColumn(column: unknown): boolean;
```

`import { isFileColumn } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L53)

### isStoredFile

True when `value` has the shape of a `StoredFile`.

```ts
function isStoredFile(value: unknown): value is StoredFile;
```

`import { isStoredFile } from '@knit-framework/core/files-types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L39)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/files.ts#L27)

## See also

- [API reference](index.md)
