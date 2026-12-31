import { createHash } from 'node:crypto'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const auditDir = fileURLToPath(new URL('../../app/renderer/src/main/build/icon-audit/', import.meta.url))
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs'])

export function isYakitUiEntry(path) {
  return path.replaceAll('\\', '/').endsWith('/node_modules/@yakit-libs/yakit-ui/dist/index.js')
}

// 清单和源码扫描共用同一套范围，排除测试及其样例。
export function isRuntimeSourcePath(path) {
  if (!sourceExtensions.has(extname(path))) return false
  const segments = path.replaceAll('\\', '/').split('/')
  if (segments.some((segment) => ['__test__', '__tests__', '__fixtures__', 'fixtures'].includes(segment))) return false
  const fileName = segments.at(-1)
  return fileName !== 'setupVitest.ts' && !/\.(?:test|spec)\.[^.]+$/.test(fileName)
}

// 日常构建和六版检查按输出目录分开存放，清单不进入发布用的 pages 目录。
export function iconManifestPath(dist, renderer) {
  const key = createHash('sha256').update(resolve(dist)).digest('hex').slice(0, 12)
  return resolve(auditDir, `${renderer}-${key}.json`)
}
