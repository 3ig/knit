// Generates the API reference (docs/reference/*.md and docs/reference/reference.json) from the
// source, with the TypeScript compiler: every public export of @knit-framework/core (by import
// path), the auto-imported server utilities and composables, the Knit* components, the settings
// schema and the CLI commands. Summaries, @param, @example, @default and @signature come from TSDoc.
//
//   pnpm docs:reference           write the pages
//   pnpm docs:reference --check   exit 1 when the pages are stale or a public export has no summary
//
// An export tagged `@internal` is left out; one tagged `@experimental` is marked as such. Whole import paths that exist for Knit's own tooling
// (the CLI, the kernel) are listed in INTERNAL_ENTRIES and left out too.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { BUILTIN_COMMANDS } from '../../packages/cli/src/builtins'
import { SETTING_GROUPS, SETTINGS } from '../../packages/core/shared/config-schema'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const core = join(repo, 'packages/core')
const outDir = join(repo, 'docs/reference')
const BLOB = 'https://github.com/3ig/knit/blob/main/'
const check = process.argv.includes('--check')
const GENERATED = '<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->'

/** Import paths for Knit's own tooling, not for apps. */
const INTERNAL_ENTRIES = new Set(['.', './package.json', './kernel', './kernel/constants', './kernel/settings', './kernel/schema-check', './kernel/platform', './kernel/resources', './kernel/endpoints', './dev-bridge', './logger/pretty', './logger/hints', './setup'])

interface PageSpec {
  slug: string
  title: string
  intro: string
  /** Import paths (package.json `exports` keys) documented on this page. */
  entries?: string[]
  /** Guide to read first. */
  guide?: string
}

const PAGES: PageSpec[] = [
  { slug: 'models', title: 'Models', entries: ['./models'], guide: '../models.md', intro: 'The model service (`useModel`), model metadata, validation errors and signals.' },
  { slug: 'database', title: 'Database and migrations', entries: ['./db', './migrations', './schema'], guide: '../models.md#databases', intro: 'Opening a database, applying migrations, and Knit\'s own tables.' },
  { slug: 'admin', title: 'Admin', entries: ['./admin', './admin/types'], guide: '../admin.md', intro: 'Registering models in the admin, actions, inlines and the admin\'s data types.' },
  { slug: 'resources', title: 'Resources', entries: ['./resources', './resources/types'], guide: '../resources.md', intro: 'REST APIs from models: `defineResource`, permission rules and the client types.' },
  { slug: 'endpoints', title: 'Endpoints', entries: ['./endpoints'], guide: '../endpoints.md', intro: 'Custom API routes with a permission, validated input and an OpenAPI entry: `defineEndpoint`, `runEndpoint`.' },
  { slug: 'auth', title: 'Auth and permissions', entries: ['./auth', './auth/types', './permissions', './api-tokens'], guide: '../auth.md', intro: 'The BetterAuth instance, sessions, access checks, permission management and API tokens.' },
  { slug: 'tasks', title: 'Tasks', entries: ['./tasks'], guide: '../tasks.md', intro: 'Background tasks: `defineTask`, `enqueue`, the queue and the worker.' },
  { slug: 'realtime', title: 'Realtime', entries: ['./realtime', './realtime/types'], guide: '../realtime.md', intro: 'Channels, publishing, model broadcasts and the broker.' },
  { slug: 'mail', title: 'Email', entries: ['./mail', './mail/templates'], guide: '../email.md', intro: 'Sending mail, mailers, templates and the test outbox.' },
  { slug: 'files', title: 'Files and storage', entries: ['./storage', './fields', './files-types'], guide: '../files.md', intro: 'File columns, uploads and storage drivers.' },
  { slug: 'cache', title: 'Cache', entries: ['./cache'], guide: '../utilities.md', intro: 'The cache behind `cached()` and `useCache()`.' },
  { slug: 'sitemaps-and-feeds', title: 'Sitemaps and feeds', entries: ['./sitemap', './feeds'], guide: '../sitemaps-and-feeds.md', intro: 'Sitemap sources and RSS/Atom feeds.' },
  { slug: 'logging', title: 'Logging and telemetry', entries: ['./logger', './telemetry'], guide: '../observability.md', intro: 'Knit\'s logger, and OpenTelemetry tracing (`withSpan`).' },
  { slug: 'security', title: 'Security', entries: ['./security', './rate-limit'], guide: '../security.md', intro: 'CSRF checks, security headers, Content-Security-Policy helpers and rate limiting.' },
  { slug: 'commands', title: 'Commands and seeds', entries: ['./commands'], guide: '../cli.md#custom-management-commands', intro: 'Custom `pnpm manage` commands and seed files.' },
  { slug: 'testing', title: 'Testing', entries: ['./testing'], guide: '../testing.md', intro: 'Test databases, factories and the HTTP test client.' },
  { slug: 'errors', title: 'Errors and settings', entries: ['./errors', './config'], guide: 'configuration.md', intro: 'Coded errors (`KnitError`) and the settings schema. Every setting is listed on the [Configuration](configuration.md) page.' },
]

// --- Programs ----------------------------------------------------------------------------------

function program(tsconfig: string, extraFiles: string[] = []): ts.Program {
  const config = ts.readConfigFile(tsconfig, ts.sys.readFile)
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'))
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(tsconfig))
  return ts.createProgram({ rootNames: [...new Set([...parsed.fileNames, ...extraFiles])], options: { ...parsed.options, noEmit: true } })
}

const pkg = JSON.parse(readFileSync(join(core, 'package.json'), 'utf8')) as { exports: Record<string, string> }
const entryFiles = Object.entries(pkg.exports).filter(([key]) => !INTERNAL_ENTRIES.has(key)).map(([key, file]) => ({ key, file: join(core, file) }))
const serverTsconfig = join(core, '.nuxt/tsconfig.server.json')
const appTsconfig = join(core, '.nuxt/tsconfig.app.json')
if (!existsSync(serverTsconfig)) throw new Error('packages/core/.nuxt is missing: run `pnpm install` (it prepares the types) first.')

const serverUtils = readdirSync(join(core, 'server/utils')).filter(f => f.endsWith('.ts')).map(f => join(core, 'server/utils', f))
const composables = readdirSync(join(core, 'app/composables')).filter(f => f.endsWith('.ts')).map(f => join(core, 'app/composables', f))
const serverProgram = program(serverTsconfig, [...entryFiles.map(e => e.file).filter(f => f.endsWith('.ts')), ...serverUtils, join(core, 'shared/knit-types.ts')])
const appProgram = program(appTsconfig, composables)

// --- Symbols -----------------------------------------------------------------------------------

interface Member { name: string, type: string, optional: boolean, summary: string, default?: string }

interface SymbolDoc {
  name: string
  kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'enum' | 'namespace'
  /** `import { x } from '…'`, or how it is available. */
  importFrom: string
  signature: string
  summary: string
  params: { name: string, type: string, summary: string }[]
  members: Member[]
  examples: string[]
  deprecated?: string
  /** Tagged `@experimental`: may change in a minor release. The tag's text, when it has any. */
  experimental?: string
  source: string
}

const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed })

function docText(parts: ts.SymbolDisplayPart[] | string | undefined): string {
  if (!parts) return ''
  return (typeof parts === 'string' ? parts : ts.displayPartsToString(parts)).trim()
}

function tag(symbol: ts.Symbol, checker: ts.TypeChecker, name: string): string[] {
  return symbol.getJsDocTags(checker).filter(t => t.name === name).map(t => docText(t.text))
}

function isInternal(symbol: ts.Symbol, checker: ts.TypeChecker): boolean {
  return symbol.getJsDocTags(checker).some(t => t.name === 'internal') || symbol.getName().startsWith('_')
}

function sourceLink(node: ts.Node): string {
  const file = node.getSourceFile()
  const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1
  return `${BLOB}${relative(repo, file.fileName).split('\\').join('/')}#L${line}`
}

/** Declaration text without its body, comments or `export`. */
function declarationText(node: ts.Node): string {
  const sf = node.getSourceFile()
  let target: ts.Node = node
  if (ts.isFunctionDeclaration(node)) {
    target = ts.factory.updateFunctionDeclaration(node, node.modifiers?.filter(m => m.kind !== ts.SyntaxKind.ExportKeyword && m.kind !== ts.SyntaxKind.DefaultKeyword), node.asteriskToken, node.name, node.typeParameters, node.parameters, node.type, undefined)
  }
  else if (ts.isClassDeclaration(node)) {
    const members = node.members.filter(m => !(ts.getCombinedModifierFlags(m as ts.Declaration) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) && !(m.name && ts.isPrivateIdentifier(m.name)))
      .map((m) => {
        if (ts.isMethodDeclaration(m)) return ts.factory.updateMethodDeclaration(m, m.modifiers, m.asteriskToken, m.name, m.questionToken, m.typeParameters, m.parameters, m.type, undefined)
        if (ts.isConstructorDeclaration(m)) return ts.factory.updateConstructorDeclaration(m, m.modifiers, m.parameters, undefined)
        if (ts.isPropertyDeclaration(m)) return ts.factory.updatePropertyDeclaration(m, m.modifiers, m.name, m.questionToken, m.type, undefined)
        return m
      })
    target = ts.factory.updateClassDeclaration(node, node.modifiers?.filter(m => m.kind !== ts.SyntaxKind.ExportKeyword), node.name, node.typeParameters, node.heritageClauses, members)
  }
  else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) {
    const mods = node.modifiers?.filter(m => m.kind !== ts.SyntaxKind.ExportKeyword && m.kind !== ts.SyntaxKind.DeclareKeyword)
    if (ts.isInterfaceDeclaration(node)) target = ts.factory.updateInterfaceDeclaration(node, mods, node.name, node.typeParameters, node.heritageClauses, node.members)
    else if (ts.isTypeAliasDeclaration(node)) target = ts.factory.updateTypeAliasDeclaration(node, mods, node.name, node.typeParameters, node.type)
    else target = ts.factory.updateEnumDeclaration(node, mods, node.name, node.members)
  }
  return printer.printNode(ts.EmitHint.Unspecified, target, sf).replace(/^\s*;\s*$/gm, '').trim()
}

function typeString(checker: ts.TypeChecker, type: ts.Type, at?: ts.Node): string {
  return checker.typeToString(type, at, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope)
}

function membersOf(checker: ts.TypeChecker, node: ts.Node): Member[] {
  const type = checker.getTypeAtLocation(node)
  if (!ts.isInterfaceDeclaration(node) && !(ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type))) return []
  // Only the members written in this declaration: not inherited ones, and not members merged in
  // from elsewhere (e.g. `interface ResourceEvent extends H3Event {}` in the server utilities).
  const own = new Set((ts.isInterfaceDeclaration(node) ? node.members : (node.type as ts.TypeLiteralNode).members).map(m => m.name?.getText()).filter(Boolean))
  return type.getProperties().filter(p => own.has(p.getName()) && !isInternal(p, checker)).map((p) => {
    const decl = p.valueDeclaration ?? p.declarations?.[0]
    const declType = decl && (ts.isPropertySignature(decl) || ts.isPropertyDeclaration(decl)) && decl.type
      ? decl.type.getText()
      : typeString(checker, checker.getTypeOfSymbolAtLocation(p, node), node)
    const defaults = tag(p, checker, 'default')
    return {
      name: p.getName(),
      type: declType.replace(/\s+/g, ' '),
      optional: Boolean(p.flags & ts.SymbolFlags.Optional),
      summary: docText(p.getDocumentationComment(checker)),
      ...(defaults[0] !== undefined ? { default: defaults[0] } : {}),
    }
  })
}

function describe(checker: ts.TypeChecker, exported: ts.Symbol, importFrom: string): SymbolDoc | undefined {
  const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported
  if (isInternal(exported, checker) || isInternal(symbol, checker)) return undefined
  const decl = symbol.valueDeclaration ?? symbol.declarations?.[0]
  if (!decl) return undefined
  const name = exported.getName()
  // Documentation on the export (re-export) wins over the original's.
  const summary = docText(exported.getDocumentationComment(checker)) || docText(symbol.getDocumentationComment(checker))
  const signatureTag = tag(symbol, checker, 'signature')[0] ?? tag(exported, checker, 'signature')[0]
  const examples = [...tag(symbol, checker, 'example'), ...tag(exported, checker, 'example')]
  const deprecated = tag(symbol, checker, 'deprecated')[0]
  const experimental = tag(symbol, checker, 'experimental')[0] ?? tag(exported, checker, 'experimental')[0]
  let kind: SymbolDoc['kind'] = 'const'
  let signature: string
  let params: SymbolDoc['params'] = []
  let members: Member[] = []

  const paramDocs = new Map(symbol.getJsDocTags(checker).filter(t => t.name === 'param').map((t) => {
    const parts = t.text ?? []
    const paramName = parts.find(p => p.kind === 'parameterName')?.text ?? ''
    const text = docText(parts.filter(p => p.kind !== 'parameterName'))
    return [paramName, text.replace(/^-\s*/, '')]
  }))

  if (ts.isFunctionDeclaration(decl) || (ts.isVariableDeclaration(decl) && decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)))) {
    kind = 'function'
    const type = checker.getTypeOfSymbolAtLocation(symbol, decl)
    const signatures = type.getCallSignatures()
    signature = ts.isFunctionDeclaration(decl)
      ? (symbol.declarations ?? []).filter(ts.isFunctionDeclaration).filter(d => !d.body || (symbol.declarations ?? []).filter(ts.isFunctionDeclaration).length === 1).map(declarationText).join('\n')
      : signatures.map(s => `function ${name}${checker.signatureToString(s, decl, ts.TypeFormatFlags.NoTruncation)}`).join('\n')
    const first = signatures[0]
    if (first) {
      params = first.getParameters().map(p => ({
        name: p.getName(),
        type: typeString(checker, checker.getTypeOfSymbolAtLocation(p, decl), decl),
        summary: paramDocs.get(p.getName()) ?? docText(p.getDocumentationComment(checker)),
      }))
    }
  }
  else if (ts.isClassDeclaration(decl)) {
    kind = 'class'
    signature = declarationText(decl)
  }
  else if (ts.isInterfaceDeclaration(decl)) {
    kind = 'interface'
    signature = declarationText(decl)
    members = membersOf(checker, decl)
  }
  else if (ts.isTypeAliasDeclaration(decl)) {
    kind = 'type'
    signature = declarationText(decl)
    members = membersOf(checker, decl)
  }
  else if (ts.isEnumDeclaration(decl)) {
    kind = 'enum'
    signature = declarationText(decl)
  }
  else if (ts.isModuleDeclaration(decl)) {
    kind = 'namespace'
    signature = `namespace ${name}`
  }
  else {
    const type = checker.getTypeOfSymbolAtLocation(symbol, decl)
    const calls = type.getCallSignatures()
    if (calls.length) {
      kind = 'function'
      signature = calls.map(s => `function ${name}${checker.signatureToString(s, decl, ts.TypeFormatFlags.NoTruncation)}`).join('\n')
      params = calls[0]!.getParameters().map(p => ({
        name: p.getName(),
        type: typeString(checker, checker.getTypeOfSymbolAtLocation(p, decl), decl),
        summary: paramDocs.get(p.getName()) ?? '',
      }))
    }
    else {
      signature = `const ${name}: ${typeString(checker, type, decl)}`
    }
  }
  if (signatureTag) signature = signatureTag
  return {
    name,
    kind,
    importFrom,
    signature,
    summary,
    params,
    members,
    examples,
    ...(deprecated !== undefined ? { deprecated } : {}),
    ...(experimental !== undefined ? { experimental } : {}),
    source: sourceLink(decl),
  }
}

function moduleExports(prog: ts.Program, file: string): ts.Symbol[] {
  const checker = prog.getTypeChecker()
  const sf = prog.getSourceFile(file)
  if (!sf) throw new Error(`${relative(repo, file)} is not in the program`)
  const moduleSymbol = checker.getSymbolAtLocation(sf)
  if (!moduleSymbol) return []
  return checker.getExportsOfModule(moduleSymbol).filter(s => s.getName() !== 'default').sort((a, b) => a.getName().localeCompare(b.getName()))
}

// --- Components --------------------------------------------------------------------------------

interface ComponentDoc { name: string, summary: string, props: Member[], emits: { name: string, type: string, summary: string }[], source: string }

function jsDocSummary(node: ts.Node): string {
  return ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).map(d => ts.getTextOfJSDocComment(d.comment) ?? '').join('\n').trim()
}

function componentDoc(file: string): ComponentDoc {
  const text = readFileSync(file, 'utf8')
  const script = /<script setup lang="ts">([\s\S]*?)<\/script>/.exec(text)?.[1] ?? ''
  const offset = text.slice(0, text.indexOf(script)).split('\n').length - 1
  const sf = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true)
  const props: Member[] = []
  const emits: ComponentDoc['emits'] = []
  let summary = /<!--\s*([\s\S]*?)\s*-->/.exec(text.slice(0, text.indexOf('<script')))?.[1]?.trim() ?? ''
  const defaults = new Map<string, string>()
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const callee = node.expression.text
      if (callee === 'withDefaults' && node.arguments[1] && ts.isObjectLiteralExpression(node.arguments[1])) {
        for (const p of node.arguments[1].properties) {
          if (ts.isPropertyAssignment(p)) defaults.set(p.name.getText(sf), p.initializer.getText(sf).replace(/\s+/g, ' '))
        }
      }
      const literal = node.typeArguments?.[0]
      if (callee === 'defineProps' && literal && ts.isTypeLiteralNode(literal)) {
        for (const m of literal.members) {
          if (!ts.isPropertySignature(m)) continue
          props.push({ name: m.name.getText(sf), type: (m.type?.getText(sf) ?? 'unknown').replace(/\s+/g, ' '), optional: Boolean(m.questionToken), summary: jsDocSummary(m) })
        }
      }
      if (callee === 'defineEmits' && literal && ts.isTypeLiteralNode(literal)) {
        for (const m of literal.members) {
          if (ts.isPropertySignature(m)) emits.push({ name: m.name.getText(sf).replace(/['"]/g, ''), type: (m.type?.getText(sf) ?? '').replace(/\s+/g, ' '), summary: jsDocSummary(m) })
          if (ts.isCallSignatureDeclaration(m)) {
            const event = m.parameters[0]?.type?.getText(sf).replace(/['"]/g, '') ?? ''
            emits.push({ name: event, type: m.parameters.slice(1).map(p => p.getText(sf)).join(', '), summary: jsDocSummary(m) })
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  for (const p of props) {
    const d = defaults.get(p.name)
    if (d !== undefined) p.default = d
  }
  if (!summary) summary = jsDocSummary(sf.statements[0] ?? sf)
  return { name: file.split('/').pop()!.replace(/\.vue$/, ''), summary, props, emits, source: `${BLOB}${relative(repo, file)}#L${offset + 1}` }
}

// --- Rendering ---------------------------------------------------------------------------------

const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\n+/g, ' ')
const code = (text: string): string => `\`${text.replace(/`/g, '\'')}\``

function renderSymbol(doc: SymbolDoc): string {
  const lines = [`### ${doc.name}`, '']
  if (doc.deprecated !== undefined) lines.push(`> **Deprecated.** ${doc.deprecated}`, '')
  if (doc.experimental !== undefined) lines.push(`> **Experimental.** May change in a minor release; the changelog says when it does.${doc.experimental ? ` ${doc.experimental}` : ''}`, '')
  if (doc.summary) lines.push(doc.summary, '')
  lines.push('```ts', doc.signature, '```', '')
  lines.push(doc.importFrom, '')
  // The signature already lists the parameters; the table only adds their descriptions.
  const params = doc.params.some(p => p.summary) ? doc.params : []
  if (doc.kind === 'function' && params.length) {
    lines.push('| Parameter | Type | Description |', '| --- | --- | --- |', ...params.map(p => `| ${code(p.name)} | ${code(p.type)} | ${cell(p.summary)} |`), '')
  }
  if (doc.members.length) {
    lines.push('| Property | Type | Default | Description |', '| --- | --- | --- | --- |', ...doc.members.map(m => `| ${code(m.name + (m.optional ? '?' : ''))} | ${code(m.type)} | ${m.default ? code(m.default) : ''} | ${cell(m.summary)} |`), '')
  }
  for (const example of doc.examples) {
    const body = example.trim()
    lines.push('**Example**', '', body.startsWith('```') ? body : ['```ts', body, '```'].join('\n'), '')
  }
  lines.push(`[Source](${doc.source})`, '')
  return lines.join('\n')
}

function page(title: string, intro: string, guide: string | undefined, body: string): string {
  const read = guide ? ` For concepts and examples, read the [guide](${guide}).` : ''
  return `# ${title}\n\n${intro}${read}\n\n${GENERATED}\n\n${body.trim()}\n\n## See also\n\n- [API reference](index.md)\n`
}

// --- Build -------------------------------------------------------------------------------------

const allSymbols: SymbolDoc[] = []
const pages = new Map<string, string>()
const missing: string[] = []
const note = (where: string, doc: SymbolDoc): void => {
  if (!doc.summary) missing.push(`${where}: ${doc.name} has no summary`)
  for (const m of doc.members) if (!m.summary) missing.push(`${where}: ${doc.name}.${m.name} has no description`)
}

const serverChecker = serverProgram.getTypeChecker()
for (const spec of PAGES) {
  const sections: string[] = []
  for (const entry of spec.entries ?? []) {
    const file = pkg.exports[entry]
    if (!file) throw new Error(`${entry} is not in packages/core/package.json exports`)
    const importPath = `@knit-framework/core${entry.slice(1)}`
    const docs = moduleExports(serverProgram, join(core, file))
      .map(s => describe(serverChecker, s, `\`import { ${s.getName()} } from '${importPath}'\``))
      .filter((d): d is SymbolDoc => Boolean(d))
    for (const d of docs) note(importPath, d)
    allSymbols.push(...docs)
    if (docs.length) sections.push(`## \`${importPath}\`\n\n${docs.map(renderSymbol).join('\n')}`)
  }
  pages.set(spec.slug, page(spec.title, spec.intro, spec.guide, sections.join('\n')))
}

// Auto-imported server utilities (Nitro) and composables (Vue).
function autoImports(prog: ts.Program, files: string[], available: string): Map<string, SymbolDoc[]> {
  const checker = prog.getTypeChecker()
  const byFile = new Map<string, SymbolDoc[]>()
  for (const file of files) {
    const docs = moduleExports(prog, file)
      .filter(s => !(s.flags & ts.SymbolFlags.Type && !(s.flags & ts.SymbolFlags.Value)) || s.getName().startsWith('use'))
      .map(s => describe(checker, s, available))
      .filter((d): d is SymbolDoc => Boolean(d))
    for (const d of docs) note(relative(core, file), d)
    allSymbols.push(...docs)
    if (docs.length) byFile.set(file, docs)
  }
  return byFile
}

const utils = autoImports(serverProgram, serverUtils, 'Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.')
pages.set('server-utilities', page('Server utilities', 'Functions available in every server file without an import: the database, auth checks, permissions, cache, storage, realtime and more.', '../architecture.md', [...utils].map(([file, docs]) => `## ${relative(join(core, 'server/utils'), file).replace(/\.ts$/, '')}\n\n${docs.map(renderSymbol).join('\n')}`).join('\n')))

const comps = autoImports(appProgram, composables, 'Auto-imported in Vue components and pages.')
pages.set('composables', page('Composables', 'Vue composables available in every component and page without an import.', '../resources.md#client-useresource', [...comps].map(([file, docs]) => `## ${relative(join(core, 'app/composables'), file).replace(/\.ts$/, '')}\n\n${docs.map(renderSymbol).join('\n')}`).join('\n')))

// Components.
const components = readdirSync(join(core, 'app/components')).filter(f => /^Knit\w+\.vue$/.test(f)).sort().map(f => componentDoc(join(core, 'app/components', f)))
for (const c of components) {
  if (!c.summary) missing.push(`components: ${c.name} has no summary (an HTML comment before <script>)`)
  for (const p of c.props) if (!p.summary) missing.push(`components: ${c.name} prop ${p.name} has no description`)
  for (const e of c.emits) if (!e.summary) missing.push(`components: ${c.name} event ${e.name} has no description`)
}
pages.set('components', page('Components', 'Vue components available in every page without an import.', '../resources.md', components.map(c => [
  `## <${c.name}>`,
  '',
  c.summary,
  '',
  c.props.length ? ['### Props', '', '| Prop | Type | Default | Description |', '| --- | --- | --- | --- |', ...c.props.map(p => `| ${code(p.name + (p.optional ? '?' : ''))} | ${code(p.type)} | ${p.default ? code(p.default) : ''} | ${cell(p.summary)} |`), ''].join('\n') : '',
  c.emits.length ? ['### Events', '', '| Event | Payload | Description |', '| --- | --- | --- |', ...c.emits.map(e => `| ${code(e.name)} | ${code(e.type)} | ${cell(e.summary)} |`), ''].join('\n') : '',
  `[Source](${c.source})`,
  '',
].join('\n')).join('\n')))

// The Knit.* types.
const typeDocs = moduleExports(serverProgram, join(core, 'shared/knit-types.ts'))
  .map(s => describe(serverChecker, s, 'Global: also available as `Knit.<name>` without an import; or `import type { … } from \'#knit/types\'`.'))
  .filter((d): d is SymbolDoc => Boolean(d))
for (const d of typeDocs) note('shared/knit-types.ts', d)
pages.set('types', page('Project types', 'Types computed from your project: permissions, tasks, channels and resources, typed from what the project defines.', '../architecture.md', typeDocs.map(renderSymbol).join('\n')))

// Settings (from the schema: one place).
pages.set('configuration', page('Configuration', 'Every setting, its environment variable, default and meaning. In server code, read them with `useKnitConfig()`.', '../configuration.md', SETTING_GROUPS.map((group) => {
  const rows = SETTINGS.filter(s => s.group === group && !s.internal)
  return [`## ${group}`, '', '| Variable | `runtimeConfig` | Default | Description |', '| --- | --- | --- | --- |', ...rows.map(s => `| ${code(s.env)} | ${s.path.startsWith('env:') ? '—' : code(s.path)} | ${s.default === '' ? '—' : code(String(s.default))} | ${cell(s.description)}${s.example ? ` Example: ${code(s.example)}.` : ''} |`)].join('\n')
}).join('\n\n')))

// CLI commands.
interface CommandDoc { name: string, description: string, args: { name: string, type: string, description: string, default?: string }[] }
const commandDocs: CommandDoc[] = []
for (const [name, load] of Object.entries(BUILTIN_COMMANDS).sort(([a], [b]) => a.localeCompare(b))) {
  const command = (await load()).default as { meta?: { description?: string }, args?: Record<string, { type?: string, description?: string, default?: unknown, required?: boolean }> }
  const description = typeof command.meta === 'object' ? command.meta?.description ?? '' : ''
  if (!description) missing.push(`cli: ${name} has no description`)
  commandDocs.push({
    name,
    description,
    args: Object.entries(command.args ?? {}).map(([arg, def]) => ({
      name: def.type === 'positional' ? `<${arg}>` : `--${arg}`,
      type: def.type ?? 'string',
      description: def.description ?? '',
      ...(def.default !== undefined && def.default !== false ? { default: String(def.default) } : {}),
    })),
  })
}
pages.set('cli', page('Command line', 'Every built-in `pnpm manage` command and its options. Run `pnpm manage <command> --help` for the same in a terminal.', '../cli.md', commandDocs.map(c => [
  `## ${c.name}`,
  '',
  c.description,
  '',
  '```bash',
  `pnpm manage ${c.name}${c.args.filter(a => a.name.startsWith('<')).map(a => ` ${a.name}`).join('')}`,
  '```',
  '',
  c.args.length ? ['| Argument | Type | Default | Description |', '| --- | --- | --- | --- |', ...c.args.map(a => `| ${code(a.name)} | ${a.type} | ${a.default ? code(a.default) : ''} | ${cell(a.description)} |`), ''].join('\n') : '',
].join('\n')).join('\n')))

// Index.
const publicNames = new Set(allSymbols.map(s => s.name))
const experimentalNames = new Set(allSymbols.filter(s => s.experimental !== undefined).map(s => s.name))
const ORDER = [...PAGES.map(p => p.slug), 'server-utilities', 'composables', 'components', 'types', 'configuration', 'cli']
const TITLES: Record<string, string> = Object.fromEntries([...PAGES.map(p => [p.slug, p.title]), ['server-utilities', 'Server utilities'], ['composables', 'Composables'], ['components', 'Components'], ['types', 'Project types'], ['configuration', 'Configuration'], ['cli', 'Command line']])
const index = `# API reference

Every public function, type, component, setting and command in Knit, generated from the source. The guides explain how the pieces fit together; this reference answers "what exactly does this take and return".

${GENERATED}

| Page | What's on it |
| --- | --- |
${ORDER.map(slug => `| [${TITLES[slug]}](${slug}.md) | ${PAGES.find(p => p.slug === slug)?.intro.replace(/ Every setting.*$/, '') ?? {
  'server-utilities': 'Auto-imported server functions: `useDB`, auth checks, permissions, cache, storage, realtime',
  'composables': 'Auto-imported Vue composables: `useAuth`, `useResource`, `useRealtime`, …',
  'components': '`<KnitModelForm>`, `<KnitFieldInput>`, `<KnitFileInput>`, `<KnitLocaleSelect>`',
  'types': '`Knit.Permission`, `Knit.Tasks`, `Knit.Channels`, `Knit.Resources`',
  'configuration': 'Every setting and its environment variable',
  'cli': 'Every `pnpm manage` command and its options',
}[slug]} |`).join('\n')}

## How stable is it

${publicNames.size} public names (functions, classes, types and constants; ${experimentalNames.size} of them experimental), ${components.length} components and ${commandDocs.length} commands. This page is the whole public API:

- **Listed here** is public. It changes only with a changelog entry, and \`pnpm manage upgrade\` says what to do.
- **Marked Experimental** is public but young (added in the last releases): it may change in a minor release.
- **Not listed** is internal, even when it can be imported: exports tagged \`@internal\` and the \`kernel\` import paths are Knit's own plumbing and change without notice.

Agents: the \`knit\` MCP server answers from the same data with \`knit_reference\` (\`{ "symbol": "defineResource" }\`).
`
pages.set('index', index)

const json = `${JSON.stringify({
  generated: 'scripts/reference',
  symbols: allSymbols.map(s => ({ name: s.name, kind: s.kind, importFrom: s.importFrom, signature: s.signature, summary: s.summary, params: s.params, members: s.members, examples: s.examples, ...(s.deprecated !== undefined ? { deprecated: s.deprecated } : {}), ...(s.experimental !== undefined ? { experimental: true } : {}), source: s.source })),
  components,
  commands: commandDocs,
  settings: SETTINGS.filter(s => !s.internal).map(s => ({ env: s.env, path: s.path, default: s.default, description: s.description, example: s.example, group: s.group })),
}, null, 2)}\n`

// --- Write or check ----------------------------------------------------------------------------

const files = new Map([...[...pages].map(([slug, text]) => [`${slug}.md`, text] as const), ['reference.json', json] as const])
const problems: string[] = []
for (const [file, text] of files) {
  const path = join(outDir, file)
  const current = existsSync(path) ? readFileSync(path, 'utf8') : undefined
  if (current === text) continue
  if (check) problems.push(`docs/reference/${file} is out of date.`)
  else {
    mkdirSync(outDir, { recursive: true })
    writeFileSync(path, text)
  }
}
for (const file of existsSync(outDir) ? readdirSync(outDir) : []) {
  if (files.has(file)) continue
  if (check) problems.push(`docs/reference/${file} is not generated any more.`)
  else rmSync(join(outDir, file))
}
if (missing.length) {
  console.error(`${missing.length} public export(s) or option(s) without a description:\n${missing.map(m => `  - ${m}`).join('\n')}`)
}
if (problems.length) console.error(`${problems.join('\n')}\nRun \`pnpm docs:reference\`.`)
if (check && (problems.length || missing.length)) process.exit(1)
console.log(`${check ? 'Checked' : 'Wrote'} ${files.size} files in docs/reference (${publicNames.size} public names, ${experimentalNames.size} experimental, ${components.length} components, ${commandDocs.length} commands, ${missing.length} undocumented).`)
