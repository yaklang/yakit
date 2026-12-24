import React from 'react'
import get from 'lodash/get'
import type * as AIReActChatModule from '../AIReActChat'
import type { AIReActChatRefProps } from '../AIReActChatType'
import type { AIHandleStartResProps } from '../AIReActChatType'
import type { AIReactChatTextareaProps } from '../aiReactChatTextarea/type'
import type {
  AIReActChatContentsPProps,
  AIReActChatContentsRef,
} from '../../aiReActChatContents/AIReActChatContentsType'
import type { AIChatQSData } from '../../hooks/aiRender'
import type { SessionContentItem } from '../../hooks/persist/type'
import { compileReactModule } from '@/utils/__test__/helpers/compileReactModule'
import enLayout from '@/locales/en/layout.json'
import zhLayout from '@/locales/zh/layout.json'
import enYakitUi from '@/locales/en/yakitUi.json'
import zhYakitUi from '@/locales/zh/yakitUi.json'
import enAiAgent from '@/locales/en/aiAgent.json'
import zhAiAgent from '@/locales/zh/aiAgent.json'
import type * as OutlineIcons from '@yakit-libs/yakit-ui-icons/outline'
import styles from '../AIReActChat.module.scss'

const { scrollToItemIndex, locale, formattedSetting, latestSetting, persistGetSessionContents } = vi.hoisted(() => ({
  scrollToItemIndex: vi.fn(),
  persistGetSessionContents: vi.fn<(sessionId: string, tokens: string[]) => Promise<SessionContentItem[]>>(),
  locale: { language: 'zh' },
  formattedSetting: { value: {} as Record<string, unknown> },
  latestSetting: { value: {} as Record<string, unknown> },
}))
const chat = vi.hoisted(() => ({
  width: 1024,
  activeChat: undefined as { SessionID: string; isDraftSession?: boolean } | undefined,
  setValue: vi.fn(),
  prepare: vi.fn<() => { attachedResourceInfo: undefined } | undefined>(() => ({ attachedResourceInfo: undefined })),
  pendingChat: undefined as
    | {
        status: 'connecting' | 'failed'
        error?: string
        retry?: () => void
        data?: { request: { TimelineSessionID: string }; rawData: { contents: Map<string, unknown> } }
      }
    | undefined,
  onStart: vi.fn(),
  onSend: vi.fn(),
}))

// CI 的根配置将样式模块替换为空对象，为测试使用的类名提供稳定映射。
vi.mock('../AIReActChat.module.scss', () => ({
  default: {
    'chat-layout-wrapper': 'chat-layout-wrapper',
    'notify-icon': 'notify-icon',
    'notify-icon-error': 'notify-icon-error',
    'notify-icon-yellow': 'notify-icon-yellow',
  },
}))
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChatStore } from '../../hooks/chatStore'
import { AIChatQSDataTypeEnum } from '../../hooks/aiRender'
import { AIStreamContentType, AI_STREAM_THOUGHT_NODE_ID } from '../../hooks/defaultConstant'
import { AINotifyType } from '../../hooks/grpcApi'
import emiter from '@/utils/eventBus/eventBus'
import { isCommunityEdition } from '@/utils/envfile'

let isLogin: boolean
let chatStore: ReturnType<typeof createChatStore>
let rawData: { contents: Map<string, AIChatQSData> }

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  isLogin = true
  chatStore = createChatStore()
  rawData = { contents: new Map() }
  vi.clearAllMocks()
  persistGetSessionContents.mockReset().mockResolvedValue([])
  chat.activeChat = undefined
  chat.pendingChat = undefined
  chat.width = 1024
  chat.onStart.mockReturnValue('stream-token')
  chat.onSend.mockReturnValue(true)
  chat.prepare.mockReturnValue({ attachedResourceInfo: undefined })
  locale.language = 'zh'
  formattedSetting.value = {}
  latestSetting.value = {}
  vi.mocked(isCommunityEdition).mockReturnValue(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

vi.mock('@/utils/envfile', () => ({ isCommunityEdition: vi.fn(() => true) }))
vi.mock('@/pages/pluginHub/hooks/useListenWidth', () => ({ default: () => chat.width }))

vi.mock('ahooks', async () => {
  const actual = await vi.importActual('ahooks')
  return {
    ...actual,
    useInViewport: () => [true],
  }
})

vi.mock('@/store', () => ({
  useStore: (selector: (state: { userInfo: { isLogin: boolean } }) => boolean) => selector({ userInfo: { isLogin } }),
}))

vi.mock('@/pages/ai-agent/useContext/useStore', () => ({
  default: () => ({ activeChat: chat.activeChat, pendingChat: chat.pendingChat, setting: {} }),
}))

vi.mock('@/pages/ai-agent/useContext/useDispatcher', () => ({
  default: () => ({
    setActiveChat: vi.fn(),
    getSetting: () => latestSetting.value,
    onStart: chat.onStart,
    onSend: chat.onSend,
  }),
}))

vi.mock('@/pages/ai-agent/utils', () => ({
  createActiveChatSessionId: () => 'client-session',
  formatAIAgentSetting: (setting: Record<string, unknown>) => ({ ...setting, ...formattedSetting.value }),
  getAIReActRequestParams: chat.prepare,
  omitCommandRulesParams: (params: Record<string, unknown>) => params,
  withConfirmedCommandRules: <T,>(
    run: (rules: { DisableCommandSecurityRules: boolean; DisableBuiltinSyntaxFlowRules: boolean }) => T,
  ) => run({ DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: false }),
  withConfirmedEnableFunctionCallMode: <T,>(run: (mode: boolean | undefined) => T) => run(undefined),
}))

vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit: vi.fn() } }))

vi.mock('../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => chatStore,
  useCurrentRawData: () => rawData,
}))
vi.mock('../../hooks/useCurrentSessionId', () => ({ default: () => chat.activeChat?.SessionID || 'test-session' }))
vi.mock('../../hooks/useSessionId', () => ({ default: () => ({ getSession: () => 'test-session' }) }))
vi.mock('../../hooks/useAINodeLabel', () => ({ default: () => ({ nodeLabel: '' }) }))
vi.mock('../../hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    ensureSession: () => ({ store: {} }),
    setActiveShowSession: vi.fn(),
    persistGetSessionContents,
  },
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({
    type,
    icon,
    children,
    ...props
  }: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
    type: string
    icon?: React.ReactNode
  }) => (
    <button {...props} data-type={type}>
      {icon}
      {children}
    </button>
  ),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: (namespaces: string[]) => ({
    t: (key: string) => {
      const resources =
        locale.language === 'en'
          ? { layout: enLayout, yakitUi: enYakitUi, aiAgent: enAiAgent }
          : { layout: zhLayout, yakitUi: zhYakitUi, aiAgent: zhAiAgent }
      return namespaces.map((namespace) => get(resources, `${namespace}.${key}`)).find(Boolean) ?? key
    },
  }),
}))

vi.mock('@yakit-libs/yakit-ui-icons/outline', async (importOriginal) => ({
  ...(await importOriginal<typeof OutlineIcons>()),
  HourglassOutlined: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} data-testid="hourglass-icon" />,
  ExclamationOutlined: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} data-testid="exclamation-icon" />,
  ExclamationCircleOutlined: (props: React.SVGProps<SVGSVGElement>) => (
    <svg {...props} data-testid="exclamation-circle-icon" />
  ),
}))

let reportVisibleQuestions: AIReActChatContentsPProps['onVisibleQuestionsChange']

vi.mock('../../aiReActChatContents/AIReActChatContents', () => ({
  AIReActChatContents: React.forwardRef<AIReActChatContentsRef, AIReActChatContentsPProps>((props, ref) => {
    React.useImperativeHandle(ref, () => ({ scrollToItemIndex }), [])
    reportVisibleQuestions = props.onVisibleQuestionsChange
    return <div data-testid="chat-contents" />
  }),
}))
vi.mock('../aiReActChatHeader/AIReActChatHeader', () => ({
  AIReActChatHeader: ({ scrollToItemIndex }: Partial<AIReActChatContentsRef>) => (
    <button data-testid="chat-header" onClick={() => scrollToItemIndex?.(3, 'smooth')}>
      定位任务
    </button>
  ),
}))
vi.mock('../aiReactChatTextarea/AIReactChatTextarea', () => ({
  AIReactChatTextarea: React.forwardRef<unknown, AIReactChatTextareaProps>(({ handleSubmit }, ref) => {
    const [value, setValue] = React.useState('question')
    React.useImperativeHandle(ref, () => ({
      setValue: (next: string) => {
        chat.setValue(next)
        setValue(next)
      },
      setMention: vi.fn(),
    }))
    return (
      <div data-testid="chat-textarea">
        <input aria-label="问题" value={value} onChange={(event) => setValue(event.target.value)} />
        <button onClick={() => handleSubmit({ qs: value, sessionId: 'draft' })}>提交问题</button>
      </div>
    )
  }),
}))
vi.mock('../aiToDoListWrapper/AIToDoListWrapper', () => ({
  AIToDoListWrapper: () => <div data-testid="todo-list" />,
}))
vi.mock('@/pages/ai-agent/components/aiTaskQuery/AITaskQuery', () => ({
  AITaskQuery: () => null,
}))
vi.mock('@/pages/ai-agent/aiAgentChat/AIAgentChat', () => ({
  AIReActTaskChatReview: () => null,
}))
vi.mock('../AIReActComponent', () => ({
  ChevrondownButton: () => <span data-testid="expand-button" />,
}))
vi.mock('../../aiRightPanel/AIRightPanel', () => ({
  AIRightPanel: () => <div data-testid="right-panel" />,
}))

const { AIReActChat } = await compileReactModule<typeof AIReActChatModule>(import.meta.url, '../AIReActChat.tsx')

const baseProps = {
  showFreeChat: true,
  showAIRightPanel: true,
  setShowFreeChat: vi.fn(),
  startRequest: vi.fn(),
}

const addQuestion = (token: string, text: string, options: { isHistory?: boolean; showQS?: string } = {}) => {
  const content: AIChatQSData = {
    id: token,
    type: AIChatQSDataTypeEnum.QUESTION,
    chatType: 'reAct',
    data: text,
    Timestamp: 1,
    AIService: '',
    AIModelName: '',
    extraValue: options.showQS === undefined ? undefined : { showQS: options.showQS },
  }
  rawData.contents.set(token, content)
  chatStore.getState().dispatchStreamingNode({
    chatType: 'reAct',
    node: { token, kind: 'item', type: AIChatQSDataTypeEnum.QUESTION, isHistory: options.isHistory },
  })
  return content
}

const addAnswer = (
  token: string,
  text: string,
  nodeId?: string,
  {
    parentTaskId,
    contentType = AIStreamContentType.TEXT_MARKDOWN,
    callToolId = '',
  }: { parentTaskId?: string; contentType?: AIStreamContentType; callToolId?: string } = {},
) => {
  const chatType = parentTaskId ? 'task' : 'reAct'
  const base = {
    id: token,
    chatType,
    TaskId: parentTaskId,
    Timestamp: 1,
    AIService: '',
    AIModelName: '',
  } as const
  const content: AIChatQSData = nodeId
    ? {
        ...base,
        type: AIChatQSDataTypeEnum.STREAM,
        data: {
          CallToolID: callToolId,
          EventUUID: token,
          NodeId: nodeId,
          NodeIdVerbose: { Zh: '', En: '' },
          status: 'start',
          content: text,
          ContentType: contentType,
        },
      }
    : { ...base, type: AIChatQSDataTypeEnum.RESULT, data: text }
  rawData.contents.set(token, content)
  chatStore.getState().dispatchStreamingNode({
    chatType,
    parentTaskId,
    node: {
      token,
      kind: 'item',
      type: content.type,
      nodeId: contentType === AIStreamContentType.DEFAULT ? nodeId : undefined,
    },
  })
  return content
}

const addNavigationPadding = () => {
  const state = chatStore.getState()
  const count = state.chatElements.filter(
    ({ token }) => state.items[token]?.type === AIChatQSDataTypeEnum.QUESTION,
  ).length
  for (let index = count; index < 3; index++) addQuestion(`padding-${index}`, `补充问题 ${index}`)
}

const renderNavigation = () => {
  addNavigationPadding()
  return render(<AIReActChat {...baseProps} />)
}

describe('AIReActChat', () => {
  it('宽度达到 880px 且至少三个问题时显示导航，动态隐藏时移除占位', () => {
    chat.width = 880
    addQuestion('first', '问题一')
    addQuestion('second', '问题二')
    const view = render(<AIReActChat {...baseProps} />)
    const expectNoNavigation = () => {
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
      expect(view.container.querySelector('.chat-layout-wrapper')?.previousElementSibling).toBeNull()
    }
    expectNoNavigation()
    expect(reportVisibleQuestions).toEqual(expect.any(Function))

    chat.width = 879
    view.rerender(<AIReActChat {...baseProps} title="窄窗口" />)
    act(() => addQuestion('third', '问题三'))
    expectNoNavigation()
    expect(reportVisibleQuestions).toBeUndefined()

    chat.width = 880
    view.rerender(<AIReActChat {...baseProps} title="宽窗口" />)
    expect(within(screen.getByRole('navigation')).getAllByRole('button')).toHaveLength(3)
    expect(reportVisibleQuestions).toEqual(expect.any(Function))

    act(() => chatStore.setState({ chatElements: chatStore.getState().chatElements.slice(0, 2) }))
    expectNoNavigation()
    act(() => addQuestion('fourth', '问题四'))
    expect(within(screen.getByRole('navigation')).getAllByRole('button')).toHaveLength(3)

    chat.width = 879
    view.rerender(<AIReActChat {...baseProps} title="再次缩窄" />)
    expectNoNavigation()
    expect(reportVisibleQuestions).toBeUndefined()
  })

  it('随聊天视口变化更新所有可见问题的导航标记', () => {
    addQuestion('first', '问题一')
    addQuestion('second', '问题二')
    renderNavigation()
    const first = screen.getByRole('button', { name: '问题一' })
    const second = screen.getByRole('button', { name: '问题二' })
    act(() => reportVisibleQuestions?.(new Set(['first', 'second'])))
    expect(first).toHaveAttribute('data-visible', 'true')
    expect(second).toHaveAttribute('data-visible', 'true')
    act(() => reportVisibleQuestions?.(new Set(['second'])))
    expect(first).not.toHaveAttribute('data-visible')
    expect(second).toHaveAttribute('data-visible', 'true')
  })

  it('问题导航按上下溢出状态显示滚动渐变', () => {
    renderNavigation()
    const navigation = screen.getByRole('navigation')
    expect(navigation).not.toHaveAttribute('data-fade-top')
    expect(navigation).not.toHaveAttribute('data-fade-bottom')
    Object.defineProperties(navigation, {
      clientHeight: { value: 100, configurable: true },
      scrollHeight: { value: 200, configurable: true },
      scrollTop: { value: 0, writable: true, configurable: true },
    })

    fireEvent.scroll(navigation)
    expect(navigation).not.toHaveAttribute('data-fade-top')
    expect(navigation).toHaveAttribute('data-fade-bottom', 'true')
    fireEvent.scroll(navigation, { target: { scrollTop: 50 } })
    expect(navigation).toHaveAttribute('data-fade-top', 'true')
    expect(navigation).toHaveAttribute('data-fade-bottom', 'true')
    fireEvent.scroll(navigation, { target: { scrollTop: 100 } })
    expect(navigation).toHaveAttribute('data-fade-top', 'true')
    expect(navigation).not.toHaveAttribute('data-fade-bottom')

    Object.defineProperty(navigation, 'scrollHeight', { value: 100 })
    fireEvent.scroll(navigation, { target: { scrollTop: 0 } })
    expect(navigation).not.toHaveAttribute('data-fade-top')
    expect(navigation).not.toHaveAttribute('data-fade-bottom')
  })

  it('会话问题导航紧邻聊天布局并位于其左侧', () => {
    addQuestion('question-1', '第一个问题')
    const { container } = renderNavigation()
    const navigation = container.querySelector('.chat-layout-wrapper')?.previousElementSibling
    expect(navigation).toContainElement(screen.getByRole('button', { name: '第一个问题' }))
  })

  it('仅列出用户问题，显示原始问题文本并按消息标识分别定位重复提问', () => {
    addQuestion('question-1', '带上下文的问题', { showQS: '重复问题' })
    chatStore.getState().dispatchStreamingNode({
      chatType: 'reAct',
      node: { token: 'answer-1', kind: 'item', type: AIChatQSDataTypeEnum.RESULT },
    })
    addQuestion('question-2', '重复问题')
    chatStore.getState().dispatchStreamingNode({
      chatType: 'reAct',
      node: { token: 'questionnaire', kind: 'item', type: AIChatQSDataTypeEnum.UI_QUESTION },
    })
    renderNavigation()
    expect(within(screen.getByRole('navigation')).getAllByRole('button')).toHaveLength(3)
    const questions = screen.getAllByRole('button', { name: '重复问题' })
    fireEvent.click(questions[0])
    fireEvent.click(questions[1])
    expect(scrollToItemIndex.mock.calls).toEqual([
      [0, 'auto'],
      [2, 'auto'],
    ])
    expect(screen.queryByRole('button', { name: '带上下文的问题' })).not.toBeInTheDocument()
  })

  it('问题标记可通过回车和空格定位', () => {
    addQuestion('keyboard', '键盘定位')
    renderNavigation()
    const marker = screen.getByRole('button', { name: '键盘定位' })
    expect(marker.tagName).toBe('DIV')
    expect(marker.tabIndex).toBe(0)
    fireEvent.keyDown(marker, { key: 'Enter' })
    fireEvent.keyDown(marker, { key: ' ' })
    expect(scrollToItemIndex.mock.calls).toEqual([
      [0, 'auto'],
      [0, 'auto'],
    ])
  })

  it('前插历史和临时问题标识替换后使用最新列表索引定位', () => {
    addQuestion('temporary-question', '当前问题')
    renderNavigation()
    act(() => addQuestion('older-question', '历史问题', { isHistory: true }))
    act(() => {
      const content = rawData.contents.get('temporary-question')!
      rawData.contents.set('confirmed-question', { ...content, id: 'confirmed-question' })
      rawData.contents.delete('temporary-question')
      chatStore.getState().replaceItemToken('temporary-question', 'confirmed-question')
    })
    fireEvent.click(screen.getByRole('button', { name: '当前问题' }))
    expect(scrollToItemIndex).toHaveBeenLastCalledWith(1, 'auto')
    fireEvent.click(screen.getByRole('button', { name: '历史问题' }))
    expect(scrollToItemIndex).toHaveBeenLastCalledWith(0, 'auto')
    expect(screen.getAllByRole('button', { name: '当前问题' })).toHaveLength(1)
  })

  it('每次打开预览时按 token 补读历史标题，点击方块定位消息', async () => {
    const content = addQuestion('older-question', '已缓存的历史问题')
    addQuestion('another-question', '另一个历史问题')
    rawData.contents.clear()
    persistGetSessionContents.mockResolvedValue([{ token: 'older-question', content }])
    renderNavigation()
    expect(persistGetSessionContents).not.toHaveBeenCalled()
    const [marker] = within(screen.getByRole('navigation')).getAllByRole('button')
    fireEvent.mouseEnter(marker)
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText('已缓存的历史问题')).toBeInTheDocument()
    expect(persistGetSessionContents).toHaveBeenCalledWith('test-session', ['older-question'])
    fireEvent.mouseLeave(marker)
    await waitFor(() => expect(preview).not.toBeInTheDocument())
    persistGetSessionContents.mockResolvedValue([])
    fireEvent.focus(marker)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(marker.getAttribute('aria-label')!)
    expect(persistGetSessionContents).toHaveBeenCalledTimes(2)
    fireEvent.click(marker)
    expect(scrollToItemIndex).toHaveBeenLastCalledWith(0, 'auto')
  })

  it('切换会话后更新问题列表，迟到的历史正文不会覆盖新会话同标识问题', async () => {
    let finish!: (rows: SessionContentItem[]) => void
    const oldContent = addQuestion('shared-question', '旧会话问题')
    rawData.contents.clear()
    persistGetSessionContents.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const view = renderNavigation()
    fireEvent.focus(within(screen.getByRole('navigation')).getAllByRole('button')[0])
    await waitFor(() => expect(persistGetSessionContents).toHaveBeenCalledOnce())

    chat.activeChat = { SessionID: 'next-session' }
    chatStore = createChatStore()
    rawData = { contents: new Map() }
    addQuestion('shared-question', '新会话问题')
    addNavigationPadding()
    view.rerender(<AIReActChat {...baseProps} title="新会话" />)
    fireEvent.focus(screen.getByRole('button', { name: '新会话问题' }))
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText('新会话问题')).toBeInTheDocument()

    await act(async () => finish([{ token: 'shared-question', content: oldContent }]))
    expect(preview).toHaveTextContent('新会话问题')
    expect(preview).not.toHaveTextContent('旧会话问题')
    fireEvent.click(screen.getByRole('button', { name: '新会话问题' }))
    expect(scrollToItemIndex).toHaveBeenLastCalledWith(0, 'auto')
  })

  it.each([
    ['第一轮问题', '第一轮回答摘要', '第二轮回答摘要'],
    ['第二轮问题', '第二轮回答摘要', '第一轮回答摘要'],
  ])('悬停 %s 时上方显示问题、下方显示本轮回答', async (question, answer, otherAnswer) => {
    addQuestion('question-1', '第一轮问题')
    addAnswer('answer-1', '第一轮回答摘要')
    addQuestion('question-2', '第二轮问题')
    addAnswer('answer-2', '第二轮回答摘要')
    renderNavigation()

    fireEvent.mouseEnter(screen.getByRole('button', { name: question }))
    const preview = await screen.findByRole('tooltip')
    const questionText = within(preview).getByText(question)
    const answerText = await within(preview).findByText(answer)
    expect(questionText.compareDocumentPosition(answerText) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(preview).queryByText(otherAnswer)).not.toBeInTheDocument()
  })

  it.each([
    ['刚好达到上限', 'a'.repeat(510) + '😀', 'a'.repeat(510) + '😀'],
    ['完整 emoji 后超出上限', 'a'.repeat(510) + '😀b', 'a'.repeat(510) + '😀…'],
    ['emoji 跨越上限', 'a'.repeat(511) + '😀', 'a'.repeat(511) + '…'],
  ])('回答摘要在%s时按完整字符截断', async (_, answer, expected) => {
    addQuestion('question', '摘要边界')
    addAnswer('answer', answer)
    renderNavigation()

    fireEvent.mouseEnter(screen.getByRole('button', { name: '摘要边界' }))
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText(expected)).toBeInTheDocument()
  })

  it('从任务分组中取最新回答，跳过随后出现的思考和工具输出', async () => {
    addQuestion('question', '任务问题')
    const parentTaskId = 'task'
    chatStore.getState().dispatchStreamingNode({
      chatType: 'task',
      node: { kind: 'task', token: parentTaskId, type: AIChatQSDataTypeEnum.TASK_NODE_GROUP },
    })
    // 连续的同类默认流由真实 store 合并为任务下的分组。
    const grouped = { parentTaskId, contentType: AIStreamContentType.DEFAULT }
    addAnswer('first', '较早的分组回答', 'directly_answer', grouped)
    addAnswer('last', '最终分组回答', 'directly_answer', grouped)
    addAnswer('thought', '思考过程', AI_STREAM_THOUGHT_NODE_ID, { parentTaskId })
    addAnswer('tool', '工具输出', 'tool-output', { parentTaskId, callToolId: 'tool-call' })
    renderNavigation()

    fireEvent.mouseEnter(screen.getByRole('button', { name: '任务问题' }))
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText('最终分组回答')).toBeInTheDocument()
    expect(preview).not.toHaveTextContent('思考过程')
    expect(preview).not.toHaveTextContent('工具输出')
    expect(persistGetSessionContents).not.toHaveBeenCalled()
  })

  it('先展示内存中的较早回答，补读完成后替换为同轮最新回答', async () => {
    addQuestion('question', '有多条回答的问题')
    addAnswer('older', '较早回答')
    const latest = addAnswer('latest', '最新回答')
    rawData.contents.delete(latest.id)
    let finish!: (rows: SessionContentItem[]) => void
    persistGetSessionContents.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    renderNavigation()

    fireEvent.mouseEnter(screen.getByRole('button', { name: '有多条回答的问题' }))
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText('较早回答')).toBeInTheDocument()
    expect(persistGetSessionContents.mock.calls).toEqual([['test-session', [latest.id]]])

    await act(async () => finish([{ token: latest.id, content: latest }]))
    expect(preview).toHaveTextContent('最新回答')
    expect(preview).not.toHaveTextContent('较早回答')
  })

  it('尚无回答的问题预览仅显示本轮问题', async () => {
    addQuestion('answered-question', '已回答问题')
    addAnswer('previous-answer', '上一轮的回答')
    addQuestion('unanswered-question', '等待回答的问题')
    addQuestion('next-question', '下一轮问题')
    addAnswer('next-answer', '下一轮的回答')
    renderNavigation()

    fireEvent.mouseEnter(screen.getByRole('button', { name: '等待回答的问题' }))
    const preview = await screen.findByRole('tooltip')
    expect(preview).toHaveTextContent('等待回答的问题')
    expect(preview).not.toHaveTextContent('上一轮的回答')
    expect(preview).not.toHaveTextContent('下一轮的回答')
    expect(persistGetSessionContents).not.toHaveBeenCalled()
  })

  it('问题和回答均已回收时，只用一次查询补读当前轮次的预览', async () => {
    const question = addQuestion('question-1', '历史问题')
    const answer = addAnswer('answer-1', '历史回答')
    addQuestion('question-2', '另一轮问题')
    addAnswer('answer-2', '另一轮回答')
    rawData.contents.clear()
    persistGetSessionContents.mockResolvedValue([
      { token: 'answer-1', content: answer },
      { token: 'question-1', content: question },
    ])
    renderNavigation()
    expect(persistGetSessionContents).not.toHaveBeenCalled()

    fireEvent.mouseEnter(within(screen.getByRole('navigation')).getAllByRole('button')[0])
    const preview = within(await screen.findByRole('tooltip'))
    expect(await preview.findByText('历史问题')).toBeInTheDocument()
    expect(await preview.findByText('历史回答')).toBeInTheDocument()
    expect(persistGetSessionContents.mock.calls).toEqual([['test-session', ['question-1', 'answer-1']]])
  })

  it('仅在悬停时补读对应轮次已回收的回答正文', async () => {
    addQuestion('question-1', '历史问题一')
    const firstAnswer = addAnswer('answer-1', '第一轮历史回答')
    addQuestion('question-2', '历史问题二')
    const secondAnswer = addAnswer('answer-2', '第二轮历史回答')
    rawData.contents.delete('answer-1')
    rawData.contents.delete('answer-2')
    persistGetSessionContents.mockImplementation(async (_sessionId, tokens) =>
      [firstAnswer, secondAnswer]
        .filter(({ id }) => tokens.includes(id))
        .map((content) => ({ token: content.id, content })),
    )
    renderNavigation()
    expect(persistGetSessionContents).not.toHaveBeenCalled()

    fireEvent.mouseEnter(screen.getByRole('button', { name: '历史问题一' }))
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText('第一轮历史回答')).toBeInTheDocument()
    expect(persistGetSessionContents).toHaveBeenCalledWith('test-session', ['answer-1'])
    expect(persistGetSessionContents.mock.calls.flatMap(([, tokens]) => tokens)).not.toContain('answer-2')
    expect(preview).not.toHaveTextContent('第二轮历史回答')
  })

  it.each(['directly_answer', 're-act-loop-answer-payload'])('每次悬停读取 %s 当时的回答正文', async (nodeId) => {
    addQuestion('stream-question', '流式问题')
    const answer = addAnswer('stream-answer', '正在生成', nodeId)
    renderNavigation()
    const marker = screen.getByRole('button', { name: '流式问题' })
    fireEvent.mouseEnter(marker)
    const preview = await screen.findByRole('tooltip')
    expect(await within(preview).findByText('正在生成')).toBeInTheDocument()

    if (answer.type !== AIChatQSDataTypeEnum.STREAM) throw new Error('需要流式回答夹具')
    act(() => {
      answer.data.content = '完整生成的回答摘要'
      answer.data.status = 'end'
      chatStore.getState().incrementNodeVersion('stream-answer', 'item')
    })
    expect(within(preview).getByText('正在生成')).toBeInTheDocument()
    fireEvent.mouseLeave(marker)
    await waitFor(() => expect(preview).not.toBeInTheDocument())
    fireEvent.mouseEnter(marker)
    const reopened = await screen.findByRole('tooltip')
    expect(await within(reopened).findByText('完整生成的回答摘要')).toBeInTheDocument()
  })

  it('异步准备期间切换会话，迟到的受理结果不会清空新会话输入', async () => {
    let finish!: () => void
    const startRequest = vi.fn(
      ({ params }: AIHandleStartResProps) =>
        new Promise<AIHandleStartResProps>((resolve) => {
          finish = () => resolve({ params })
        }),
    )
    const onAfterSubmit = vi.fn()
    chat.activeChat = { SessionID: 'draft', isDraftSession: true }
    const view = render(
      <AIReActChat {...baseProps} startRequest={startRequest} externalParameters={{ onAfterSubmit }} />,
    )
    await act(async () => {})
    fireEvent.change(screen.getByRole('textbox', { name: '问题' }), { target: { value: 'first question' } })
    fireEvent.click(screen.getByRole('button', { name: '提交问题' }))
    expect(onAfterSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: '问题' })).toHaveValue('first question')
    chat.activeChat = { SessionID: 'other-session' }
    view.rerender(<AIReActChat {...baseProps} startRequest={startRequest} externalParameters={{ onAfterSubmit }} />)
    await act(async () => {})
    fireEvent.change(screen.getByRole('textbox', { name: '问题' }), { target: { value: 'new question' } })
    await act(async () => finish())
    expect(chat.onStart).toHaveBeenCalledOnce()
    expect(onAfterSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: '问题' })).toHaveValue('new question')
  })

  it('草稿连接失败后编辑重发仍然新建，并复用原草稿 ID', async () => {
    chat.activeChat = { SessionID: 'failed-draft', isDraftSession: true }
    chat.pendingChat = { status: 'failed', error: 'connect failed', retry: vi.fn() }
    const onAfterSubmit = vi.fn()
    render(
      <AIReActChat
        {...baseProps}
        startRequest={async ({ params }) => ({ params })}
        sendRequest={async ({ params }) => ({ params })}
        externalParameters={{ onAfterSubmit }}
      />,
    )
    await act(async () => {})
    fireEvent.change(screen.getByRole('textbox', { name: '问题' }), { target: { value: 'edited question' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '提交问题' })))
    expect(chat.onStart).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'new',
        sessionId: 'failed-draft',
        params: expect.objectContaining({
          Params: expect.objectContaining({ UserQuery: 'edited question', Attach: false }),
        }),
      }),
    )
    expect(chat.pendingChat.retry).not.toHaveBeenCalled()
    expect(onAfterSubmit).toHaveBeenCalledOnce()
    expect(screen.getByRole('textbox', { name: '问题' })).toHaveValue('')
  })

  it.each([false, true])('提交明确拒绝时保留输入和资源选择 execute=%s', async (execute) => {
    chat.activeChat = { SessionID: 'session', isDraftSession: !execute }
    chatStore.setState({ execute })
    chat.onStart.mockReturnValue(false)
    chat.onSend.mockReturnValue(false)
    const onAfterSubmit = vi.fn()
    render(
      <AIReActChat
        {...baseProps}
        startRequest={async ({ params }) => ({ params })}
        sendRequest={async ({ params }) => ({ params })}
        externalParameters={{ onAfterSubmit }}
      />,
    )
    await act(async () => {})
    chat.setValue.mockClear()
    fireEvent.change(screen.getByRole('textbox', { name: '问题' }), { target: { value: 'keep question' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '提交问题' })))
    expect(execute ? chat.onSend : chat.onStart).toHaveBeenCalledOnce()
    expect(screen.getByRole('textbox', { name: '问题' })).toHaveValue('keep question')
    expect(chat.setValue).not.toHaveBeenCalled()
    expect(onAfterSubmit).not.toHaveBeenCalled()
  })

  it.each([
    [undefined, undefined, 'new', 'client-session'],
    [undefined, 'image-session', 'new', 'image-session'],
    ['history-session', 'image-session', 'resume', 'history-session'],
  ] as const)('提交入口固定会话目标并透传单模型模式 (%s, %s)', async (activeId, imageId, kind, sessionId) => {
    chat.activeChat = activeId ? { SessionID: activeId } : undefined
    latestSetting.value = { SingleModelMode: true }
    const ref = React.createRef<AIReActChatRefProps>()
    const startRequest = vi.fn(({ params }) => Promise.resolve({ params }))
    render(<AIReActChat {...baseProps} ref={ref} startRequest={startRequest} />)

    act(() => ref.current?.handleStart({ qs: 'hello', sessionId: imageId }))

    await waitFor(() => expect(startRequest).toHaveBeenCalledTimes(1))
    expect(startRequest.mock.calls[0][0].params).toMatchObject({
      IsStart: true,
      Params: { SingleModelMode: true, UserQuery: 'hello', TimelineSessionID: sessionId },
    })
    await waitFor(() => expect(chat.onStart).toHaveBeenCalledTimes(1))
    expect(chat.onStart.mock.calls[0][0]).toMatchObject({ kind, sessionId })
  })

  it('连接中阻止重复提交', () => {
    chat.pendingChat = { status: 'connecting' }
    render(<AIReActChat {...baseProps} />)
    fireEvent.click(screen.getByRole('button', { name: '提交问题' }))
    expect(baseProps.startRequest).not.toHaveBeenCalled()
    expect(chat.onSend).not.toHaveBeenCalled()
  })

  it('欢迎页提交后挂载的失败视图通过 pending 回调重试', () => {
    const retry = vi.fn()
    chat.pendingChat = { status: 'failed', error: 'disk full', retry }
    render(<AIReActChat {...baseProps} />)
    expect(screen.getByRole('status')).toHaveTextContent('disk full')
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(baseProps.startRequest).not.toHaveBeenCalled()
  })

  it('重试组件内的提交时保留原新建意图，不受当前历史会话影响', async () => {
    const startRequest = vi.fn(async ({ params }) => ({ params }))
    const ref = React.createRef<AIReActChatRefProps>()
    const result = render(<AIReActChat {...baseProps} startRequest={startRequest} ref={ref} />)
    await act(async () => ref.current?.handleStart({ qs: 'original', sessionId: 'draft' }))
    chat.activeChat = { SessionID: 'other-history' }
    const retry = vi.fn()
    chat.pendingChat = { status: 'failed', error: 'connect failed', retry }
    result.rerender(<AIReActChat {...baseProps} title="changed" startRequest={startRequest} ref={ref} />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '重试' })))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(chat.onStart).toHaveBeenCalledTimes(1)
    expect(startRequest).toHaveBeenCalledTimes(1)
    expect(chat.onStart.mock.calls[0][0]).toMatchObject({
      kind: 'new',
      sessionId: 'draft',
      params: { Params: { TimelineSessionID: 'draft', UserQuery: 'original' } },
    })
  })

  it.each([false, true])('工作树卡片负责展示失败时不重复显示通用重试入口 hasCard=%s', (hasCard) => {
    chat.pendingChat = {
      status: 'failed',
      error: 'worktree failed',
      data: {
        request: { TimelineSessionID: 'pending-coding-session' },
        rawData: { contents: new Map(hasCard ? [['coding-worktree:pending-coding-session', {}]] : []) },
      },
    }
    render(<AIReActChat {...baseProps} />)
    expect(screen.queryByRole('button', { name: '重试' }) !== null).toBe(!hasCard)
    expect(screen.queryByText('worktree failed') !== null).toBe(!hasCard)
  })

  it('已连接会话的自由输入继续经过 sendRequest，不重新建联', async () => {
    chat.activeChat = { SessionID: 'history-session' }
    chatStore.setState({ execute: true })
    const sendRequest = vi.fn(async ({ params }) => ({ params: { ...params, FreeInput: 'prepared question' } }))
    render(<AIReActChat {...baseProps} sendRequest={sendRequest} />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '提交问题' })))
    expect(sendRequest).toHaveBeenCalledWith({
      params: expect.objectContaining({ IsFreeInput: true, FreeInput: 'question' }),
    })
    expect(chat.onSend).toHaveBeenCalledWith({
      token: 'history-session',
      type: 'casual',
      params: expect.objectContaining({ IsFreeInput: true, FreeInput: 'prepared question' }),
    })
    expect(baseProps.startRequest).not.toHaveBeenCalled()
    expect(chat.onStart).not.toHaveBeenCalled()
  })

  it('首次挂载后点击任务，通过已挂载的内容引用定位', () => {
    scrollToItemIndex.mockClear()
    render(<AIReActChat {...baseProps} title="会话" />)
    fireEvent.click(screen.getByText('定位任务'))
    expect(scrollToItemIndex).toHaveBeenCalledWith(3, 'smooth')
  })
  it('提供聊天区域定位引用，供公共面板对齐', () => {
    const rightPanelLayoutRef = vi.fn()
    const { unmount } = render(
      <AIReActChat {...baseProps} showAIRightPanel={false} rightPanelLayoutRef={rightPanelLayoutRef} />,
    )
    const element = rightPanelLayoutRef.mock.calls[0][0] as HTMLDivElement
    expect(element).toContainElement(screen.getByTestId('chat-contents'))
    expect(element).toContainElement(screen.getByTestId('chat-textarea'))
    unmount()
    expect(rightPanelLayoutRef.mock.calls.at(-1)?.[0]).toBeNull()
  })
  const showNotify = (type: AINotifyType, content = '余额不足') => {
    act(() => {
      chatStore.getState().updateState({ notifyMessage: { type, content, label: { Zh: '', En: '' } } })
    })
  }

  it('未登录时配额耗尽仍显示充值，但不显示更换 API Key', () => {
    isLogin = false
    showNotify(AINotifyType.notify429TypeQuotaExceeded)
    render(<AIReActChat {...baseProps} />)

    expect(screen.getByRole('button', { name: '充值' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '更换 API Key' })).not.toBeInTheDocument()
  })

  it('配额耗尽时显示充值和关闭，任务停止后仍显示，关闭后新消息仍可显示', () => {
    showNotify(AINotifyType.notify429TypeQuotaExceeded)
    render(<AIReActChat {...baseProps} />)

    fireEvent.click(screen.getByRole('button', { name: '更换 API Key' }))
    expect(emiter.emit).toHaveBeenCalledWith('onOpenApiKeysList', '')
    expect(emiter.emit).not.toHaveBeenCalledWith('onOpenUsageStatistics', '')
    expect(emiter.emit).not.toHaveBeenCalledWith('onOpenRecharge', '')
    const rechargeBtn = screen.getByRole('button', { name: '充值' })
    const closeBtn = screen.getByRole('button', { name: '关闭' })
    expect(rechargeBtn).toHaveAttribute('data-type', 'primary')
    expect(closeBtn).toHaveAttribute('data-type', 'text')
    expect(closeBtn).toHaveTextContent(/^$/)
    expect(closeBtn.querySelector('svg')).toBeInTheDocument()
    fireEvent.click(rechargeBtn)
    expect(emiter.emit).toHaveBeenCalledWith('onOpenRecharge', '')
    expect(chatStore.getState().notifyMessage).not.toBeNull()

    fireEvent.click(closeBtn)
    expect(chatStore.getState().notifyMessage).toBeNull()
    expect(screen.queryByText('余额不足')).not.toBeInTheDocument()

    showNotify(AINotifyType.notify429TypeQuotaExceeded, '新的配额提示')
    expect(screen.getByRole('button', { name: '充值' })).toBeInTheDocument()
  })

  it('英文界面使用翻译后的充值文案，点击仍触发充值入口', () => {
    locale.language = 'en'
    showNotify(AINotifyType.notify429TypeQuotaExceeded)
    render(<AIReActChat {...baseProps} />)

    const rechargeBtn = screen.getByRole('button', { name: 'Recharge' })
    expect(screen.queryByRole('button', { name: '充值' })).not.toBeInTheDocument()
    expect(rechargeBtn).toHaveAttribute('data-type', 'primary')
    fireEvent.click(rechargeBtn)
    expect(emiter.emit).toHaveBeenCalledWith('onOpenRecharge', '')
  })

  it('英文界面可通过关闭按钮的可访问名称关闭通知', () => {
    locale.language = 'en'
    showNotify(AINotifyType.notify429TypeQuotaExceeded)
    render(<AIReActChat {...baseProps} />)

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(chatStore.getState().notifyMessage).toBeNull()
    expect(screen.queryByText('余额不足')).not.toBeInTheDocument()
  })

  it.each([
    [AINotifyType.notify429TypeRateLimited, 'hourglass-icon', 'notify-icon-yellow'],
    [AINotifyType.notify429TypeQuotaExceeded, 'exclamation-icon', 'notify-icon-error'],
    ['unknown' as AINotifyType, 'exclamation-circle-icon', 'notify-icon-yellow'],
  ] as const)('通知类型 %s 显示对应图标和颜色，且可手动关闭', (type, icon, color) => {
    act(() => chatStore.getState().updateState({ execute: true }))
    showNotify(type)
    render(<AIReActChat {...baseProps} />)

    expect(screen.getByTestId(icon)).toHaveClass(styles['notify-icon'], styles[color])
    for (const otherIcon of ['hourglass-icon', 'exclamation-icon', 'exclamation-circle-icon']) {
      if (otherIcon !== icon) expect(screen.queryByTestId(otherIcon)).not.toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(chatStore.getState().notifyMessage).toBeNull()
  })

  it.each([true, false])('非社区版 execute=%s 时不提供充值操作，配额提示仅在执行时显示', (execute) => {
    vi.mocked(isCommunityEdition).mockReturnValue(false)
    act(() => chatStore.getState().updateState({ execute }))
    showNotify(AINotifyType.notify429TypeQuotaExceeded)
    render(<AIReActChat {...baseProps} />)

    expect(screen.queryAllByText('余额不足')).toHaveLength(execute ? 2 : 0)
    expect(screen.queryByRole('button', { name: '充值' })).not.toBeInTheDocument()
    if (execute) {
      fireEvent.click(screen.getByRole('button', { name: '关闭' }))
      expect(chatStore.getState().notifyMessage).toBeNull()
      showNotify(AINotifyType.notify429TypeQuotaExceeded)
    } else {
      expect(screen.queryByRole('button', { name: '关闭' })).not.toBeInTheDocument()
    }
    expect(emiter.emit).not.toHaveBeenCalledWith('onOpenRecharge', '')

    act(() => chatStore.getState().updateState({ execute: false }))
    expect(screen.queryByText('余额不足')).not.toBeInTheDocument()
  })

  it('限流消息覆盖配额提示后只保留关闭按钮，停止执行后隐藏', () => {
    showNotify(AINotifyType.notify429TypeQuotaExceeded)
    render(<AIReActChat {...baseProps} />)
    act(() => chatStore.getState().updateState({ execute: true }))
    showNotify(AINotifyType.notify429TypeRateLimited, '请求过快')

    expect(screen.queryByRole('button', { name: '充值' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '关闭' })).toBeInTheDocument()
    expect(screen.getAllByText('请求过快')).toHaveLength(2)
    act(() => chatStore.getState().updateState({ execute: false }))
    expect(screen.queryByText('请求过快')).not.toBeInTheDocument()
  })

  it('自由对话收起时不渲染右侧面板', () => {
    render(<AIReActChat {...baseProps} showFreeChat={false} />)

    expect(screen.queryByTestId('right-panel')).not.toBeInTheDocument()
  })

  it('未开启右侧面板开关时不渲染右侧面板', () => {
    render(<AIReActChat {...baseProps} showAIRightPanel={false} />)

    expect(screen.queryByTestId('right-panel')).not.toBeInTheDocument()
  })

  it('自由对话展开时渲染右侧面板', () => {
    render(<AIReActChat {...baseProps} />)

    expect(screen.getByTestId('right-panel')).toBeInTheDocument()
  })
})
