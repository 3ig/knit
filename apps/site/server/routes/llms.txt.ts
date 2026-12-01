// The repository's llms.txt, with links pointing at this site (guides as raw Markdown) and GitHub.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  const text = await readRepoMarkdown('llms.txt')
  return `${text.trimEnd()}\n- [All guides in one file](${siteUrl()}/llms-full.txt)\n`
})
