import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { AIChatQSDataTypeEnum } from '@/pages/ai-re-act/hooks/aiRender'
import { AITriageChatContent } from '../AITriageChat'
import type { AITriageChatContentProps } from '../type'

vi.mock('../../aiMilkdownInput/AIMilkdownInput', () => ({ AIMilkdownInput: () => <textarea /> }))
vi.mock('../../aiMilkdownInput/utils', () => ({}))
vi.mock('../../../utils', () => ({}))
vi.mock('../../../useContext/useStore', () => ({ default: () => ({}) }))
vi.mock('../../../useContext/useDispatcher', () => ({ default: () => ({}) }))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({ CopyComponents: () => null }))

it('进入和退出编辑时保留同一问题观察节点，定位描边仍贴合气泡', () => {
  const props: AITriageChatContentProps = {
    renderNum: 0,
    chatDataStoreKey: 'aiChatDataStore',
    itemData: {
      id: 'question',
      type: AIChatQSDataTypeEnum.QUESTION,
      chatType: 'reAct',
      data: '用户问题',
      Timestamp: 1,
      AIService: '',
      AIModelName: '',
    },
  }
  const { container } = render(<AITriageChatContent {...props} />)
  const question = container.querySelector('[data-question-item]')
  const bubble = screen.getByText('用户问题')
  expect(bubble.hasAttribute('data-question-bubble')).toBe(true)
  expect(bubble.parentElement?.closest('[data-question-item]')).toBe(question)
  expect(question).not.toBeNull()

  fireEvent.click(screen.getByRole('button'))
  expect(screen.getByRole('textbox').closest('[data-question-item]')).toBe(question)
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(screen.getByText('用户问题').closest('[data-question-item]')).toBe(question)
})
