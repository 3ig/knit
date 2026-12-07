# Files & uploads

File fields (`fileColumn`), uploads, storage on disk or S3, and the admin upload widget.

```ts
// schema: a FileField (the admin shows an upload widget for it automatically)
import { fileColumn } from '@knit-framework/core/fields'
export const doc = pgTable('docs_doc', { id: serial('id').primaryKey(), attachment: fileColumn('attachment') })
// stores { key, name, size, type } as jsonb
```

```vue
<KnitFileInput v-model="form.attachment" accept="image/*,application/pdf" />
```

`<KnitFileInput>` shows the upload as it happens: the file's name, how much is sent, the speed, the time left, and a button to cancel. A file the server would refuse (larger than `NUXT_KNIT_STORAGE_MAX_SIZE`, or a type not in `NUXT_KNIT_STORAGE_ALLOWED_TYPES`) is refused right away, before anything is sent; the drop zone says how large a file may be. A failed upload can be tried again with one click. A stored image shows a thumbnail, audio and video a player. Leaving the page during an upload asks first.

For an upload UI of your own, `useUpload()` gives you the same pieces:

```ts
const { upload, cancel, check, progress, uploading } = useUpload()

const refused = await check(file) // { reason: 'size', max } | { reason: 'type', type } | null
const [stored] = await upload(file) // resolves with the StoredFile(s); cancel() rejects with UploadCancelledError
// progress.value: { loaded, total, percent, bytesPerSecond, secondsLeft, phase: 'sending' | 'processing' }
```

The limits come from `GET /api/_knit/files/_limits` (`{ maxSize, allowedTypes }`), which is public.

- `POST /api/_knit/files` takes multipart field `file` and requires a signed-in user. It checks the size (`NUXT_KNIT_STORAGE_MAX_SIZE`, 10 MiB by default) and the MIME type (`NUXT_KNIT_STORAGE_ALLOWED_TYPES`), and returns `{ files: StoredFile[] }`, in upload order (one request can carry several files). The body is parsed as it arrives and each file is streamed straight to storage, so the server's memory use stays flat whatever the file's size. A request refused part-way (too large, a type that isn't allowed) leaves nothing in storage, including the files of its earlier parts. The size is counted while the body arrives: a larger `Content-Length` gets **413** before anything is read, and a chunked upload is cut off with 413 as soon as it passes the limit. Every other request body is limited to `NUXT_KNIT_SECURITY_MAX_BODY_SIZE` (1 MiB by default); give your own upload or import endpoints room with `NUXT_KNIT_SECURITY_MAX_BODY_SIZE_EXEMPT=/api/imports/` and limit what they read yourself.
- `GET /api/_knit/files/<key>` serves the file with its stored content type, `nosniff`, a sandboxing CSP, and `attachment` disposition for types that aren't safe to show inline. It's public: anyone with the URL can fetch the file. Keys are UUID paths, so they can't be guessed.
- The bytes are streamed from storage, and the route answers `Range` requests (`Accept-Ranges: bytes`): `bytes=0-1023`, `bytes=1024-` and `bytes=-4` get **206** with `Content-Range`, a range past the end gets **416**, and a malformed or multi-range header gets the whole file. So `<audio>` and `<video>` can seek in uploaded media. If your app added its own media route to get seeking, you can drop it and use `fileUrl(file)`.
- Storage uses the local filesystem at `apps/web/.data/uploads` by default. Set `NUXT_KNIT_STORAGE_DRIVER=s3` with `NUXT_KNIT_STORAGE_S3_*` for any S3-compatible bucket (AWS, R2, MinIO). On the server, call `useFileStorage()` together with the functions in `@knit-framework/core/storage`. `fileUrl(file)` comes from `#knit/files-types`.

## Storing and reading files on the server

`saveFile` and `readFile` take and return the whole file as a `Uint8Array`, which is fine for small files. For anything large, use the streaming versions: they work with both drivers and never hold the file in memory.

```ts
import { openFile, readFileMeta, saveFileStream } from '@knit-framework/core/storage'

// Write from a web ReadableStream or any AsyncIterable<Uint8Array>. The size is counted while writing.
const file = await saveFileStream(useFileStorage(), {
  stream: response.body!,
  name: 'export.csv',
  type: 'text/csv',
  uploadedBy: session.user.id,
})

// The size and type, without reading the bytes.
const meta = await readFileMeta(useFileStorage(), file.key)

// Read as a stream, whole or a byte range (inclusive offsets, as HTTP counts them).
const opened = await openFile(useFileStorage(), file.key, { start: 0, end: 1023 })
if (opened) return sendStream(event, opened.stream)
```

If the stream fails part-way, `saveFileStream` leaves nothing behind: with `fs` the bytes go to a temporary file that is renamed into place, and with `s3` a file larger than 8 MiB is sent as a multipart upload, which is aborted on failure. `deleteFile(storage, key)` removes a file and its metadata.

## See also

- [Admin](admin.md)
- [Configuration](configuration.md)
