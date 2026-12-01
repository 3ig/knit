export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  const guides = await listGuides()
  const paths = ['/', '/docs', ...guides.map(guide => `/docs/${guide.slug}`), '/changelog']
  const urls = paths.map(path => `  <url><loc>${siteUrl()}${path === '/' ? '/' : path}</loc></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
})
