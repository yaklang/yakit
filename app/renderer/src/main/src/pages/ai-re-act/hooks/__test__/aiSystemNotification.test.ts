import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatAISystemNotificationTitle,
  notifyAIRunStatus,
  notifyAISystem,
  notifyAISystemFromChat,
  aiSystemNotificationTest,
} from '../aiSystemNotification'
import { showOSNotification } from '@/utils/osNotification'
import { AIChatQSDataTypeEnum, type AIChatQSData } from '../aiRender'

vi.mock('@/utils/osNotification', () => ({
  showOSNotification: vi.fn(),
}))

const show = vi.mocked(showOSNotification)

const question = (markdown: string): AIChatQSData => ({
  type: AIChatQSDataTypeEnum.QUESTION,
  data: markdown,
  extraValue: { showQS: markdown },
  id: 'q1',
  chatType: 'reAct',
  AIService: '',
  AIModelName: '',
  Timestamp: 0,
})

describe('notifyAISystem', () => {
  beforeEach(() => {
    show.mockReset()
    aiSystemNotificationTest.resetStatusToastDedupe()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('maps complete / needUser / error kinds to OS notifications', () => {
    notifyAISystem('complete')
    notifyAISystem('needUser')
    notifyAISystem('error', 'model timeout')
    expect(show).toHaveBeenNthCalledWith(1, {
      title: 'AISystemNotification.title',
      body: 'AISystemNotification.complete',
      urgency: 'normal',
    })
    expect(show).toHaveBeenNthCalledWith(2, {
      title: 'AISystemNotification.title',
      body: 'AISystemNotification.needUser',
      urgency: 'normal',
    })
    expect(show.mock.calls[2][0].urgency).toBe('critical')
    expect(show.mock.calls[2][0].body).toContain('model timeout')
  })

  it('uses the current question text as title', () => {
    notifyAISystem('complete', { question: question('帮我扫一下这个站点') })
    expect(show.mock.calls[0][0].title).toBe('帮我扫一下这个站点')
  })

  it('uses 图片 when the question is only an image', () => {
    expect(formatAISystemNotificationTitle(question('![截图](C:/a.png)'))).toBe('AISystemNotification.imageTitle')
    expect(formatAISystemNotificationTitle(question('看这张图 ![x](blob:1) 有没有漏洞'))).toBe('看这张图 有没有漏洞')
  })

  it.each([
    { request: { form: { title: '选择文件', initial: { password: 'secret' } } }, expected: '选择文件' },
    { request: { questions: [{ title: '语言', prompt: '选择目标语言' }] }, expected: '选择目标语言' },
  ])('shows the question text without prefilled answers or unrelated review actions', ({ request, expected }) => {
    const id = 'ui-question:q1'
    const item = { ...question(''), id, type: AIChatQSDataTypeEnum.UI_QUESTION, data: { request } } as AIChatQSData
    notifyAISystemFromChat('needUser', {
      sessionId: 's',
      reviewId: id,
      rawData: { contents: new Map([[id, item]]) },
    })
    expect(show.mock.calls[0][0].body).toContain(expected)
    expect(show.mock.calls[0][0].body).not.toContain('secret')
    expect(show.mock.calls[0][0].actions).toBeUndefined()
  })

  it.each([AIChatQSDataTypeEnum.UI_QUESTION, AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE])(
    'uses the body limit for %s while keeping the title short and stripping image links',
    (type) => {
      const prompt = '![截图](blob:private)  ' + '问'.repeat(200)
      const data = type === AIChatQSDataTypeEnum.UI_QUESTION ? { request: { questions: [{ prompt }] } } : { prompt }
      const review = { ...question(''), id: 'review', type, data } as AIChatQSData
      const contents = new Map<string, AIChatQSData>([
        ['q1', question('题'.repeat(100))],
        [review.id, review],
      ])
      notifyAISystemFromChat('needUser', {
        store: { getState: () => ({ currentChatStatus: { questionID: 'q1' } }) },
        rawData: { contents },
        reviewId: review.id,
      })
      expect(show.mock.calls[0][0].title).toBe('题'.repeat(80))
      expect(show.mock.calls[0][0].body).toBe(('AISystemNotification.needUser: ' + '问'.repeat(200)).slice(0, 180))
    },
  )

  it('reads the current question from the chat session', () => {
    const contents = new Map<string, AIChatQSData>([['q1', question('当前问题')]])
    notifyAISystemFromChat('needUser', {
      store: { getState: () => ({ currentChatStatus: { questionID: 'q1' } }) },
      rawData: { contents },
    })
    expect(show.mock.calls[0][0].title).toBe('当前问题')
  })

  it('notifies completion and interruption but ignores intermediate status', () => {
    notifyAIRunStatus('completed', { sessionId: 's1' })
    notifyAIRunStatus('aborted', { sessionId: 's1' })
    notifyAIRunStatus('processing', { sessionId: 's1' })
    expect(show).toHaveBeenCalledTimes(2)
    expect(show.mock.calls[0][0].body).toBe('AISystemNotification.complete')
    expect(show.mock.calls[1][0].body).toBe('AISystemNotification.interrupted')
    expect(show.mock.calls[1][0].urgency).toBe('critical')
  })

  it('reports a user-cancelled run as interrupted once even if an abort follows', () => {
    const source = { sessionId: 'cancelled' }
    notifyAIRunStatus('skipped', source)
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'cancelled', body: 'AISystemNotification.interrupted' }),
    )
    notifyAIRunStatus('aborted', source)
    expect(show).toHaveBeenCalledOnce()
  })

  it('skips a duplicate error toast for the same session within 2s', () => {
    notifyAISystemFromChat('error', { sessionId: 's1', body: 'first' })
    notifyAISystemFromChat('error', { sessionId: 's1', body: 'second' })
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('keeps an interleaved A/B/A error pair as two toasts', () => {
    const source = (questionID: string, body: string) => ({
      sessionId: 's1',
      body,
      store: { getState: () => ({ currentChatStatus: { questionID } }) },
      rawData: { contents: new Map<string, AIChatQSData>() },
    })
    notifyAISystemFromChat('error', source('qA', 'A-1'))
    notifyAISystemFromChat('error', source('qB', 'B'))
    notifyAISystemFromChat('error', source('qA', 'A-2'))
    expect(show).toHaveBeenCalledTimes(2)
    expect(show.mock.calls[0][0].body).toContain('A-1')
    expect(show.mock.calls[1][0].body).toContain('B')
  })

  it('notifies two questions that complete in the same session within 2s', () => {
    const source = (questionID: string) => ({
      sessionId: 's1',
      store: { getState: () => ({ currentChatStatus: { questionID } }) },
      rawData: { contents: new Map<string, AIChatQSData>() },
    })
    notifyAISystemFromChat('complete', source('q1'))
    notifyAISystemFromChat('complete', source('q2'))
    expect(show).toHaveBeenCalledTimes(2)
  })

  it('allows the same status toast again when the gap is exactly 2s', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    notifyAISystemFromChat('error', { sessionId: 's1', body: 'first' })
    vi.setSystemTime(3_000)
    notifyAISystemFromChat('error', { sessionId: 's1', body: 'second' })
    expect(show).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('only notifies AI Agent sessions, not knowledgeBase or history', () => {
    notifyAISystemFromChat('complete', { request: { Source: 'ai' } })
    notifyAISystemFromChat('needUser', { request: { Source: 'knowledgeBase' } })
    notifyAISystemFromChat('error', { request: { Source: 'history' } })
    notifyAIRunStatus('completed', { request: { Source: 'webFuzzer' } })
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('adds run/dismiss buttons for tool review, not questionnaires', () => {
    const contents = new Map<string, AIChatQSData>([
      ['q1', question('当前问题')],
      [
        'rev-1',
        {
          ...question('review'),
          id: 'rev-1',
          type: AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE,
          data: {
            tool: 'cmd',
            reason: '检查关键目录 ACL 是否存在普通用户可写项',
            selectors: [{ value: 'continue' }, { value: 'cancel' }],
          },
        } as AIChatQSData,
      ],
    ])
    const store = {
      getState: () => ({
        currentChatStatus: { questionID: 'q1' },
        currentReviewDetail: { token: 'rev-1' },
      }),
    }
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[0][0].actions).toEqual([
      { id: 'continue', text: 'AISystemNotification.runNow' },
      { id: 'cancel', text: 'AISystemNotification.rejectRun' },
    ])
    expect(show.mock.calls[0][0].title).toBe('cmd')
    expect(show.mock.calls[0][0].body).toBe('AIReActChatReview.toolCall：检查关键目录 ACL 是否存在普通用户可写项')
    expect(show.mock.calls[0][0].sessionId).toBe('s1')
    expect(show.mock.calls[0][0].reviewId).toBe('rev-1')

    contents.set('rev-1', {
      ...question('review'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE,
      data: { selectors: [{ value: 'continue' }] },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[1][0].actions).toEqual([
      { id: 'continue', text: 'AISystemNotification.runNow' },
      { id: 'dismiss', text: 'AISystemNotification.dismissToast' },
    ])
    expect(show.mock.calls[1][0].reviewId).toBe('rev-1')

    contents.set('rev-1', {
      ...question('review'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE,
      data: { selectors: [{ value: 'continue' }, { value: 'close' }] },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[2][0].actions).toEqual([
      { id: 'continue', text: 'AISystemNotification.runNow' },
      { id: 'close', text: 'AISystemNotification.closeReview' },
    ])

    contents.set('rev-1', {
      ...question('qs'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE,
      data: { options: [{ prompt: 'A' }] },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[3][0].actions).toBeUndefined()
    expect(show.mock.calls[3][0].reviewId).toBe('rev-1')
  })

  it('uses plan / forge / detached plan names as toast copy', () => {
    const store = {
      getState: () => ({
        currentChatStatus: { questionID: 'q1' },
        currentReviewDetail: { token: 'rev-1' },
      }),
    }
    const contents = new Map<string, AIChatQSData>([['q1', question('当前问题')]])
    contents.set('rev-1', {
      ...question('review'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.PLAN_REVIEW_REQUIRE,
      data: {
        selectors: [{ value: 'continue' }],
        plans: { root_task: { name: '扫站', goal: '找漏洞' } },
      },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[0][0].title).toBe('扫站')
    expect(show.mock.calls[0][0].body).toBe('AIReActChatReview.planReview：找漏洞')
    expect(show.mock.calls[0][0].actions?.[0]).toEqual({
      id: 'continue',
      text: 'AISystemNotification.runNow',
    })

    contents.set('rev-1', {
      ...question('review'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.EXEC_AIFORGE_REVIEW_REQUIRE,
      data: {
        selectors: [{ value: 'continue' }],
        forge_verbose_name: '端口扫描',
        forge_desc: '扫描开放端口',
      },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[1][0].title).toBe('端口扫描')
    expect(show.mock.calls[1][0].body).toBe('AIReActChatReview.startApp：扫描开放端口')

    contents.set('rev-1', {
      ...question('review'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.DETACHED_PLAN_REQUIRE,
      data: {
        selectors: [{ value: 'continue' }],
        plans: { root_task: { name: '独立计划', goal: '继续执行' } },
      },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[2][0].title).toBe('独立计划')
    expect(show.mock.calls[2][0].body).toBe('AIReActChatReview.planReview：继续执行')
    expect(show.mock.calls[2][0].actions).toBeUndefined()
    expect(show.mock.calls[2][0].reviewId).toBe('rev-1')
  })

  it('prefers an explicit reviewId over leftover current review', () => {
    const contents = new Map<string, AIChatQSData>([
      [
        'rev-1',
        {
          ...question('review'),
          id: 'rev-1',
          type: AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE,
          data: { selectors: [{ value: 'continue' }] },
        } as AIChatQSData,
      ],
    ])
    const store = {
      getState: () => ({
        currentChatStatus: { questionID: 'q1' },
        currentReviewDetail: { token: 'rev-1' },
      }),
    }
    notifyAISystemFromChat('needUser', {
      store,
      rawData: { contents },
      sessionId: 's1',
      reviewId: 'ui-question:q',
    })
    expect(show.mock.calls[0][0].reviewId).toBe('ui-question:q')
    expect(show.mock.calls[0][0].actions).toBeUndefined()
    expect(show.mock.calls[0][0].title).toBe('AISystemNotification.title')
  })

  it('buttonless reviews still emit a reviewId that dismiss can match', () => {
    const contents = new Map<string, AIChatQSData>([
      [
        'rev-ui-1',
        {
          ...question('qs'),
          id: 'rev-ui-1',
          type: AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE,
          data: { options: [{ prompt: 'A' }] },
        } as AIChatQSData,
      ],
    ])
    notifyAISystemFromChat('needUser', {
      store: {
        getState: () => ({
          currentChatStatus: { questionID: 'q1' },
          currentReviewDetail: { token: 'rev-ui-1' },
        }),
      },
      rawData: { contents },
      sessionId: 'handler-session',
    })
    expect(show.mock.calls[0][0]).toMatchObject({
      sessionId: 'handler-session',
      reviewId: 'rev-ui-1',
      actions: undefined,
    })
  })
})
