import type { Mark, MarkType, Node, ResolvedPos } from '@milkdown/kit/prose/model'
import { Plugin, type EditorState, type Transaction } from '@milkdown/kit/prose/state'
import { Mapping, type StepMap } from '@milkdown/kit/prose/transform'
import { $prose } from '@milkdown/kit/utils'

function emailAddress(text: string) {
  // GFM 邮箱自动链接的显示文字通常省略 mailto:。
  const match = /^(mailto:)?[\w.+-]+@(?:[\w-]+\.)+[\w-]*[a-z]$/i.exec(text)
  if (!match) return null
  return match[1] ? text : 'mailto:' + text
}

function webAddress(text: string) {
  const href = /^www\./i.test(text) ? 'http://' + text : text
  return /^https?:\/\/[^\s\uFFFC]+$/i.test(href) && URL.canParse(href) ? href : null
}

function isTextRange(doc: Node, from: number, to: number, mark?: Mark | MarkType) {
  const start = doc.resolve(from)
  const end = doc.resolve(to)
  if (from >= to || !start.sameParent(end)) return false
  for (let i = start.index(); i < end.indexAfter(); i++) {
    const node = start.parent.child(i)
    if (!node.isText || (mark && !mark.isInSet(node.marks))) return false
  }
  return true
}

// 同一个链接可能被加粗、斜体等标记分成多个文本节点。
function linkAt($pos: ResolvedPos, before: boolean) {
  const { parent } = $pos
  const index = before ? $pos.indexAfter() - 1 : $pos.index()
  const node = parent.maybeChild(index)
  if (!node?.isText) return
  const mark = parent.type.schema.marks.link.isInSet(node.marks)
  if (!mark) return

  let first = index
  let end = index + 1
  while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) first--
  while (end < parent.childCount && mark.isInSet(parent.child(end).marks)) end++
  const start = $pos.posAtIndex(first)
  const stop = $pos.posAtIndex(end)
  const text = $pos.doc.textBetween(start, stop)
  const kind = /^mailto:/i.test(mark.attrs.href) ? 'email' : 'web'
  const address = kind === 'email' ? emailAddress : webAddress
  const auto = address(text) === mark.attrs.href ? ({ kind, address } as const) : undefined
  return { mark, start, end: stop, auto }
}

function updateLink(
  state: EditorState,
  tr: Transaction,
  mapping: Mapping,
  link: NonNullable<ReturnType<typeof linkAt>>,
  from: number,
  to: number,
) {
  const { mark, start, end, auto } = link
  // 边界输入和跨链接替换不应让新文字继承原来的地址。
  const insertedEnd = mapping.map(to, 1)
  const insertion = from === to
  const suffix = insertion && from === end ? tr.doc.textBetween(mapping.map(from, -1), insertedEnd, '\n', '\uFFFC') : ''
  const continuing =
    suffix &&
    !/\s/.test(suffix) &&
    (mark.isInSet(state.storedMarks ?? []) || (auto?.kind === 'web' && /^[/?#]/.test(suffix)))
  const boundary = insertion && (from === start || (from === end && !continuing))
  const crosses = from < start || to > end
  if (boundary || crosses) {
    tr.removeMark(mapping.map(from, -1), insertedEnd, mark)
    if (boundary) return
  }

  const left = mapping.map(start, 1)
  const right = mapping.map(end, continuing ? 1 : -1)
  if (left >= right) {
    tr.removeStoredMark(mark)
    return
  }
  if (!tr.doc.rangeHasMark(left, right, mark)) return
  if (auto) {
    // 粘贴进来的独立链接、引用节点和换行会拆开原 URL，不能把新内容也改成旧链接的一部分。
    const intact = !crosses && isTextRange(tr.doc, left, right, mark)
    const href = intact ? auto.address(tr.doc.textBetween(left, right)) : null
    if (!href) {
      // 末尾续写的标点可能使地址失效，此时只让新输入的文字退出链接。
      tr.removeMark(continuing ? mapping.map(from, -1) : left, right, mark)
      return
    }
    if (href !== mark.attrs.href) tr.addMark(left, right, mark.type.create({ ...mark.attrs, href }))
  }
  // 逐字替换最后一个词时，后续字符仍在编辑同一链接。移动光标会清除 storedMarks。
  if (to === end && tr.selection.empty && tr.selection.from === right && !crosses && (continuing || !insertion)) {
    tr.setStoredMarks(tr.selection.$from.marks())
  }
}

// inlineCode 是非包含标记，替换末尾选区时 marksAcross 会丢掉它。
function keepInlineCode(before: Node, map: StepMap, tr: Transaction, storedMarks: EditorState['storedMarks']) {
  if (!tr.selection.empty) return
  const code = before.type.schema.marks.inlineCode
  map.forEach((from, to, start, end) => {
    if (end <= start || tr.selection.from !== end) return
    if (from === to) {
      if (code.isInSet(storedMarks ?? []) && code.isInSet(tr.selection.$from.nodeBefore?.marks ?? [])) {
        tr.addStoredMark(code.create())
      }
      return
    }
    if (!isTextRange(before, from, to, code) || !isTextRange(tr.doc, start, end)) return
    tr.addMark(start, end, code.create())
    tr.addStoredMark(code.create())
  })
}

export const inlineEditing = $prose(
  () =>
    new Plugin({
      appendTransaction(transactions, oldState, state) {
        if (!transactions.some((tx) => tx.docChanged)) return
        const tr = state.tr
        const mapping = new Mapping(transactions.flatMap((tx) => tx.mapping.maps))
        const inverse = mapping.invert()
        let lastChange = -1
        mapping.maps.forEach((map, i) => {
          // 各步的坐标不同，先还原到编辑前的文档，再统一映射到最终文档。
          const back = inverse.slice(mapping.maps.length - i)
          map.forEach((start, end) => {
            lastChange = i
            const from = back.map(start, -1)
            const to = back.map(end, 1)
            const first = linkAt(oldState.doc.resolve(from), false)
            const last = linkAt(oldState.doc.resolve(to), true)
            if (first) updateLink(oldState, tr, mapping, first, from, to)
            if (last && last.start !== first?.start) updateLink(oldState, tr, mapping, last, from, to)
          })
        })
        // 只改标记的后续步骤没有位置变化，最后一个非空映射的输出坐标仍是最终坐标。
        if (lastChange >= 0) {
          const before = transactions.flatMap((tx) => tx.docs)[lastChange]
          keepInlineCode(before, mapping.maps[lastChange], tr, oldState.storedMarks)
        }
        return tr.docChanged || tr.storedMarksSet ? tr : null
      },
    }),
)
