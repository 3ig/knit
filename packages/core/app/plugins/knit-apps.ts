/**
 * Registers the project's app labels in the browser (on the server the schema and admin barrels
 * do it), so `adminModelAccess()` / `modelPermission()` name permissions like the server does.
 */
import '#knit/apps'

export default defineNuxtPlugin({ name: 'knit:apps' })
