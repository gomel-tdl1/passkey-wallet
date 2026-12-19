import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PROJECT_ROOT } from './project-root.ts'

export type WorkspacePackage = { folder: string; name: string; scripts?: Record<string, string> }

// The folders pnpm-workspace.yaml lists with "folder/*", such as "apps/*", as "apps".
function workspaceFolders(): string[] {
  const workspaceFile = readFileSync(resolve(PROJECT_ROOT, 'pnpm-workspace.yaml'), 'utf8')
  return [...workspaceFile.matchAll(/^\s*-\s*"([^"]+)\/\*"/gm)].map((match) => match[1] ?? '')
}

function listSubfolders(folder: string): string[] {
  const path = resolve(PROJECT_ROOT, folder)
  return existsSync(path) ? readdirSync(path).map((name) => join(folder, name)) : []
}

function readPackage(folder: string): WorkspacePackage | undefined {
  const file = resolve(PROJECT_ROOT, folder, 'package.json')
  if (!existsSync(file)) return undefined
  const json = JSON.parse(readFileSync(file, 'utf8')) as Omit<WorkspacePackage, 'folder'>
  return { folder, ...json }
}

// The root package ('.') and every package in the workspace folders.
export function workspacePackages(): WorkspacePackage[] {
  const folders = ['.', ...workspaceFolders().flatMap(listSubfolders)]
  return folders.map(readPackage).filter((pkg) => pkg !== undefined)
}
