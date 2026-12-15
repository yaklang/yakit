import { beforeEach, describe, expect, it, vi } from 'vitest'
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

  it('reads the current question from the chat session', () => {
    const contents = new Map<string, AIChatQSData>([['q1', question('当前问题')]])
    notifyAISystemFromChat('needUser', {
      store: { getState: () => ({ currentChatStatus: { questionID: 'q1' } }) },
      rawData: { contents },
    })
    expect(show.mock.calls[0][0].title).toBe('当前问题')
  })

  it('notifies completed and aborted run status only', () => {
    notifyAIRunStatus('completed', { sessionId: 's1' })
    notifyAIRunStatus('aborted', { sessionId: 's1' })
    notifyAIRunStatus('skipped', { sessionId: 's1' })
    notifyAIRunStatus('processing', { sessionId: 's1' })
    expect(show).toHaveBeenCalledTimes(2)
    expect(show.mock.calls[0][0].body).toBe('AISystemNotification.complete')
    expect(show.mock.calls[1][0].urgency).toBe('critical')
  })

  it('skips a duplicate error toast for the same session within 2s', () => {
    notifyAISystemFromChat('error', { sessionId: 's1', body: 'first' })
    notifyAISystemFromChat('error', { sessionId: 's1', body: 'second' })
    expect(show).toHaveBeenCalledTimes(1)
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
      { id: 'cancel', text: 'AISystemNotification.dismiss' },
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
      { id: 'dismiss', text: 'AISystemNotification.dismiss' },
    ])

    contents.set('rev-1', {
      ...question('qs'),
      id: 'rev-1',
      type: AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE,
      data: { options: [{ prompt: 'A' }] },
    } as AIChatQSData)
    notifyAISystemFromChat('needUser', { store, rawData: { contents }, sessionId: 's1' })
    expect(show.mock.calls[2][0].actions).toBeUndefined()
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
  })
})
