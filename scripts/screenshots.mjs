// Seeds a fresh Knit server with demo data and captures README screenshots.
// Usage: pnpm screenshots   (or: node scripts/screenshots.mjs <baseURL> <outDir>)
// Needs Google Chrome installed and a fresh server with no admin yet, started with
// NUXT_FRAMEWORK_ALLOW_SETUP=always (the first shot is the setup wizard).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const BASE = process.argv[2] ?? 'http://localhost:3000'
const OUT = process.argv[3] ?? 'docs/screenshots'
if (!OUT) throw new Error('usage: node shoot.mjs <baseURL> <outDir>')
mkdirSync(OUT, { recursive: true })
const origin = new URL(BASE).origin

function client() {
  const jar = new Map()
  async function req(method, path, body) {
    const headers = { origin, accept: 'application/json' }
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    if (body !== undefined) headers['content-type'] = 'application/json'
    const res = await fetch(new URL(path, BASE), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' })
    for (const raw of res.headers.getSetCookie()) {
      const [pair] = raw.split(';')
      const i = pair.indexOf('=')
      jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim())
    }
    const text = await res.text()
    let data = text
    try { data = text ? JSON.parse(text) : null }
    catch { /* not JSON */ }
    if (res.status >= 400) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 300)}`)
    return data
  }
  return {
    jar,
    get: p => req('GET', p),
    post: (p, b) => req('POST', p, b),
    put: (p, b) => req('PUT', p, b),
  }
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(new URL('/api/_framework/health', BASE))
      if (r.ok) return
    }
    catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 1000))
  }
  throw new Error('server did not come up')
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function shot(name, path, { scheme = 'light', cookies = [], locale, action } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: scheme })
  const all = [...cookies]
  if (locale) all.push({ name: 'knit_locale', value: locale })
  if (all.length) await context.addCookies(all.map(c => ({ ...c, url: BASE })))
  const page = await context.newPage()
  await page.goto(new URL(path, BASE).href, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  if (action) await action(page)
  await page.screenshot({ path: join(OUT, `${name}.png`) })
  await context.close()
  console.log('captured', name)
}

await waitForServer()

// 1. First run: the setup wizard (before any admin exists).
await shot('setup', '/admin/setup', { scheme: 'dark' })

// 2. Admin + demo content through the real APIs.
const admin = client()
await admin.post('/api/_framework/setup', { name: 'Ada Lovelace', email: 'ada@example.com', password: 'screenshot-demo-password' })
await admin.post('/api/auth/sign-in/email', { email: 'ada@example.com', password: 'screenshot-demo-password' })

const categories = {}
for (const [name, slug, description] of [
  ['Engineering', 'engineering', 'How we build things.'],
  ['Product', 'product', 'What we ship and why.'],
  ['Announcements', 'announcements', 'News from the team.'],
]) categories[slug] = (await admin.post('/api/_admin/blog_category', { name, slug, description })).id

for (const name of ['typescript', 'nuxt', 'django', 'release', 'postgres']) await admin.post('/api/_admin/blog_tag', { name })

const day = 24 * 3600 * 1000
const now = Date.now()
const posts = [
  ['Introducing Knit 0.1', 'announcements', 'Knit brings Django\'s batteries to TypeScript: apps, models, an auto-generated admin, auth with groups and permissions, background tasks and a manage CLI, all built on Nuxt.', 1],
  ['Why we chose Drizzle for models', 'engineering', 'Plain TypeScript tables, real SQL migrations and fully typed relational queries across every app in the project.', 3],
  ['Designing the auto-admin', 'product', 'List filters, date drill-down, inlines, bulk actions and change history, generated from your tables without a single template.', 6],
  ['Background tasks without Redis', 'engineering', 'Django 6 brought a tasks framework; Knit ships one too, with an immediate backend for development and a database queue with cron for production.', 9],
  ['Permissions that staff understand', 'product', 'Groups bundle view, add, change and delete rights per model. Staff only see what their groups allow.', 13],
  ['Postgres in WebAssembly', 'engineering', 'PGlite gives every clone a real Postgres database with zero setup. Switch to a server with one environment variable.', 18],
  ['Translating the admin', 'product', 'English, German and Spanish out of the box, and every app can translate its own models.', 24],
  ['Draft: roadmap for 0.2', 'announcements', 'Ideas we are exploring next.', 0],
]
const postIds = []
for (const [title, cat, body, ago] of posts) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const published = ago > 0
  const row = await admin.post('/api/_admin/blog_post', {
    title, slug, body, categoryId: categories[cat], published,
    publishedAt: published ? new Date(now - ago * day).toISOString() : null,
  })
  postIds.push({ id: row.id, slug })
}

// Commenters (regular users) comment through the public `comments` resource.
const commentIds = []
for (const [name, email, comments] of [
  ['Grace Hopper', 'grace@example.com', ['This is exactly what I missed coming from Django. The admin alone is worth it.', 'Is there a guide for moving an existing Django model over?']],
  ['Alan Turing', 'alan@example.com', ['Typed relational queries across apps are a delight.']],
  ['Margaret Hamilton', 'margaret@example.com', ['Love the first-run wizard. Clone, install, dev, done.']],
]) {
  const c = client()
  await c.post('/api/auth/sign-up/email', { name, email, password: 'screenshot-demo-password' })
  for (const body of comments) commentIds.push((await c.post('/api/r/comments', { postId: postIds[0].id, body })).id)
}
await admin.post('/api/_admin/blog_comment/_actions/approve', { ids: commentIds.slice(0, 3) })

// A staff group for the permissions screen.
const perms = await admin.get('/api/_framework/auth/permissions')
const editors = await admin.post('/api/_framework/auth/groups', { name: 'Editors' })
await admin.put(`/api/_framework/auth/groups/${editors.id}`, {
  permissionIds: perms.filter(p => ['blog.view_post', 'blog.add_post', 'blog.change_post', 'blog.view_category', 'blog.view_comment', 'blog.change_comment'].includes(p.perm)).map(p => p.id),
})

const session = [...admin.jar].map(([name, value]) => ({ name, value }))

// 3. Screens.
await shot('dashboard-dark', '/admin', { scheme: 'dark', cookies: session })
await shot('dashboard-light', '/admin', { scheme: 'light', cookies: session })
await shot('posts-list-light', '/admin/blog_post', { scheme: 'light', cookies: session })
await shot('posts-list-dark', '/admin/blog_post', { scheme: 'dark', cookies: session })
await shot('post-form-dark', `/admin/blog_post/${postIds[0].id}`, { scheme: 'dark', cookies: session })
await shot('post-form-light', `/admin/blog_post/${postIds[0].id}`, { scheme: 'light', cookies: session })
await shot('command-palette-dark', '/admin', {
  scheme: 'dark', cookies: session,
  action: async (page) => {
    await page.keyboard.press('Meta+K')
    await page.waitForTimeout(400)
    await page.keyboard.type('post')
    await page.waitForTimeout(400)
  },
})
await shot('permissions-dark', `/admin/auth/groups/${editors.id}`, { scheme: 'dark', cookies: session })
await shot('german-light', '/admin/blog_post', { scheme: 'light', cookies: session, locale: 'de' })
await shot('blog-post-light', `/blog/${postIds[0].slug}`, { scheme: 'light', cookies: session })
await shot('blog-post-dark', `/blog/${postIds[0].slug}`, { scheme: 'dark', cookies: session })

await browser.close()
console.log('done')
