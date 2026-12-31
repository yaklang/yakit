import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { EDITION_VALUES, isEdition } from '../../../../cli/env.mjs'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

export { EDITION_VALUES as SPLIT_EDITIONS }

export function createEditionAlias(edition = process.env.YAKIT_EDITION) {
  const name = edition || 'yakit'
  if (!isEdition(name)) throw new Error(`无效的 YAKIT_EDITION: ${name}`)
  return {
    find: /^@\/edition$/,
    replacement: path.resolve(rootDir, 'src/editions', name, 'index.ts'),
  }
}
