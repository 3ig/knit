/**
 * The site is published once per docs version (apps/site/scripts/build-versions.mjs):
 * `/knit/` is the newest release, `/knit/next/` is `main`, `/knit/v0.4/` the newest 0.4.x, and so on.
 */
export type DocsChannel = 'latest' | 'next' | 'old'

/** One published version, as listed in the switcher and in `versions.json`. */
export interface DocsVersion {
  /** `latest`, `next`, `v0.4`: the version's folder (`latest` is the root). */
  id: string
  /** Shown in the switcher: `0.5.0`, `next`, `0.4.1`. */
  label: string
  channel: DocsChannel
  /** The version's base path, with a trailing slash: `/knit/`, `/knit/next/`, `/knit/v0.4/`. */
  base: string
}

/** The version a build renders: `runtimeConfig.public.docs`. */
export interface DocsVersionInfo {
  channel: DocsChannel
  label: string
  /** The git ref links to repository files point at: `v0.5.0`, or `main` for `next`. */
  ref: string
  /** The latest release's site, no trailing slash: canonical links and the banners point there. */
  latestUrl: string
  /** Base path of the deployment's root (the latest release), where `versions.json` lives. */
  rootBase: string
  /** Every published version, when the build knows them (refreshed from `versions.json` in the browser). */
  versions: DocsVersion[]
}

/** The shape of `versions.json`, written at the root of the deployment (and into each version). */
export interface DocsVersionsFile {
  versions: DocsVersion[]
}

/** The same page (`/docs/models#fields`, no base) in another version. */
export function versionHref(version: Pick<DocsVersion, 'base'>, path: string): string {
  return `${version.base}${path.replace(/^\/+/, '')}`
}
