import type { ReviewFile, ReviewSuggestion } from './model'

// A display-state fingerprint, not a security boundary. Server snapshots carry SHA-256 IDs.
export function contentStamp(value: string): string {
  let a = 2166136261
  let b = 5381
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619)
    b = Math.imul(b, 33) ^ value.charCodeAt(i)
  }
  return `${value.length}:${a >>> 0}:${b >>> 0}`
}
const stamps = new WeakMap<ReviewFile, string>()
export function fileStamp(file: ReviewFile) {
  if (file.version) return file.version
  let stamp = stamps.get(file)
  if (!stamp) {
    stamp = contentStamp(JSON.stringify([file.path, file.oldPath, file.before, file.after]))
    stamps.set(file, stamp)
  }
  return stamp
}
export function snapshotKey(file: ReviewFile) {
  return JSON.stringify([file.path, fileStamp(file)])
}
export function staleSuggestion(item: ReviewSuggestion, files: ReviewFile[], comparisonVersion?: string) {
  if (item.scope === 'overall') return !!item.comparisonVersion && item.comparisonVersion !== comparisonVersion
  const file = files.find((f) => f.path === item.path)
  return !file || (!!item.fileVersion && item.fileVersion !== fileStamp(file))
}

export interface ReviewDraft {
  suggestions: ReviewSuggestion[]
  viewedVersions: Record<string, string>
  viewedHunks: string[]
}
export const emptyReviewDraft = (): ReviewDraft => ({ suggestions: [], viewedVersions: {}, viewedHunks: [] })
