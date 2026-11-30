/** Every `/api/_admin/*` request requires a signed-in user with the `admin` role. */
export default defineEventHandler(async (event) => {
  if (event.path.startsWith('/api/_admin')) await requireAdmin(event)
})
