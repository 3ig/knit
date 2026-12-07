/**
 * HTTP `Range` requests for one byte range (RFC 9110 §14). Framework-agnostic.
 * @internal
 */
import type { ByteRange } from './streams'

/**
 * Reads a `Range` header against a file of `size` bytes:
 * a `ByteRange` to send with 206, `'unsatisfiable'` for 416, or `null` to send the whole file
 * (no header, a malformed one, another unit, or several ranges, which are not supported).
 */
export function parseRange(header: string | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header) return null
  const match = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header)
  if (!match) return null
  const [, first = '', last = ''] = match
  if (!first && !last) return null
  if (!first) {
    // bytes=-n: the last n bytes.
    const suffix = Number(last)
    if (suffix === 0 || size === 0) return 'unsatisfiable'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(first)
  const end = last ? Number(last) : Number.MAX_SAFE_INTEGER
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return null
  if (start >= size) return 'unsatisfiable'
  return { start, end: Math.min(end, size - 1) }
}
