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
      .map((node) => {
        // Keep full paths for selection while compacting chains such as common/ai/aid.
        while (node.children.length === 1 && !node.children[0].file) {
          const child = node.children[0]
          node = { ...child, name: node.name + '/' + child.name }
        }
        return { ...node, children: sort(node.children) }
      })
  return sort(root.children)
}
