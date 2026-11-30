/**
 * Rendering modes (SSR by default, SPA where you opt out):
 * - layer level: `knit: { spa: true }` in a layer's nuxt.config renders all its pages client-side;
 * - route level: `routeRules: { '/path/**': { ssr: false } }`, or `defineRouteRules({ ssr: false })`
 *   inside a page (Nuxt's inline route rules, enabled here).
 */
import { defineNuxtModule, useLogger } from '@nuxt/kit'
import { discoverSpaRoutes, type KnitLayerOptions } from './rendering'

export default defineNuxtModule({
  meta: { name: '@framework/core/rendering' },
  setup(_options, nuxt) {
    const logger = useLogger('knit:rendering')

    // `defineRouteRules({ ssr: false })` in pages.
    nuxt.options.experimental.inlineRouteRules = true

    const routeRules = (nuxt.options.routeRules ??= {})
    for (const { layer, patterns } of discoverSpaRoutes(nuxt.options._layers)) {
      for (const pattern of patterns) {
        // An explicit app-level rule for the same pattern wins (it may re-enable SSR).
        routeRules[pattern] = { ssr: false, ...routeRules[pattern] }
      }
      logger.info(`Layer "${layer}" renders as a SPA: ${patterns.join(', ') || '(no pages yet)'}`)
    }
  },
})

declare module '@nuxt/schema' {
  interface NuxtConfig {
    /** Knit layer options (see docs/rendering.md). */
    knit?: KnitLayerOptions
  }
  interface NuxtOptions {
    knit?: KnitLayerOptions
  }
}
