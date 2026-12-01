import { openCacheStorage } from '@knit-framework/core/cache'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { resolve } from 'pathe'
import { loadProjectConfig } from '../platform'

export default defineCommand({
  meta: {
    name: 'clearcache',
    description: 'Empty the configured cache (knit.cache: fs or redis). The memory cache lives in the server process.',
  },
  async run() {
    const { project, config } = await loadProjectConfig()
    const driver = config.knit.cache.driver
    if (driver === 'memory') {
      consola.info('The cache uses the memory driver: it lives inside the server process. Restart the server to clear it.')
      return
    }
    const base = resolve(project.appDir, config.knit.cache.base || '.data/cache')
    const url = config.knit.cache.url
    const storage = await openCacheStorage({ driver, base, url })
    try {
      const keys = await storage.getKeys()
      await storage.clear()
      consola.success(`Cleared ${keys.length} cache entr${keys.length === 1 ? 'y' : 'ies'} (${driver}${driver === 'fs' ? `: ${base}` : ''}).`)
    }
    finally {
      await storage.dispose()
    }
  },
})
