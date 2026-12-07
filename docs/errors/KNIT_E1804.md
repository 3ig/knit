# KNIT_E1804: The storage service refused a request

Knit sent a file to the S3-compatible storage service, or asked for one, and the service answered with an error.

## What you see

```text
S3 PUT https://s3.eu-central-1.amazonaws.com/acme-uploads/2026/12/3f2a…/take.wav?partNumber=2&uploadId=…: 403 Forbidden <Error><Code>AccessDenied</Code>…</Error>
```

An upload answers 500 and nothing of it stays in the bucket: Knit aborts a half-finished multipart upload. A file that could not be read answers 500 instead of its bytes.

## Why

The message has the service's own status and error code. The usual causes:

- **403 `AccessDenied` / `SignatureDoesNotMatch`:** the access key can't write to (or read from) the bucket, or the secret is wrong. Uploads need `s3:PutObject` and, for files over 8 MiB, the multipart permissions (`s3:AbortMultipartUpload`, `s3:ListMultipartUploadParts`); serving needs `s3:GetObject`; deleting needs `s3:DeleteObject`.
- **404 `NoSuchBucket`:** `NUXT_KNIT_STORAGE_S3_BUCKET` or the endpoint is wrong.
- **400 `EntityTooSmall` or `InvalidPart`:** the service doesn't follow S3's multipart rules. Knit sends parts of 8 MiB; check the service supports multipart uploads.
- **5xx:** the service had a problem; try again.

## How to fix it

Check the settings and the key's permissions:

```bash
pnpm manage check --deploy
```

```bash
NUXT_KNIT_STORAGE_DRIVER=s3
NUXT_KNIT_STORAGE_S3_ENDPOINT=https://s3.eu-central-1.amazonaws.com
NUXT_KNIT_STORAGE_S3_REGION=eu-central-1
NUXT_KNIT_STORAGE_S3_BUCKET=acme-uploads
```

Then upload a small file through the admin, and one over 8 MiB, which takes the multipart path.

## See also

- [Files & uploads](../files.md)
- [Configuration: Storage](../configuration.md#storage)
- [All error codes](index.md)
