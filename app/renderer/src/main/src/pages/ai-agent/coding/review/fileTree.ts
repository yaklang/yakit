import type { ReviewFile } from './model'
export interface ReviewTreeNode {
  name: string
  path: string
  children: ReviewTreeNode[]
  file?: ReviewFile
}
export function reviewTree(files: ReviewFile[]): ReviewTreeNode[] {
  const root: ReviewTreeNode = { name: '', path: '', children: [] }
  for (const file of files) {
    let parent = root
    const parts = file.path.split('/')
    parts.forEach((name, index) => {
      const path = parts.slice(0, index + 1).join('/')
      let node = parent.children.find((child) => child.path === path)
      if (!node) {
        node = { name, path, children: [] }
        parent.children.push(node)
      }
      if (index === parts.length - 1) node.file = file
      parent = node
    })
  }
  const sort = (nodes: ReviewTreeNode[]): ReviewTreeNode[] =>
    nodes
      .sort((a, b) => Number(!!a.file) - Number(!!b.file) || a.name.localeCompare(b.name))
      .map((node) => ({ ...node, children: sort(node.children) }))
  return sort(root.children)
}
