import { Tree as LibraryTree, type TreeRef } from '@yakit-libs/yakit-ui'
import type { TreeDataNode, TreeProps } from 'antd'
import type { BasicDataNode } from 'rc-tree'
import type { ReactElement, RefAttributes } from 'react'

// 组件库的类型固定了 key 和 title。使用 fieldNames 的页面需要从 treeData 推断实际的节点类型。
type TypedTree<Extra = unknown> = <Node extends BasicDataNode | TreeDataNode = TreeDataNode>(
  props: TreeProps<Node> & RefAttributes<TreeRef> & Extra,
) => ReactElement | null

export const Tree = LibraryTree as TypedTree
export const DirectoryTree = LibraryTree.DirectoryTree as TypedTree<{ selectDirectory?: boolean }>
