export type PnpmCommand = { filter?: string; script: string }

// Commands built into pnpm itself, so they are not scripts in any package.json.
export const BUILT_IN_PNPM_COMMANDS = ['install', 'exec', 'dlx']

// A fenced code block, or an inline code span. Prose is not matched, so "pnpm is" is ignored.
const CODE = /```[^\n]*\n([\s\S]*?)```|`([^`\n]+)`/g
const PNPM_COMMAND = /\bpnpm (?:--filter (\S+) )?([a-z][\w:-]*)/g

// A setting counts as documented only when the whole name appears, not a longer name around it.
export function documentsSetting(readme: string, name: string): boolean {
  return new RegExp(`(?<![A-Z0-9_])${name}(?![A-Z0-9_])`).test(readme)
}

export function parsePnpmCommands(markdown: string): PnpmCommand[] {
  return [...markdown.matchAll(CODE)]
    .map((match) => match[1] ?? match[2] ?? '')
    .flatMap((code) => [...code.matchAll(PNPM_COMMAND)])
    .map(([, filter, script = '']) => (filter === undefined ? { script } : { filter, script }))
}
