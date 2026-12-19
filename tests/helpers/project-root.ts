import { resolve } from 'node:path'

// This file sits in tests/helpers/, so the repository root is two folders up.
export const PROJECT_ROOT = resolve(import.meta.dirname, '../..')
