import { configureMail, mailSettingsFrom } from '../lib/mail'

/**
 * Auth & email bootstrap:
 * - configures the mailers from `runtimeConfig.mail` (NUXT_MAIL_*)
 * - creates the permissions of every registered admin model once the database is ready
 */
export default defineNitroPlugin(() => {
  configureMail(mailSettingsFrom(useRuntimeConfig().mail))

  usePermissionsSynced().catch((error: unknown) => {
    console.warn('[knit:auth] Could not sync permissions yet:', error instanceof Error ? error.message : error)
  })

})
