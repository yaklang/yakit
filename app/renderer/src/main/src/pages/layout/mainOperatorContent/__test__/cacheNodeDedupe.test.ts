import { describe, expect, it } from 'vitest'
import type { MultipleNodeInfo } from '../MainOperatorContentType'
import { dedupeCacheNodesById, dedupeMultipleNodeTree, dedupePageNodesByPageId } from '../cacheNodeDedupe'

const tab = (id: string, groupId: string, sortFieId = 1, verbose = id): MultipleNodeInfo => ({
  id,
  groupId,
  verbose,
  sortFieId,
})

describe('dedupeCacheNodesById', () => {
  it('keeps the cache as-is when every id is unique', () => {
    const cache = [tab('tab-a', '0', 1), tab('[xxx]-1-group', '0', 2), tab('tab-b', '[xxx]-1-group', 1)]
    expect(dedupeCacheNodesById(cache)).toBe(cache)
  })

  it('keeps only the first node for duplicated ids', () => {
    const cache = [
      tab('tab-a', '0', 1, '真实分组'),
      tab('tab-b', '[xxx]-1-group', 1),
      tab('tab-a', '0', 2, '未命名[恢复1]'),
      tab('tab-a', '0', 3, '未命名[恢复2]'),
    ]
    expect(dedupeCacheNodesById(cache)).toEqual([tab('tab-a', '0', 1, '真实分组'), tab('tab-b', '[xxx]-1-group', 1)])
  })

  it('prefers the real group name over the synthesized one', () => {
    const cache = [tab('dup-group', '0', 1, '未命名[恢复1]'), tab('dup-group', '0', 2, '漏洞328复测')]
    expect(dedupeCacheNodesById(cache)).toEqual([tab('dup-group', '0', 2, '漏洞328复测')])
  })

  it('keeps group children once when the parent group is duplicated', () => {
    const groupId = '[dup]-1-group'
    const cache = [
      tab(groupId, '0', 1, '漏洞328复测'),
      tab('child-a', groupId, 1),
      tab('child-b', groupId, 2),
      tab(groupId, '0', 1, '未命名[恢复1]'),
    ]
    const deduped = dedupeCacheNodesById(cache)
    expect(deduped.filter((ele) => ele.id === groupId)).toHaveLength(1)
    expect(deduped.filter((ele) => ele.groupId === groupId)).toHaveLength(2)
  })
})

describe('dedupePageNodesByPageId', () => {
  it('returns the original list when pageIds are unique', () => {
    const pageList = [{ pageId: 'a' }, { pageId: 'b' }]
    expect(dedupePageNodesByPageId(pageList)).toBe(pageList)
  })

  it('keeps only the first page for duplicated pageIds', () => {
    const pageList = [{ pageId: 'a', name: 'first' }, { pageId: 'b' }, { pageId: 'a', name: 'second' }]
    expect(dedupePageNodesByPageId(pageList)).toEqual([{ pageId: 'a', name: 'first' }, { pageId: 'b' }])
  })
})

describe('dedupeMultipleNodeTree', () => {
  it('merges new children into an existing group without losing metadata', () => {
    const id = 'g-group'
    const nodes = dedupeMultipleNodeTree([
      { ...tab(id, '0', 3, '真实分组'), color: 'orange', groupChildren: [tab('a', id)] },
      { ...tab(id, '0', 1, '未命名[恢复1]'), groupChildren: [tab('b', id)] },
    ])
    expect(nodes).toHaveLength(1)
    expect(nodes[0]).toMatchObject({ verbose: '真实分组', color: 'orange' })
    expect(nodes[0].groupChildren?.map((node) => node.id)).toEqual(['a', 'b'])
  })
  it('dedupes top level and group children, keeping the original reference when clean', () => {
    const clean = [
      tab('tab-a', '0'),
      { ...tab('[g]-1-group', '0', 1, '组'), groupChildren: [tab('child', '[g]-1-group')] },
    ]
    expect(dedupeMultipleNodeTree(clean)).toBe(clean)
  })

  it('removes duplicated groups and duplicated group children', () => {
    const groupId = '[g]-1-group'
    const duplicated = [
      { ...tab(groupId, '0', 1, '组'), groupChildren: [tab('child', groupId), tab('child', groupId)] },
      tab(groupId, '0', 1, '未命名[恢复1]'),
    ]
    const deduped = dedupeMultipleNodeTree(duplicated)
    expect(deduped).toHaveLength(1)
    expect(deduped[0].groupChildren).toHaveLength(1)
  })
})
