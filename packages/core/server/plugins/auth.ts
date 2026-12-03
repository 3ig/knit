import { configureMail, mailSettingsFrom } from '../lib/mail'

/**
 * Auth & email bootstrap:
 * - configures the mailers from `runtimeConfig.mail` (NUXT_MAIL_*)
 * - creates the permissions of every registered admin model once the database is ready
 */
export default defineNitroPlugin(() => {
  const config = useKnitConfig()
  configureMail({ ...mailSettingsFrom(config.mail), queueSecret: config.betterAuth.secret || undefined })

  usePermissionsSynced().catch((error: unknown) => {
    useLogger('auth').withError(error).warn('Could not sync permissions yet')
  })
})
