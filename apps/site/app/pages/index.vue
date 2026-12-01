<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'

usePageSeo({ description: SUBLINE, path: '/' })

const { version } = useRuntimeConfig().public
const createCommand = 'pnpm create knit my-app'
const migrateCommand = 'pnpm manage makemigrations && pnpm manage migrate'

// The code samples: content/landing/*.md, taken from the guides and layers/example-blog.
const { data: samples } = await useAsyncData('landing-samples', () => queryCollection('landing').order('order', 'ASC').all())
const tabs = computed<TabsItem[]>(() => (samples.value ?? []).map(sample => ({
  label: sample.label,
  icon: sample.icon,
  value: sample.label.toLowerCase(),
  slot: 'sample' as const,
})))
const activeTab = ref('model')
const activeSample = computed(() => samples.value?.find(sample => sample.label.toLowerCase() === activeTab.value))

const features = [
  { icon: 'i-lucide-database', title: 'One typed database', description: 'Every app\'s tables merge into a single useDB(), so relational queries across apps are fully typed.' },
  { icon: 'i-lucide-layout-dashboard', title: 'A generated admin', description: 'List views with search, filters and bulk actions; forms with inlines and uploads; CSV export and change history.' },
  { icon: 'i-lucide-braces', title: 'REST APIs, forms, OpenAPI', description: 'defineResource() turns a table into a permissioned API with an OpenAPI document; <KnitModelForm> renders its form.' },
  { icon: 'i-lucide-key-round', title: 'Sign-in options', description: 'Email and password, GitHub, Google and any OpenID Connect provider, two-factor codes and passkeys, with account and admin screens.' },
  { icon: 'i-lucide-shield-check', title: 'Groups and row-level permissions', description: 'Per-model permissions for staff, plus one policy per model ("editors change their own posts") that the admin, APIs and realtime all respect.' },
  { icon: 'i-lucide-radio', title: 'Realtime', description: 'Channels over Server-Sent Events or WebSockets, with the same permission rules as the API.' },
  { icon: 'i-lucide-timer', title: 'Background tasks and cron', description: 'defineTask() with retries, a worker and schedules. A scheduled run happens once, however many instances you run.' },
  { icon: 'i-lucide-languages', title: 'Internationalization', description: 'Translations per app, including model names. The admin ships in English, German and Spanish.' },
  { icon: 'i-lucide-package', title: 'Files, email, cache', description: 'File columns with disk or S3 storage, sendMail() with templates, cached(), flash messages, sitemaps and feeds.' },
  { icon: 'i-lucide-list-checks', title: 'Settings checked at startup', description: 'Every setting has a type, a default and an example. A wrong variable stops the server with its name, instead of failing later.' },
  { icon: 'i-lucide-life-buoy', title: 'Errors that explain themselves', description: 'Every error you can fix has a code and a page with the cause and the fix. pnpm manage doctor checks the machine.' },
  { icon: 'i-lucide-activity', title: 'OpenTelemetry traces', description: 'Requests, queries, tasks, realtime, mail and cache, linked into one trace. Off by default and free when off.' },
  { icon: 'i-lucide-lock', title: 'Secure defaults', description: 'CSRF protection, security headers and a Content Security Policy are on from the first request.' },
  { icon: 'i-lucide-flask-conical', title: 'Testing helpers', description: 'Test databases, factories and an HTTP client. pnpm test runs unit and end-to-end tests.' },
  { icon: 'i-lucide-arrow-up-circle', title: 'One-command upgrades', description: 'pnpm manage upgrade bumps Knit, rewrites renamed APIs, updates the files it owns and generates its migration.' },
  { icon: 'i-lucide-zap', title: 'Zero-config Postgres', description: 'PGlite, real Postgres compiled to WASM, runs with no setup. One variable switches to a Postgres server, poolers included.' },
  { icon: 'i-lucide-container', title: 'Deploy anywhere', description: 'A Docker image comes with the project, and guides cover a VPS, Fly.io, Railway, Render, Vercel and Netlify.' },
  { icon: 'i-lucide-book-open', title: 'An API reference', description: 'Every function, type, component, setting and command, generated from the source, for the version you run.' },
]

/**
 * Whether a release (`0.7`) is newer than the Knit these docs were built from: when main moves ahead
 * of the latest tag, the latest release's site is rebuilt with today's landing page, but its docs
 * don't have the new release's guides yet. Those items are not linked (a link to a missing guide
 * fails the prerender), and the card says the release is coming.
 */
function isUnreleased(release: string): boolean {
  const [major = 0, minor = 0] = release.split('.').map(Number)
  const built = /^(\d+)\.(\d+)/.exec(version)
  if (!built) return false
  return major > Number(built[1]) || (major === Number(built[1]) && minor > Number(built[2]))
}

/** The last three releases, newest first: what each added. */
const releases = [
  {
    version: '0.7',
    title: 'Sign-in options and row-level permissions',
    items: [
      { text: 'GitHub, Google and OpenID Connect sign-in', to: '/docs/auth#sign-in-options' },
      { text: 'Two-factor codes and passkeys, required for staff if you like', to: '/docs/auth#sign-in-options' },
      { text: 'Row-level policies, respected by the admin, APIs and realtime', to: '/docs/permissions' },
    ],
  },
  {
    version: '0.6',
    title: 'Upgrades, traces and agents that see the app',
    items: [
      { text: 'pnpm manage upgrade, with codemods', to: '/docs/upgrading' },
      { text: 'OpenTelemetry traces across requests and tasks', to: '/docs/observability' },
      { text: 'MCP tools for recent errors, sent emails and tasks', to: '/docs/ai-agents' },
      { text: 'Versioned docs and skills for the common jobs', to: '/docs/ai-agents' },
    ],
  },
  {
    version: '0.5',
    title: 'Knit explains itself',
    items: [
      { text: 'Every setting checked at startup', to: '/docs/configuration' },
      { text: 'Error codes with a page each', to: '/docs/errors' },
      { text: 'pnpm manage doctor', to: '/docs/cli' },
      { text: 'An API reference, and production Postgres and deployment guides', to: '/docs/reference' },
    ],
  },
]

const conventions = [
  { file: 'server/database/schema.ts', result: 'Tables merged into one typed useDB(), migrations, useModel' },
  { file: 'admin.ts', result: 'Admin screens, discovered at startup' },
  { file: 'server/resources/*.ts', result: 'Public REST APIs + OpenAPI' },
  { file: 'server/tasks/*.ts', result: 'Background and cron jobs' },
  { file: 'server/channels/*.ts', result: 'Realtime channels over SSE / WebSockets' },
  { file: 'commands/*.ts', result: 'pnpm manage <name>' },
  { file: 'app/pages/**, app/components/**', result: 'Routes and components (plain Nuxt)' },
  { file: 'i18n/locales/*.json', result: 'Translations, including model names' },
  { file: 'test/*.test.ts', result: 'Picked up by pnpm test' },
]

const agentTools = [
  { icon: 'i-lucide-terminal', title: 'pnpm manage describe --json', description: 'Every app, model, relation, resource, route, task and channel, as one stable document.' },
  { icon: 'i-lucide-plug', title: 'The knit MCP server', description: 'Tools over the same data (knit_describe, knit_model, knit_check, knit_reference for exact signatures), and over the running app: knit_errors, knit_outbox and knit_tasks. Write tools take a dry run.' },
  { icon: 'i-lucide-file-text', title: 'AGENTS.md and skills', description: 'Short rules for where code goes and how to verify a change, plus step-by-step recipes for models, APIs, permissions, sign-in, translations, tasks, tests and deploys.' },
  { icon: 'i-lucide-life-buoy', title: 'Error codes and doctor', description: 'An error like KNIT_E1203 has a page an agent can read before guessing; knit_doctor checks the machine.' },
  { icon: 'i-lucide-list-tree', title: 'llms.txt, per version', description: 'An index of these guides for LLM tools, every guide as plain Markdown, and the docs for each release.' },
]

const describeOutput = `Knit ${version} · app apps/web · pglite (apps/web/.data/pglite)

Apps:
  core (packages/core) labels: auth, admin, knit
  example-blog (layers/example-blog) labels: blog

Models:
  post → blog_post [example-blog] id, title, slug, body, cover,
    published, publishedAt, categoryId, authorId, createdAt, updatedAt
    · with: tags, comments, category, author · admin
  comment → blog_comment [example-blog] id, postId, authorId, body,
    approved, createdAt, updatedAt · with: post, author · admin

Resources:
  /api/r/posts (blog_post) · list: public, retrieve: public,
    create: blog.add_post, update: blog.change_post,
    delete: blog.delete_post

Tasks:
  blog.stats [*/5 * * * *]
  blog.word-count

Channels:
  comments:post:{id}`

const mcpConfig = `{
  "mcpServers": {
    "knit": { "command": "pnpm", "args": ["-s", "manage", "mcp"] }
  }
}`

const tour = [
  { light: 'posts-list-light', dark: 'posts-list-dark', title: 'List views', description: 'Search, filters, date drill-down, bulk actions and export.', alt: 'The posts list in the admin, with filters and date drill-down' },
  { light: 'post-form-light', dark: 'post-form-dark', title: 'Forms', description: 'Fieldsets, help text, file uploads and change history.', alt: 'The change form for a post' },
  { dark: 'command-palette-dark', title: 'Command palette', description: 'Press ⌘K to jump to any model or action.', alt: 'The admin command palette' },
  { dark: 'permissions-dark', title: 'Groups and permissions', description: 'Staff see only what their groups allow.', alt: 'Editing a group\'s permissions' },
  { light: 'german-light', title: 'Translated', description: 'English, German and Spanish out of the box.', alt: 'The admin in German' },
  { light: 'blog-post-light', dark: 'blog-post-dark', title: 'Your site', description: 'Public resources and forms, with live, moderated comments.', alt: 'A blog post with comments on the public site' },
]

const stack = ['Nuxt 4', 'Nitro', 'Vue 3', 'Nuxt UI 4', 'Tailwind CSS 4', 'Drizzle ORM', 'PGlite / Postgres', 'BetterAuth', 'Vitest', 'TypeScript']
</script>

<template>
  <div>
    <!-- Hero -->
    <section class="relative overflow-hidden">
      <div class="weave pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
      <UContainer class="pt-16 pb-12 sm:pt-24 lg:pt-28">
        <div class="mx-auto flex max-w-4xl flex-col items-center text-center">
          <UButton
            :to="'/changelog'"
            color="neutral"
            variant="outline"
            size="sm"
            class="rounded-full font-mono"
            trailing-icon="i-lucide-arrow-right"
          >
            <span class="size-1.5 rounded-full bg-primary" />
            v{{ version }} · open source, MIT
          </UButton>

          <h1 class="mt-8 text-5xl leading-[1.05] font-semibold text-balance text-highlighted sm:text-6xl lg:text-7xl">
            The <em class="text-primary">batteries-included</em> full-stack framework for TypeScript.
          </h1>

          <p class="mt-7 max-w-2xl text-lg text-pretty text-muted sm:text-xl">
            {{ SUBLINE }}
          </p>

          <div class="mt-9 flex flex-col items-center gap-4">
            <LandingCopyCommand :command="createCommand" />
            <p class="font-mono text-xs text-dimmed">
              then <span class="text-muted">cd my-app && pnpm dev</span> and open <span class="text-muted">/admin</span>
            </p>
          </div>

          <div class="mt-8 flex flex-wrap justify-center gap-3">
            <UButton label="Get started" to="/docs/getting-started" size="xl" trailing-icon="i-lucide-arrow-right" />
            <UButton label="GitHub" :to="GITHUB_URL" target="_blank" size="xl" color="neutral" variant="subtle" icon="i-simple-icons-github" />
          </div>
        </div>

        <LandingScreenshot
          light="dashboard-light"
          dark="dashboard-dark"
          alt="The Knit admin dashboard"
          eager
          class="mx-auto mt-16 max-w-6xl"
        />
      </UContainer>
    </section>

    <!-- What's new -->
    <section class="border-t border-default py-20 sm:py-24">
      <UContainer>
        <LandingSectionHeading eyebrow="What's new" title="Three releases, one direction">
          <p>Knit explains itself, upgrades in one command, and covers more of what real apps need.</p>
        </LandingSectionHeading>

        <div class="mt-12 grid gap-6 lg:grid-cols-3">
          <article v-for="release in releases" :key="release.version" class="flex flex-col rounded-xl border border-default bg-default p-6 sm:p-7">
            <p class="flex items-center gap-2 font-mono text-sm font-medium text-primary">
              v{{ release.version }}
              <UBadge v-if="isUnreleased(release.version)" label="Unreleased" color="neutral" variant="subtle" size="sm" class="font-sans" />
            </p>
            <h3 class="mt-3 text-xl font-semibold text-balance text-highlighted">
              {{ release.title }}
            </h3>
            <ul class="mt-4 space-y-2.5">
              <li v-for="item in release.items" :key="item.text">
                <span v-if="isUnreleased(release.version)" class="flex gap-2 text-pretty text-muted">
                  <UIcon name="i-lucide-check" class="mt-1 size-4 shrink-0 text-primary" />
                  <span>{{ item.text }}</span>
                </span>
                <NuxtLink v-else :to="item.to" class="group flex gap-2 text-pretty text-muted hover:text-highlighted">
                  <UIcon name="i-lucide-check" class="mt-1 size-4 shrink-0 text-primary" />
                  <span class="group-hover:underline">{{ item.text }}</span>
                </NuxtLink>
              </li>
            </ul>
          </article>
        </div>

        <UButton label="Read the changelog" to="/changelog" variant="link" trailing-icon="i-lucide-arrow-right" class="mt-8 px-0 text-base" />
      </UContainer>
    </section>

    <!-- A few small files -->
    <section class="border-t border-default bg-elevated/40 py-20 sm:py-28">
      <UContainer>
        <LandingSectionHeading eyebrow="How it works" title="Describe your app in a few small files">
          <p>
            Most TypeScript projects start by choosing and wiring a dozen libraries. Knit ships them already working together. You write the parts that are yours.
          </p>
        </LandingSectionHeading>

        <div class="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
          <div class="min-w-0">
            <UTabs v-model="activeTab" :items="tabs" :content="false" variant="link" class="w-full" />
            <div class="landing-code mt-2">
              <ContentRenderer v-if="activeSample" :key="activeSample.path" :value="activeSample" />
            </div>
          </div>
          <aside class="lg:pt-14">
            <p v-if="activeSample" class="border-l-2 border-primary pl-4 text-pretty text-muted">
              {{ activeSample.caption }}
            </p>
          </aside>
        </div>

        <div class="mt-10 flex flex-col items-start gap-4 rounded-xl border border-default bg-default p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <LandingCopyCommand :command="migrateCommand" />
          <p class="text-pretty text-muted lg:max-w-md">
            <UIcon name="i-lucide-arrow-right" class="mr-1 hidden size-4 align-middle text-primary lg:inline-block" />
            The table, the admin screen and the API now exist, typed end to end.
          </p>
        </div>
      </UContainer>
    </section>

    <!-- Features -->
    <section class="border-t border-default py-20 sm:py-28">
      <UContainer>
        <LandingSectionHeading eyebrow="What you get" title="The batteries, already wired together" />

        <div class="mt-12 grid gap-px overflow-hidden rounded-xl border border-default bg-(--ui-border) sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="feature in features" :key="feature.title" class="bg-default p-6 sm:p-7">
            <UIcon :name="feature.icon" class="size-6 text-primary" />
            <h3 class="mt-4 text-lg font-semibold text-highlighted">
              {{ feature.title }}
            </h3>
            <p class="mt-2 text-[0.95rem] text-pretty text-muted">
              {{ feature.description }}
            </p>
          </div>
        </div>
      </UContainer>
    </section>

    <!-- Layers -->
    <section class="border-t border-default bg-elevated/40 py-20 sm:py-28">
      <UContainer class="grid gap-12 lg:grid-cols-2 lg:gap-16">
        <LandingSectionHeading eyebrow="Structure" title="Apps are Nuxt layers">
          <p>
            A Knit project is made of apps: self-contained folders, each with its own models, admin, API, pages, commands and tests. An app is a Nuxt layer, and your project installs it by listing it in <code class="font-mono text-base text-highlighted">extends</code>.
          </p>
          <p>
            Nuxt already merges every layer's pages, components and server routes. Knit scans each app for the files on the right and wires them up, so dropping a file into an app is all it takes. Knit itself is one of those apps, which is why you can override any part of it.
          </p>
          <UButton label="How Knit works" to="/docs/architecture" variant="link" trailing-icon="i-lucide-arrow-right" class="px-0 text-base" />
        </LandingSectionHeading>

        <div class="overflow-hidden rounded-xl border border-default bg-default">
          <table class="w-full text-left text-sm">
            <thead class="border-b border-default bg-elevated/60 text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" class="px-4 py-3 font-medium sm:px-5">
                  Put this in an app
                </th>
                <th scope="col" class="px-4 py-3 font-medium sm:px-5">
                  Knit turns it into
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-default">
              <tr v-for="row in conventions" :key="row.file">
                <td class="px-4 py-3 align-top font-mono text-[0.8rem] text-highlighted sm:px-5">
                  {{ row.file }}
                </td>
                <td class="px-4 py-3 align-top text-muted sm:px-5">
                  {{ row.result }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </UContainer>
    </section>

    <!-- Agents -->
    <section class="border-t border-default py-20 sm:py-28">
      <UContainer class="grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <LandingSectionHeading eyebrow="Agents" title="Built for coding agents">
            <p>
              The project describes itself. An agent asks Knit what exists instead of reading files to find out, makes the change, and checks its own work.
            </p>
          </LandingSectionHeading>

          <ul class="mt-8 space-y-6">
            <li v-for="tool in agentTools" :key="tool.title" class="flex gap-4">
              <UIcon :name="tool.icon" class="mt-1 size-5 shrink-0 text-primary" />
              <div>
                <p class="font-mono text-sm font-medium text-highlighted">
                  {{ tool.title }}
                </p>
                <p class="mt-1 text-pretty text-muted">
                  {{ tool.description }}
                </p>
              </div>
            </li>
          </ul>

          <UButton label="Working with AI agents" to="/docs/ai-agents" variant="link" trailing-icon="i-lucide-arrow-right" class="mt-8 px-0 text-base" />
        </div>

        <div class="min-w-0 space-y-5">
          <LandingTerminal title="pnpm manage describe">
            <span class="text-yarn-400">$</span> <span class="text-white">pnpm manage describe</span>{{ `\n${describeOutput}` }}
          </LandingTerminal>
          <LandingTerminal title=".mcp.json" :copy="mcpConfig">
            {{ mcpConfig }}
          </LandingTerminal>
        </div>
      </UContainer>
    </section>

    <!-- Tour -->
    <section class="border-t border-default bg-elevated/40 py-20 sm:py-28">
      <UContainer>
        <LandingSectionHeading eyebrow="A tour" title="An admin you would have built yourself">
          <p>Generated from your tables, in light and dark mode. These are the example blog's screens, unedited.</p>
        </LandingSectionHeading>

        <div class="mt-12 grid gap-x-8 gap-y-12 md:grid-cols-2">
          <figure v-for="shot in tour" :key="shot.title">
            <LandingScreenshot :light="shot.light" :dark="shot.dark" :alt="shot.alt" />
            <figcaption class="mt-4">
              <span class="font-display text-lg font-semibold text-highlighted">{{ shot.title }}.</span>
              <span class="ml-1.5 text-muted">{{ shot.description }}</span>
            </figcaption>
          </figure>
        </div>
      </UContainer>
    </section>

    <!-- Stack and call to action -->
    <section class="border-t border-default py-20 sm:py-28">
      <UContainer class="flex flex-col items-center text-center">
        <p class="font-mono text-xs font-medium tracking-widest text-primary uppercase">
          Built on
        </p>
        <ul class="mt-5 flex max-w-4xl flex-wrap justify-center gap-x-3 gap-y-2 text-muted">
          <li v-for="(name, index) in stack" :key="name" class="flex items-center gap-3">
            <span>{{ name }}</span>
            <span v-if="index < stack.length - 1" class="text-dimmed" aria-hidden="true">·</span>
          </li>
        </ul>

        <h2 class="mt-16 max-w-3xl text-4xl font-semibold text-balance text-highlighted sm:text-5xl">
          Start with the batteries in.
        </h2>
        <p class="mt-5 max-w-xl text-lg text-pretty text-muted">
          One command creates the project. No Docker, no database server, no .env file.
        </p>
        <LandingCopyCommand :command="createCommand" class="mt-8" />
        <div class="mt-6 flex flex-wrap justify-center gap-3">
          <UButton label="Get started" to="/docs/getting-started" size="xl" trailing-icon="i-lucide-arrow-right" />
          <UButton label="Read the docs" to="/docs" size="xl" color="neutral" variant="subtle" />
        </div>
      </UContainer>
    </section>
  </div>
</template>

<style scoped>
/* Code samples: one frame per file, no extra margins from the prose styles. */
.landing-code :deep(pre) {
  font-size: 0.8125rem;
  line-height: 1.65;
}
.landing-code :deep(> div > *) {
  margin-block: 0.75rem;
}
</style>
