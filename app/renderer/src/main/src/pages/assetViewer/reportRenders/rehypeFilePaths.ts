import type { Element, ElementContent, Root, RootContent, Text } from 'hast'

const containsFilePath = (node: ElementContent): boolean =>
  node.type === 'element' &&
  (typeof node.properties.dataLocalFilePath === 'string' || node.children.some(containsFilePath))

const isAbsolutePath = (value: string) =>
  /^(?:[a-zA-Z]:[\\/]|\/(?!\/))/.test(value) && !/[\r\n]/.test(value) && !value.includes('\0')

const decodePath = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const fileLink = (path: string, children: Element['children']): Element => ({
  type: 'element',
  tagName: 'a',
  properties: { dataLocalFilePath: path },
  children,
})

// Quoted paths may include spaces. Bare paths need a boundary to avoid matching URL suffixes.
const quotedPath = /(?=["'“‘](?:[a-zA-Z]:[\\/]|\/(?!\/)))("[^"\r\n]+"|'[^'\r\n]+'|“[^”\r\n]+”|‘[^’\r\n]+’)/
const barePathStart = /(^|[\s（(【\[：，,。；;、！？“"‘'])([a-zA-Z]:[\\/]|\/(?!\/))/
const barePathToken = /(?:(?!,(?:[a-zA-Z]:[\\/]|\/))[^\s<>"'`“”‘’，。；！？、（）【】\[\]()])+|[()（）]/y

// Only balanced parentheses belong to a bare path; an outer closing delimiter stays in the prose.
const findBarePathEnd = (value: string, afterRoot: number): number => {
  const closers: string[] = []
  let end = afterRoot
  barePathToken.lastIndex = afterRoot
  let token: RegExpExecArray | null
  while ((token = barePathToken.exec(value)) !== null) {
    const part = token[0]
    if (part === '(' || part === '（') {
      closers.push(part === '(' ? ')' : '）')
    } else if ((part === ')' || part === '）') && closers.pop() !== part) {
      break
    }
    if (closers.length === 0) end = barePathToken.lastIndex
  }
  return end
}

const splitPaths = (value: string): Array<Text | Element> => {
  const nodes: Array<Text | Element> = []
  let offset = 0
  const pathPattern = new RegExp(quotedPath.source + '|' + barePathStart.source, 'g')
  let match: RegExpExecArray | null
  while ((match = pathPattern.exec(value)) !== null) {
    const [, quoted, boundary] = match
    const start = match.index + (quoted ? 1 : boundary.length)
    if (!quoted) {
      const afterRoot = pathPattern.lastIndex
      pathPattern.lastIndex = findBarePathEnd(value, afterRoot)
      if (pathPattern.lastIndex === afterRoot) continue
    }
    const path = quoted ? quoted.slice(1, -1) : value.slice(start, pathPattern.lastIndex).replace(/[.,;:!?]+$/, '')
    if (!isAbsolutePath(path) || path === '/') continue
    if (start > offset) nodes.push({ type: 'text', value: value.slice(offset, start) })
    nodes.push(fileLink(path, [{ type: 'text', value: path }]))
    offset = start + path.length
  }
  if (offset < value.length) nodes.push({ type: 'text', value: value.slice(offset) })
  return nodes
}

/** Run before rehype-sanitize and allow dataLocalFilePath on a elements. */
export const rehypeFilePaths = () => (tree: Root) => {
  const transform = (children: RootContent[]): RootContent[] =>
    children.flatMap((node): RootContent[] => {
      if (node.type === 'text') return splitPaths(node.value)
      if (node.type !== 'element') return [node]
      if (['pre', 'script', 'style', 'svg', 'math'].includes(node.tagName)) return [node]
      if (node.tagName === 'a') {
        delete node.properties.dataLocalFilePath
        delete node.properties['data-local-file-path']
        const href = node.properties.href
        const path = typeof href === 'string' ? decodePath(href) : ''
        if (isAbsolutePath(path)) {
          node.properties.dataLocalFilePath = path
          delete node.properties.href
        }
        return [node]
      }
      if (node.tagName === 'code') {
        const child = node.children[0]
        if (node.children.length === 1 && child.type === 'text' && isAbsolutePath(child.value)) {
          return [fileLink(child.value, [node])]
        }
        return [node]
      }
      node.children = transform(node.children) as Element['children']
      if (node.tagName === 'p' && node.children.some(containsFilePath)) {
        node.tagName = 'div'
        node.properties.role = 'paragraph'
      }
      return [node]
    })
  tree.children = transform(tree.children)
}
