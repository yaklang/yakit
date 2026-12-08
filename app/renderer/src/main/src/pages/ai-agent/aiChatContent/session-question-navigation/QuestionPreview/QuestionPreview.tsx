import { useEffect, useState } from 'react'
import type { FC } from 'react'
import { AIChatQSDataTypeEnum } from '@/pages/ai-re-act/hooks/aiRender'
import type { AIChatQSData, ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'
import { AIStreamContentType, AI_STREAM_THOUGHT_NODE_ID } from '@/pages/ai-re-act/hooks/defaultConstant'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import type { QuestionPreviewProps } from './type'
import styles from './QuestionPreview.module.scss'

const answerNodes = new Set(['directly_answer', 're-act-loop-answer-payload', 'result'])
const summaryLimit = 512

// 优先使用界面展示的问题文本，缺失时使用原始提问。
export const getQuestionText = (content?: AIChatQSData) => {
  if (content?.type !== AIChatQSDataTypeEnum.QUESTION) return ''
  const displayText = content.extraValue?.showQS
  return typeof displayText === 'string' && displayText.trim() ? displayText : content.data
}

// 从当前问题遍历到下一个问题，收集本轮回答的 token，包括分组和任务中的回答。
const getAnswerTokens = (state: ChatStoreState, questionToken: string) => {
  const tokens: string[] = []
  const visit = (token: string) => {
    const item = state.items[token]
    if (item) {
      if (
        item.type === AIChatQSDataTypeEnum.RESULT ||
        (item.type === AIChatQSDataTypeEnum.STREAM && (!item.nodeId || answerNodes.has(item.nodeId)))
      ) {
        tokens.push(token)
      }
      return
    }
    const children = state.groups[token]?.childrenTokens ?? state.tasks[token]?.childrenTokens
    children?.forEach(visit)
  }
  const start = state.chatElements.findIndex(({ token }) => token === questionToken)
  if (start < 0) return tokens
  for (let i = start + 1; i < state.chatElements.length; i++) {
    const { token } = state.chatElements[i]
    if (state.items[token]?.type === AIChatQSDataTypeEnum.QUESTION) break
    visit(token)
  }
  return tokens
}

// 提取最终结果或流式回答的正文，跳过思考过程与工具调用。
const getAnswerText = (content?: AIChatQSData) => {
  if (content?.type === AIChatQSDataTypeEnum.RESULT) return content.data
  if (content?.type !== AIChatQSDataTypeEnum.STREAM) return ''
  const { NodeId, ContentType, CallToolID } = content.data
  if (NodeId === AI_STREAM_THOUGHT_NODE_ID || CallToolID) return ''
  return answerNodes.has(NodeId) || ContentType === AIStreamContentType.TEXT_MARKDOWN ? content.data.content : ''
}

const QuestionPreview: FC<QuestionPreviewProps> = ({ token, fallbackTitle }) => {
  const store = useCurrentStore()
  const sessionId = useCurrentSessionId()
  const rawData = useCurrentRawData()
  const questionText = getQuestionText(rawData.contents.get(token))
  const [loadedTitle, setLoadedTitle] = useState('')
  const [summary, setSummary] = useState('')

  useEffect(() => {
    const tokens = getAnswerTokens(store.getState(), token).reverse()
    const missing: string[] = []
    let text = ''
    for (const id of tokens) {
      const content = rawData.contents.get(id)
      if (!content) missing.push(id)
      text = getAnswerText(content).trimStart()
      if (text) break
    }
    const showExcerpt = (answer: string) => {
      if (answer.length <= summaryLimit) {
        setSummary(answer)
        return
      }
      // 最后一个码元若是代理对的开头，将整个字符留在摘要之外。
      const end = answer.codePointAt(summaryLimit - 1)! > 0xffff ? summaryLimit - 1 : summaryLimit
      setSummary(answer.slice(0, end) + '…')
    }
    showExcerpt(text)
    const missingTokens = questionText ? missing : [token, ...missing]
    if (!sessionId || !missingTokens.length) return
    let cancelled = false
    void globalSessionEngine.persistGetSessionContents(sessionId, missingTokens).then((rows) => {
      if (cancelled) return
      const saved = new Map(rows.map((row) => [row.token, row.content]))
      if (!questionText) setLoadedTitle(getQuestionText(saved.get(token)))
      const latest = missing.map((id) => getAnswerText(saved.get(id)).trimStart()).find(Boolean)
      if (latest) showExcerpt(latest)
    })
    return () => {
      cancelled = true
    }
  }, [token, store, rawData, sessionId, questionText])

  return (
    <div className={styles.preview}>
      <div className={styles.question}>{questionText || loadedTitle || fallbackTitle}</div>
      {summary && <div className={styles.answer}>{summary}</div>}
    </div>
  )
}

export default QuestionPreview
