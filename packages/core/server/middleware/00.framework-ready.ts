/** Holds requests until startup work (dev auto-migrations) has finished. */
export default defineEventHandler(async () => {
  await useFrameworkReady()
})
