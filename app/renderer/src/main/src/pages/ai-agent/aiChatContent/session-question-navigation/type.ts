import type { AIReActChatContentsRef } from '@/pages/ai-re-act/aiReActChatContents/AIReActChatContentsType'

export interface SessionQuestionNavigationProps extends Pick<AIReActChatContentsRef, 'scrollToItemIndex'> {
  visibleQuestions: ReadonlySet<string>
}
