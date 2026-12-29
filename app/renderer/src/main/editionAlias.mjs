import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isEdition } from '../../../../cli/env.mjs'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

// CLI 还支持独立产品，只有参与拆版的版本使用专属入口。
export const SPLIT_EDITIONS = ['yakit', 'yakitEE', 'yakitSE', 'irify', 'irifyEE', 'memfit']

export function createEditionAlias(edition = process.env.YAKIT_EDITION) {
  const name = edition || 'yakit'
  if (!isEdition(name)) throw new Error(`无效的 YAKIT_EDITION: ${name}`)

  const entry = SPLIT_EDITIONS.includes(name) ? `${name}/index.ts` : 'default.ts'
  return {
    find: /^@\/edition$/,
    replacement: path.resolve(rootDir, 'src/editions', entry),
  }
}
