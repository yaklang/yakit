import type { MultipleNodeInfo } from './MainOperatorContentType'
import { getWebFuzzerNodeKind } from './webFuzzerNode'

/** 合成组名字由 adoptOrphanCacheTabs 生成，形如「未命名[恢复1]」 */
const isSyntheticGroupName = (node: { id: string; verbose?: string }) =>
  getWebFuzzerNodeKind(node) === 'group' && /^未命名\[恢复\d+\]$/.test(String(node?.verbose || ''))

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
 * 同一 id 既在顶层又在分组内时以分组内的摆放为准（create 推送会把已有标签放回分组），
 * 去重阶段保留尚未合并成员的分组节点，避免根据局部数据误删父节点。
 * 这不代表最终工作区允许空分组；成员合并及最后一个 tab 删除后的清理由调用方处理。
 * 无重复时返回原数组引用。
 */
export const dedupeMultipleNodeTree = (nodes: MultipleNodeInfo[]): MultipleNodeInfo[] => {
  if (!Array.isArray(nodes) || nodes.length === 0) return nodes
  const byId = new Map<string, MultipleNodeInfo>()
  let changed = false
  nodes.forEach((node) => {
    const previous = byId.get(node.id)
    if (!previous) {
      byId.set(node.id, node)
      return
    }
    changed = true
    // A create push can contain a new child of an existing group. Choosing
    // one parent payload must never discard the other parent's children.
    byId.set(node.id, {
      ...preferNode(previous, node),
      groupChildren: [...(previous.groupChildren || []), ...(node.groupChildren || [])],
    })
  })

  // 先收集分组内的成员 id，再处理顶层：若先遍历到的顶层节点把子节点判为重复，
  // 分组会被误判为空而整组丢弃（create/update 交错时分组凭空消失）。
  const groupedIds = new Set<string>()
  byId.forEach((node) => (node.groupChildren || []).forEach((child) => groupedIds.add(child.id)))

  const seen = new Set<string>()
  const result: MultipleNodeInfo[] = []
  byId.forEach((node) => {
    if (groupedIds.has(node.id)) {
      changed = true
      return
    }
    const children = (node.groupChildren || []).filter((child) => {
      if (seen.has(child.id)) {
        changed = true
        return false
      }
      seen.add(child.id)
      return true
    })
    if (children.length !== (node.groupChildren || []).length) {
      result.push({ ...node, groupChildren: children })
    } else {
      result.push(node)
    }
  })
  return changed ? result : nodes
}
