import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|\.t\.sol$|(^|\/)__tests__\//
const TESTS_FOLDER = /^(tests|(apps|packages|labs)\/[^/]+\/tests)\//

export function findMisplacedTests(files: string[]): string[] {
  return files.filter((file) => TEST_FILE.test(file) && !TESTS_FOLDER.test(file))
}

function listProjectFiles(): string[] {
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard']
  return execFileSync('git', args, { encoding: 'utf8' })
    .split('\0')
    .filter((file) => file !== '' && existsSync(file))
}

// A non-zero exit code makes pnpm check fail.
const FAILURE_EXIT_CODE = 1

if (import.meta.main) {
  const misplaced = findMisplacedTests(listProjectFiles())
  for (const file of misplaced) console.error(`Test outside a tests/ folder: ${file}`)
  if (misplaced.length > 0) process.exitCode = FAILURE_EXIT_CODE
}
