import { useLayoutEffect, useRef } from 'react'
import { EditorStatus, editorViewCtx, parserCtx, type Editor } from '@milkdown/kit/core'
import type { Node } from '@milkdown/kit/prose/model'
import { Selection, TextSelection } from '@milkdown/kit/prose/state'
import { Transform } from '@milkdown/kit/prose/transform'
import { AIChatQSDataTypeEnum, type AIChatQSData, type ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { aiMentionCustomId } from '../components/aiMilkdownInput/aiMilkdownMention/aiMentionPlugin'
import { aiCodeBlockCustomId } from '../components/aiMilkdownInput/aiCodeBlock/aiCustomCodeBlockPlugin'
import { aiResourceReferenceCustomId } from '../components/aiMilkdownInput/aiMilkdownResourceReference/aiResourceReferencePlugin'
import { isMilkdownPopupOpen } from '../components/aiMilkdownInput/panelMutex'

const attachments = new Set(['image', aiMentionCustomId, aiCodeBlockCustomId, aiResourceReferenceCustomId])

// 历史问题的 Markdown 还包含提交时附加的资料。回填保留正文格式，不重新引用旧附件。
function questionDocument(editor: Editor, question?: AIChatQSData) {
  if (question?.type !== AIChatQSDataTypeEnum.QUESTION || question.interactionMetadata) return
  const display = question.extraValue?.showQS
  const text = typeof display === 'string' && display.trim() ? display : question.data
  if (!text?.trim()) return
  let doc: Node
  try {
    doc = editor.action((ctx) => ctx.get(parserCtx)(text))
  } catch {
    // 跳过无法解析的历史提问，继续查找下一条可回填的内容。
    return
  }
  if (!doc) return
  const tr = new Transform(doc)
  doc.descendants((node, pos, parent) => {
    let attachmentLine = parent === doc && node.type.name === 'paragraph'
    if (attachmentLine) {
      node.forEach((child) => {
        if (!attachments.has(child.type.name) && !(child.isText && !child.text?.trim())) attachmentLine = false
      })
    }
    if (!attachmentLine && !attachments.has(node.type.name)) return
    tr.delete(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize))
    return false
  })
  if (tr.doc.textContent.trim()) return tr.doc
}

type InputHistory = {
  tokens: string[]
  index: number
  draft: Node
  cursor: number
  shown: Node
}

export function useChatInputHistory(sessionId: string, getState: () => ChatStoreState) {
  const history = useRef<InputHistory>()
  useLayoutEffect(() => {
    return () => {
      history.current = undefined
    }
  }, [sessionId, getState])

  return async (event: KeyboardEvent, editor?: Editor) => {
    const up = event.key === 'ArrowUp'
    if (
      !sessionId ||
      editor?.status !== EditorStatus.Created ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      isMilkdownPopupOpen()
    )
      return

    const view = editor.action((ctx) => ctx.get(editorViewCtx))
    if (view.isDestroyed || view.composing || !view.editable || event.target !== view.dom) return
    const { doc, selection } = view.state
    if (!(selection instanceof TextSelection) || !selection.empty) return
    if (history.current?.shown !== doc) history.current = undefined
    if (!up && !history.current) return

    // 两段文字之间、同段自动折行处，都交给编辑器移动光标。
    const edge = up ? Selection.atStart(doc) : Selection.atEnd(doc)
    if (!selection.$from.sameParent(edge.$from) || !view.endOfTextblock(up ? 'up' : 'down')) return
    if (!history.current) {
      // 暂时移除尚未保存的图片会中断回写，也不能绕过锁定资料的删除限制。
      let blocked = false
      doc.descendants((node) => {
        if (node.attrs.lock || node.attrs.src?.startsWith('blob:')) blocked = true
      })
      if (blocked) return
      const { chatElements, items } = getState()
      const tokens = chatElements
        .filter(({ token }) => items[token]?.type === AIChatQSDataTypeEnum.QUESTION)
        .map(({ token }) => token)
      if (!tokens.length) return
      history.current = { tokens, index: tokens.length, draft: doc, cursor: selection.from, shown: doc }
    }

    event.preventDefault()
    const step = up ? -1 : 1
    const previous = history.current
    const next = { ...previous, index: previous.index + step }
    if (next.index < 0) return
    history.current = next
    const { contents } = globalSessionEngine.ensureSession(sessionId).rawData
    let target: Node | undefined
    while (next.index >= 0 && next.index < next.tokens.length) {
      const token = next.tokens[next.index]
      let question = contents.get(token)
      if (!question) {
        const rows = await globalSessionEngine.persistGetSessionContents(sessionId, [token])
        // 读取期间可能切换会话、继续翻页、移动光标或编辑了草稿。
        if (history.current !== next) return
        if (
          view.isDestroyed ||
          view.composing ||
          view.state.doc !== doc ||
          !view.state.selection.eq(selection) ||
          isMilkdownPopupOpen()
        ) {
          history.current = undefined
          return
        }
        question = rows[0]?.content
      }
      target = questionDocument(editor, question)
      if (target) break
      next.index += step
    }
    if (next.index < 0) {
      history.current = previous.index === previous.tokens.length ? undefined : previous
      return
    }
    const restore = !target
    const tr = view.state.tr.replaceWith(0, doc.content.size, (target ?? next.draft).content)
    tr.setSelection(restore ? TextSelection.create(tr.doc, next.cursor) : Selection.atEnd(tr.doc))
    view.dispatch(tr.scrollIntoView())
    history.current = restore ? undefined : { ...next, shown: view.state.doc }
  }
}
