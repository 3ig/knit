/** Demo for the messages framework: queues a flash message, shown as a toast on the next page load. */
export default defineEventHandler((event) => {
  flash(event, { type: 'success', title: 'Saved', description: `Flashed by the server at ${new Date().toLocaleTimeString('en-US')}` })
  return { ok: true }
})
