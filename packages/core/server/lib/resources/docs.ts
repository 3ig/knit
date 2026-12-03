/**
 * A minimal, script-free API reference rendered from the OpenAPI document (`<prefix>/docs`).
 * No JavaScript, so it works under the strict CSP; light and dark follow the OS setting.
 */
import type { OpenApiDocument } from './openapi'

const METHODS = ['get', 'post', 'patch', 'put', 'delete', 'head', 'options'] as const

function escape(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!)
}

interface OperationLike {
  'summary'?: string
  'description'?: string
  'tags'?: string[]
  'x-knit-permission'?: string
  'parameters'?: { name: string, in: string, description?: string }[]
}

/** @internal Renders the `<prefix>/docs` HTML page from an OpenAPI document. */
export function renderResourceDocs(doc: OpenApiDocument, openapiUrl: string): string {
  const byTag = new Map<string, string[]>()
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of METHODS) {
      const op = item[method] as OperationLike | undefined
      if (!op) continue
      const tag = op.tags?.[0] ?? 'Other'
      const params = (op.parameters ?? []).filter(p => p.in === 'query').map(p => `<code>${escape(p.name)}</code>`).join(' ')
      const row = `<tr>
  <td><span class="m m-${method}">${method.toUpperCase()}</span></td>
  <td><code>${escape(path)}</code>${params ? `<div class="params">Query: ${params}</div>` : ''}</td>
  <td>${escape(op.summary)}</td>
  <td><code>${escape(op['x-knit-permission'] ?? 'public')}</code></td>
</tr>`
      byTag.set(tag, [...(byTag.get(tag) ?? []), row])
    }
  }
  const sections = [...byTag].map(([tag, rows]) => `<section><h2>${escape(tag)}</h2>
<table><thead><tr><th>Method</th><th>Path</th><th>Summary</th><th>Permission</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`).join('\n')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(doc.info.title)}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1917;--muted:#78716c;--border:#e7e5e4;--code:#f5f5f4}
@media (prefers-color-scheme:dark){:root{--bg:#0c0a09;--fg:#e7e5e4;--muted:#a8a29e;--border:#292524;--code:#1c1917}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}
main{max-width:64rem;margin:0 auto;padding:2rem 1rem}
h1{margin:0 0 .25rem}p{color:var(--muted)}h2{margin-top:2rem;font-size:1.1rem}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.4rem .5rem;border-bottom:1px solid var(--border);vertical-align:top}
th{font-size:.8rem;color:var(--muted);font-weight:600}
code{background:var(--code);padding:.05rem .3rem;border-radius:.25rem;font-size:.85em}
.params{font-size:.8rem;color:var(--muted);margin-top:.2rem}
.m{display:inline-block;min-width:3.5rem;text-align:center;font-size:.75rem;font-weight:700;border-radius:.25rem;padding:.1rem .3rem;color:#fff}
.m-get{background:#2563eb}.m-post{background:#16a34a}.m-patch,.m-put{background:#d97706}.m-delete{background:#dc2626}.m-head,.m-options{background:#57534e}
a{color:inherit}
</style></head>
<body><main>
<h1>${escape(doc.info.title)}</h1>
<p>${escape(doc.info.description)} Machine-readable: <a href="${escape(openapiUrl)}">${escape(openapiUrl)}</a> (OpenAPI ${escape(doc.openapi)}).</p>
${sections || '<p>No resources or endpoints are registered.</p>'}
</main></body></html>`
}
