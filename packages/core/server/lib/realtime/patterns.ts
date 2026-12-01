/**
 * Channel name patterns, with routing-style parameters.
 *
 *   'site'                  exactly `site`
 *   'post:*'                `post:` + one segment (`post:1`, not `post:1:x`)
 *   'comments:post:{id}'    `comments:post:<id>`, with `params.id` set
 *
 * Segments are separated by `:`. `*` and `{name}` each match one whole, non-empty segment.
 */
import { isValidChannelName } from '../../../shared/realtime'
import { KnitError } from '../../../shared/errors'

/** A compiled channel pattern, as `ChannelDefinition.pattern` holds it. */
export interface ChannelPattern {
  /** The pattern as declared, e.g. `comments:post:{id}`. */
  readonly source: string
  /** True when the pattern has no wildcard or parameter. */
  readonly exact: boolean
  /** Number of literal segments; more literal = more specific. */
  readonly specificity: number
  /** Names of the `{name}` segments, in order. */
  readonly paramNames: readonly string[]
  /** Parameters when `name` matches, else `null`. */
  match(name: string): Record<string, string> | null
}

const PARAM_RE = /^\{([A-Za-z_]\w*)\}$/
const LITERAL_RE = /^[\w\-.@]+$/

/** Thrown (`KNIT_E1601`) by `defineChannel()` for an invalid pattern. */
export class ChannelPatternError extends KnitError {
  constructor(source: string, reason: string) {
    super('KNIT_E1601', `[knit:realtime] Invalid channel pattern "${source}": ${reason}`)
    this.name = 'ChannelPatternError'
  }
}

/**
 * Compiles a pattern such as `comments:post:{id}` into a matcher. `defineChannel()` calls it.
 * @internal
 */
export function compileChannelPattern(source: string): ChannelPattern {
  if (!source || source.length > 200) throw new ChannelPatternError(source, 'use 1–200 characters.')
  const segments = source.split(':')
  const names: string[] = []
  const parts: (string | { param: string | null })[] = []
  for (const segment of segments) {
    const param = PARAM_RE.exec(segment)
    if (param) {
      if (names.includes(param[1]!)) throw new ChannelPatternError(source, `parameter "${param[1]}" appears twice.`)
      names.push(param[1]!)
      parts.push({ param: param[1]! })
    }
    else if (segment === '*') {
      parts.push({ param: null })
    }
    else if (LITERAL_RE.test(segment)) {
      parts.push(segment)
    }
    else {
      throw new ChannelPatternError(source, `segment "${segment}" must be a literal, "*" or "{name}".`)
    }
  }
  const literalCount = parts.filter(p => typeof p === 'string').length
  return {
    source,
    exact: literalCount === parts.length,
    specificity: literalCount,
    paramNames: names,
    match(name) {
      if (!isValidChannelName(name)) return null
      const actual = name.split(':')
      if (actual.length !== parts.length) return null
      const params: Record<string, string> = {}
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!
        const value = actual[i]!
        if (typeof part === 'string') {
          if (part !== value) return null
        }
        else if (part.param) {
          params[part.param] = value
        }
      }
      return params
    },
  }
}
