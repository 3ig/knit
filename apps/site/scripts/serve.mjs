// Serves the generated site the way GitHub Pages does, mounted at the base path:
//
//   NUXT_APP_BASE_URL=/knit/ pnpm --filter site generate
//   NUXT_APP_BASE_URL=/knit/ node scripts/serve.mjs      → http://localhost:4173/knit/
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// `--dir <folder>` serves another output, e.g. the merged versions from scripts/build-versions.mjs.
const dirAt = process.argv.indexOf('--dir')
const root = resolve(fileURLToPath(new URL('..', import.meta.url)), (dirAt !== -1 && process.argv[dirAt + 1]) || '.output/public')
const base = (process.env.NUXT_APP_BASE_URL ?? '/knit/').replace(/\/?$/, '/')
const port = Number(process.env.PORT ?? 4173)

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.xml': 'application/xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
}
const isFile = (/** @type {string} */ path) => existsSync(path) && statSync(path).isFile()

createServer((request, response) => {
  const path = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/')
  /** @param {number} status @param {string} file */
  const send = (status, file) => {
    response.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(response)
  }
  if (`${path}/` === base) return response.writeHead(301, { location: base }).end()
  if (!path.startsWith(base)) return response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found (outside the base path)')

  const target = join(root, normalize(path.slice(base.length)))
  if (!target.startsWith(root)) return response.writeHead(403).end()
  if (isFile(target)) return send(200, target)
  if (isFile(join(target, 'index.html'))) {
    return path.endsWith('/') ? send(200, join(target, 'index.html')) : response.writeHead(301, { location: `${path}/` }).end()
  }
  if (isFile(`${target}.html`)) return send(200, `${target}.html`)
  return send(404, join(root, '404.html'))
}).listen(port, () => console.log(`Serving ${root} at http://localhost:${port}${base}`))
