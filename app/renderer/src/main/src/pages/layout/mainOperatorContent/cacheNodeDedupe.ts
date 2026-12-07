import type { MultipleNodeInfo } from './MainOperatorContentType'

/** 合成组名字由 adoptOrphanCacheTabs 生成，形如「未命名[恢复1]」 */
const isSyntheticGroupName = (node: { verbose?: string }) => /^未命名\[恢复\d+\]$/.test(String(node?.verbose || ''))

/**
 * 同 id 冲突时的取舍：优先真实名字，避免用户只看到「未命名[恢复N]」；其余情况保留首条。
 */
const preferNode = <T extends { id: string; verbose?: string }>(current: T | undefined, next: T): T => {
  if (!current) return next
  if (isSyntheticGroupName(current) && !isSyntheticGroupName(next)) return next
  return current
}

/**
 * 扁平缓存（fuzzer-list-cache 的原始形态）按 id 去重，保持首次出现顺序。
 * 无重复时返回原数组引用，避免无谓 re-render。
 */
export const dedupeCacheNodesById = <T extends { id: string; verbose?: string }>(cache: T[]): T[] => {
  if (!Array.isArray(cache) || cache.length === 0) return cache
  const result: T[] = []
  const indexById = new Map<string, number>()
  cache.forEach((node) => {
    const id = typeof node?.id === 'string' ? node.id : ''
    if (!id) {
      result.push(node)
      return
    }
    const existIndex = indexById.get(id)
    if (existIndex === undefined) {
      indexById.set(id, result.length)
      result.push(node)
      return
    }
    result[existIndex] = preferNode(result[existIndex], node)
  })
  return result.length === cache.length ? cache : result
}

/** pageInfo.pageList 按 pageId 去重，保持首次出现顺序；无重复时返回原数组引用。 */
export const dedupePageNodesByPageId = <T extends { pageId: string }>(pageList: T[]): T[] => {
  if (!Array.isArray(pageList) || pageList.length === 0) return pageList
  const result: T[] = []
  const seen = new Set<string>()
  pageList.forEach((node) => {
    const pageId = typeof node?.pageId === 'string' ? node.pageId : ''
    if (!pageId) {
      result.push(node)
      return
    }
    if (seen.has(pageId)) return
    seen.add(pageId)
    result.push(node)
  })
  return result.length === pageList.length ? pageList : result
}

/**
 * pageCache.multipleNode 树去重：顶层按 id、每个分组的 groupChildren 按 id。
 * 无重复时返回原数组引用。
 */
export const dedupeMultipleNodeTree = (nodes: MultipleNodeInfo[]): MultipleNodeInfo[] => {
  if (!Array.isArray(nodes) || nodes.length === 0) return nodes
  const topLevel = dedupeCacheNodesById(nodes)
  let changed = topLevel.length !== nodes.length
  const result = topLevel.map((node) => {
    if (!Array.isArray(node.groupChildren) || node.groupChildren.length === 0) return node
    const children = dedupeCacheNodesById(node.groupChildren)
    if (children.length === node.groupChildren.length) return node
    changed = true
    return { ...node, groupChildren: children }
  })
  return changed ? result : nodes
}
