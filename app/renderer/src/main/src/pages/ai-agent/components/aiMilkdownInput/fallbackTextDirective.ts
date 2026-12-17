import { schemaCtx } from '@milkdown/kit/core'
import type { MarkdownNode, NodeSchema } from '@milkdown/kit/transformer'
import { $remark } from '@milkdown/kit/utils'

export const fallbackTextDirective = $remark('ai-fallback-text-directive', (ctx) => () => (tree, file) => {
  const schema = ctx.get(schemaCtx)
  const parsers = Object.values({ ...schema.nodes, ...schema.marks })
  const source = String(file)
  const visit = (node: MarkdownNode, quoteDepth = 0) => {
    if (!node.children) return
    const childQuoteDepth = quoteDepth + (node.type === 'blockquote' ? 1 : 0)
    node.children = node.children.map((child) => {
      // 未注册的指令保留完整源码，已注册的仍由对应解析器处理。
      if (
        ['textDirective', 'leafDirective', 'containerDirective'].includes(child.type) &&
        !parsers.some(({ spec }) => (spec as Partial<NodeSchema>).parseMarkdown?.match(child))
      ) {
        const start = child.position?.start.offset
        const end = child.position?.end.offset
        if (start === undefined || end === undefined) throw new Error('Directive has no source position')
        const value = source
          .slice(start, end)
          .replace(/(\r\n|\r|\n)([^\r\n]*)/g, (_match: string, newline: string, sourceLine: string) => {
            let line = sourceLine
            for (let depth = 0; depth < childQuoteDepth; depth++) {
              line = line.replace(/^[ \t]*>[ \t]?/, '')
            }
            return newline + line
          })
        if (child.type === 'textDirective') return { type: 'text', value, position: child.position }
        const children: MarkdownNode[] = []
        value.split(/\r\n|\r|\n/).forEach((line, index) => {
          if (index > 0) children.push({ type: 'break' })
          if (line) children.push({ type: 'text', value: line })
        })
        return { type: 'paragraph', children, position: child.position }
      }
      visit(child, childQuoteDepth)
      return child
    })
  }
  visit(tree as MarkdownNode)
})
