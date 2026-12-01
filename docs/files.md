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

- `POST /api/_knit/files` takes multipart field `file` and requires a signed-in user. It checks the size (`NUXT_KNIT_STORAGE_MAX_SIZE`, 10 MiB by default) and the MIME type (`NUXT_KNIT_STORAGE_ALLOWED_TYPES`), and returns `{ files: StoredFile[] }`. The size is counted while the body arrives: a larger `Content-Length` gets **413** before anything is read, and a chunked upload is cut off with 413 as soon as it passes the limit. Every other request body is limited to `NUXT_KNIT_SECURITY_MAX_BODY_SIZE` (1 MiB by default); give your own upload or import endpoints room with `NUXT_KNIT_SECURITY_MAX_BODY_SIZE_EXEMPT=/api/imports/` and limit what they read yourself.
- `GET /api/_knit/files/<key>` serves the file with its stored content type, `nosniff`, a sandboxing CSP, and `attachment` disposition for types that aren't safe to show inline. It's public: anyone with the URL can fetch the file. Keys are UUID paths, so they can't be guessed.
- Storage uses the local filesystem at `apps/web/.data/uploads` by default. Set `NUXT_KNIT_STORAGE_DRIVER=s3` with `NUXT_KNIT_STORAGE_S3_*` for any S3-compatible bucket (AWS, R2, MinIO). On the server, call `useFileStorage()` together with `saveFile` / `readFile` / `deleteFile` from `@knit-framework/core/storage`. `fileUrl(file)` comes from `#knit/files-types`.

## See also

- [Admin](admin.md)
- [Configuration](configuration.md)
