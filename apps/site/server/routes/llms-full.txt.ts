// Every guide in one Markdown file, in sidebar order.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  const guides = await listGuides()
  const intro = [
    '# Knit',
    '',
    '> The batteries-included full-stack framework for TypeScript. Models, an admin, auth and permissions, REST APIs, background tasks and realtime, in one typed project. Built on Nuxt, for people and coding agents.',
    '',
    `Every guide from ${siteUrl()}/docs, concatenated. Index: ${siteUrl()}/llms.txt`,
  ].join('\n')
  const parts = guides.map(guide => `<!-- ${siteUrl()}/docs/${guide.slug}.md -->\n\n${guide.markdown.trim()}`)
  return `${[intro, ...parts].join('\n\n---\n\n')}\n`
})
