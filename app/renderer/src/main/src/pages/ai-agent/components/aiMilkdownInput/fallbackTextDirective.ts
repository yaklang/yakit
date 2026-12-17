import { schemaCtx } from '@milkdown/kit/core'
import type { MarkdownNode, NodeSchema } from '@milkdown/kit/transformer'
import { $remark } from '@milkdown/kit/utils'

type Container = { type: 'quote' } | { type: 'list'; indent: number; startLine: number }

const advanceColumn = (column: number, value: string) => {
  for (const char of value) column += char === '\t' ? 4 - (column % 4) : 1
  return column
}

function stripContainers(value: string, containers: Container[], lineNumber: number) {
  let column = 0
  for (const container of containers) {
    if (container.type === 'quote') {
      const prefix = /^ {0,3}>[ \t]?/.exec(value)?.[0]
      // A lazy continuation may contain a literal `>` after the missing prefix.
      if (!prefix) break
      column = advanceColumn(column, prefix)
      value = value.slice(prefix.length)
      continue
    }

    const opening = lineNumber === container.startLine
    let index = 0
    let nextColumn = column
    while (index < value.length && nextColumn - column < container.indent) {
      const char = value[index]
      if (!opening && char !== ' ' && char !== '\t') break
      nextColumn = advanceColumn(nextColumn, char)
      index++
    }
    if (nextColumn - column < container.indent && index < value.length) break
    const extra = Math.max(0, nextColumn - column - container.indent)
    // A tab can span both structural indentation and literal content.
    value = ' '.repeat(extra) + value.slice(index)
    column = nextColumn - extra
  }
  return { value, column }
}

export const fallbackTextDirective = $remark('ai-fallback-text-directive', (ctx) => () => (tree, file) => {
  const schema = ctx.get(schemaCtx)
  const parsers = Object.values({ ...schema.nodes, ...schema.marks })
  // Markdown parser offsets exclude an initial BOM.
  const source = String(file).replace(/^\uFEFF/, '')
  const visit = (node: MarkdownNode, containers: Container[] = []) => {
    if (!node.children) return
    let childContainers = containers
    if (node.type === 'blockquote') {
      childContainers = [...containers, { type: 'quote' }]
    } else if (node.type === 'listItem') {
      const start = node.position?.start
      if (start?.offset === undefined) throw new Error('List item has no source position')
      const lineStart =
        Math.max(source.lastIndexOf('\n', start.offset - 1), source.lastIndexOf('\r', start.offset - 1)) + 1
      const prefix = stripContainers(source.slice(lineStart, start.offset), containers, start.line)
      const marker = /^([-+*]|\d{1,9}[.)])([ \t]*)/.exec(source.slice(start.offset))
      if (!marker) throw new Error('List item has no source marker')
      const markerEnd = advanceColumn(prefix.column, prefix.value + marker[1])
      const padding = advanceColumn(markerEnd, marker[2]) - markerEnd
      const emptyMarkerLine =
        !source[start.offset + marker[0].length] || /[\r\n]/.test(source[start.offset + marker[0].length])
      childContainers = [
        ...containers,
        {
          type: 'list',
          indent: markerEnd - prefix.column + (!emptyMarkerLine && padding > 0 && padding <= 4 ? padding : 1),
          startLine: start.line,
        },
      ]
    }
    node.children = node.children.map((child) => {
      // 未注册的指令保留完整源码，已注册的仍由对应解析器处理。
      if (
        ['textDirective', 'leafDirective', 'containerDirective'].includes(child.type) &&
        !parsers.some(({ spec }) => (spec as Partial<NodeSchema>).parseMarkdown?.match(child))
      ) {
        const position = child.position
        const start = position?.start.offset
        const end = child.position?.end.offset
        if (!position || start === undefined || end === undefined) throw new Error('Directive has no source position')
        let lineNumber = position.start.line
        const value = source
          .slice(start, end)
          .replace(/(\r\n|\r|\n)([^\r\n]*)/g, (_match: string, _newline: string, sourceLine: string) => {
            lineNumber++
            return '\n' + stripContainers(sourceLine, childContainers, lineNumber).value
          })
        if (child.type === 'textDirective') return { type: 'text', value, position: child.position }
        const children: MarkdownNode[] = []
        value.split(/\r\n|\r|\n/).forEach((line, index) => {
          if (index > 0) children.push({ type: 'break' })
          if (line) children.push({ type: 'text', value: line })
        })
        return { type: 'paragraph', children, position: child.position }
      }
      visit(child, childContainers)
      return child
    })
  }
  visit(tree as MarkdownNode)
})
