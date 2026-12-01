/**
 * The Claude Code skills in `.claude/skills/*\/SKILL.md` (copied into every new project) only name
 * commands, flags, MCP tools and guides that exist.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import type { ArgsDef } from 'citty'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { BUILTIN_COMMANDS } from '../../src/builtins'
import { guideFile, READ_TOOLS, WRITE_TOOLS } from '../../src/commands/mcp'

const repoRoot = join(import.meta.dirname, '../../../..')
const skillsDir = join(repoRoot, '.claude/skills')
const docsDir = join(repoRoot, 'docs')

/** Names that look like tools but are database tables or cookies. */
const NOT_TOOLS = new Set(['knit_task', 'knit_task_schedule', 'knit_locale'])

const skills = readdirSync(skillsDir, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => ({ name: entry.name, text: readFileSync(join(skillsDir, entry.name, 'SKILL.md'), 'utf8') }))

/** `pnpm manage <command> …` and `pnpm -s manage <command> …`, up to the end of the code span or a `#` comment. */
function commandsIn(text: string): { command: string, flags: string[] }[] {
  return [...text.matchAll(/pnpm (?:-s )?manage ([a-z][\w-]*)([^`\n#]*)/g)].map(match => ({
    command: match[1]!,
    flags: [...match[2]!.matchAll(/(?:^|\s)--([a-z][\w-]*)/g)].map(flag => flag[1]!),
  }))
}

const camel = (name: string): string => name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())

function hasFlag(args: ArgsDef, flag: string): boolean {
  const known = (name: string): ArgsDef[string] | undefined => args[name] ?? args[camel(name)]
  const def = known(flag)
  if (def && def.type !== 'positional') return true
  // citty: `--no-x` negates the boolean `x`.
  const negated = flag.startsWith('no-') ? known(flag.slice(3)) : undefined
  return negated?.type === 'boolean'
}

describe('skills', () => {
  it('are all here, each with a name and a description', () => {
    expect(skills.map(s => s.name).sort()).toEqual([
      'knit-add-api',
      'knit-add-model',
      'knit-add-permission',
      'knit-add-sign-in',
      'knit-add-task',
      'knit-add-translation',
      'knit-deploy',
      'knit-write-e2e-test',
    ])
    for (const skill of skills) {
      expect(skill.text, skill.name).toMatch(new RegExp(`^---\\nname: ${skill.name}\\ndescription: .+\\n---\\n`))
    }
  })

  for (const skill of skills) {
    describe(skill.name, () => {
      it('runs only built-in commands, with flags they accept', async () => {
        const uses = commandsIn(skill.text)
        expect(uses.length).toBeGreaterThan(0)
        for (const { command, flags } of uses) {
          expect(Object.keys(BUILTIN_COMMANDS), `pnpm manage ${command}`).toContain(command)
          const { args = {} } = (await BUILTIN_COMMANDS[command]!()).default as { args?: ArgsDef }
          for (const flag of flags) expect(hasFlag(args, flag), `pnpm manage ${command} --${flag}`).toBe(true)
        }
      })

      it('names only knit MCP tools that exist', () => {
        const tools: string[] = [...READ_TOOLS, ...WRITE_TOOLS]
        const named = [...skill.text.matchAll(/\bknit_[a-z_]+\b/g)].map(match => match[0]).filter(name => !NOT_TOOLS.has(name))
        for (const name of named) expect(tools, name).toContain(name)
      })

      it('points at guides that exist', () => {
        const topics = [...skill.text.matchAll(/"topic": "([^"<]+)"/g)].map(match => match[1]!)
        for (const topic of topics) expect(existsSync(guideFile(docsDir, topic)), `knit_docs topic ${topic}`).toBe(true)
        const files = [...skill.text.matchAll(/`(docs\/[\w/.-]+\.md)`/g)].map(match => match[1]!)
        for (const file of files) expect(existsSync(join(repoRoot, file)), file).toBe(true)
      })
    })
  }
})
