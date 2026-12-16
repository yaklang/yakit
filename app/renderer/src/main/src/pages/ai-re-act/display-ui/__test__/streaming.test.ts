import type { UISubmission } from '../../interactive-ui/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleComponentStream, handleComponentUI, UI_CONTENT_TYPE } from '../../hooks/grpcStreamHandler/aiComponentUI'
import { AIChatQSDataTypeEnum } from '../../hooks/aiRender'
import type { AIMessageHandlerParams } from '../../hooks/type'
import { aiInteractiveUIHandlers } from '../../hooks/grpcStreamHandler/aiInteractiveUI'
import { clearAllUIDrafts, setUIDraft } from '../../hooks/persist/uiDraftStore'
import { aiOtherDataHandlers } from '../../hooks/grpcStreamHandler/aiOther'
import { deletePersistedContent, persistIndependentItem } from '../../hooks/persist/contentPersistHelper'
import { notifyAISystemFromChat } from '../../hooks/aiSystemNotification'
import { dismissOSNotification } from '@/utils/osNotification'

vi.mock('../../hooks/persist/contentPersistHelper', () => ({
  persistGetSessionContent: vi.fn().mockResolvedValue(undefined),
  persistIndependentItem: vi.fn(),
  deletePersistedContent: vi.fn(),
}))
vi.mock('../../hooks/aiSystemNotification', () => ({
  notifyAISystemFromChat: vi.fn(),
}))
vi.mock('@/utils/osNotification', () => ({
  dismissOSNotification: vi.fn(),
}))
const bytes = (text: string) => new TextEncoder().encode(text)
let contents = new Map()
const dispatch = vi.fn()
let state: any
const resetState = () => {
  state = {
    questionPanelTokens: [],
    questionPanelRevision: 0,
    items: {},
    chatElements: [] as { token: string }[],
    dispatchStreamingNode: (payload: { chatType: string; node: { token: string; kind: string; type: string } }) => {
      dispatch(payload)
      const token = payload.node.token
      if (!state.items[token]) {
        state.items[token] = { kind: payload.node.kind, token, type: payload.node.type, chatType: payload.chatType }
      }
      if (!state.chatElements.some((element: { token: string }) => element.token === token)) {
        state.chatElements.push({ token })
      }
    },
    deleteElementNode: ({ token, onDelContent }: { token: string; onDelContent?: (token: string) => void }) => {
      if (!state.items[token]) return
      onDelContent?.(token)
      delete state.items[token]
      state.chatElements = state.chatElements.filter((element: { token: string }) => element.token !== token)
    },
    incrementNodeVersion: vi.fn(),
    replaceItemToken: vi.fn(),
    updateStateCount: vi.fn(),
    currentChatStatus: { questionID: '', coordinatorId: '', status: 'created' },
    updateState: (next: object) => Object.assign(state, next),
  }
}
const info = (res: object) =>
  ({
    sessionId: 'session',
    rawData: { contents },
    meta: { lifecycle: { current: true, writable: true } },
    store: { getState: () => state },
    res: {
      Content: bytes(''),
      StreamDelta: bytes(''),
      EventUUID: 'stream',
      Type: 'stream',
      NodeId: 'ui_component',
      ContentType: UI_CONTENT_TYPE,
      ...res,
    },
  }) as unknown as AIMessageHandlerParams
const doc = {
  id: 'block',
  catalogVersion: '1.0',
  fallback: 'hello',
  root: 'text',
  nodes: [{ id: 'text', component: 'Text', props: { text: 'hello' } }],
}
beforeEach(() => {
  contents = new Map()
  resetState()
  dispatch.mockClear()
  vi.mocked(persistIndependentItem).mockClear()
  vi.mocked(deletePersistedContent).mockClear()
  vi.mocked(notifyAISystemFromChat).mockClear()
  vi.mocked(dismissOSNotification).mockClear()
  clearAllUIDrafts()
})
describe('UI event integration', () => {
  it.each([
    [true, false],
    [false, false],
    [true, true],
    [false, true],
  ])('restores question/form receipts (message first %s, form %s)', async (messageFirst, form) => {
    const metadata: UISubmission = {
      id: 'receipt',
      source: 'questionnaire',
      requestId: 'question',
      ...(form
        ? { values: { count: 3, enabled: true } }
        : { answers: [{ questionId: 'scope', selected: ['frontend'], text: '只看交互' }] }),
    }
    const message = info({
      Type: 'user_message',
      IsSync: true,
      ID: 2,
      Content: bytes(JSON.stringify({ id: 'receipt', text: '回答', metadata })),
    })
    const question = info({
      Type: 'ui_question',
      IsSync: true,
      ID: 1,
      Content: bytes(
        JSON.stringify({ id: 'question', state: 'pending', touched: false, deadline: 9999, questions: [] }),
      ),
    })
    if (messageFirst) {
      await aiInteractiveUIHandlers.user_message(message)
      await aiInteractiveUIHandlers.ui_question(question)
    } else {
      await aiInteractiveUIHandlers.ui_question(question)
      await aiInteractiveUIHandlers.user_message(message)
    }
    expect(contents.get('ui-question:question').data.request).toMatchObject({
      state: 'submitted',
      touched: true,
      answers: metadata.answers,
      values: metadata.values,
    })
    expect(contents.get('ui-question:question').data.request.deadline).toBeUndefined()
    question.res.ID = 3
    await aiInteractiveUIHandlers.ui_question(question)
    expect(contents.get('ui-question:question').data.request.state).toBe('submitted')
    expect(contents.get('ui-question:question').data.request.answers).toEqual(metadata.answers)
    expect(contents.get('ui-question:question').data.request.values).toEqual(metadata.values)
    expect(state.questionPanelTokens).toEqual([])
    if (messageFirst) {
      expect(dismissOSNotification).not.toHaveBeenCalled()
    } else {
      expect(dismissOSNotification).toHaveBeenCalledWith({
        sessionId: 'session',
        reviewId: 'ui-question:question',
      })
    }
  })
  it('merges independent drafts when history replay has no uiState', async () => {
    const draft = { submissionId: 'retry-1', values: { title: '草稿' }, answers: {}, page: 0, touched: true }
    setUIDraft('session', 'ui-question:question', draft)
    await aiInteractiveUIHandlers.ui_question(
      info({
        Type: 'ui_question',
        IsSync: true,
        ID: 1,
        Content: bytes(JSON.stringify({ id: 'question', state: 'pending', questions: [] })),
      }),
    )
    expect(contents.get('ui-question:question').uiState).toEqual(draft)
    expect(notifyAISystemFromChat).not.toHaveBeenCalled()
  })
  it('notifies needUser for a live pending questionnaire, not history replay', async () => {
    const live = info({
      Type: 'ui_question',
      IsSync: false,
      ID: 1,
      Content: bytes(JSON.stringify({ id: 'question', state: 'pending', questions: [] })),
    })
    await aiInteractiveUIHandlers.ui_question(live)
    expect(notifyAISystemFromChat).toHaveBeenCalledWith('needUser', {
      ...live,
      reviewId: 'ui-question:question',
    })
    vi.mocked(notifyAISystemFromChat).mockClear()
    const replay = info({
      Type: 'ui_question',
      IsSync: true,
      ID: 2,
      Content: bytes(JSON.stringify({ id: 'history', state: 'pending', questions: [] })),
    })
    await aiInteractiveUIHandlers.ui_question(replay)
    expect(notifyAISystemFromChat).not.toHaveBeenCalled()
    expect(dismissOSNotification).not.toHaveBeenCalled()
  })
  it.each(['cancelled', 'skipped', 'expired', 'submitted'])(
    'does not notify a live %s questionnaire and dismisses the leftover toast',
    async (state) => {
      const ended = info({
        Type: 'ui_question',
        IsSync: false,
        ID: 1,
        Content: bytes(JSON.stringify({ id: 'question', state, questions: [] })),
      })
      await aiInteractiveUIHandlers.ui_question(ended)
      expect(notifyAISystemFromChat).not.toHaveBeenCalled()
      expect(dismissOSNotification).toHaveBeenCalledWith({
        sessionId: 'session',
        reviewId: 'ui-question:question',
      })
    },
  )
  it('dismisses the questionnaire toast when a later live snapshot is no longer queued', async () => {
    await aiInteractiveUIHandlers.ui_question(
      info({
        Type: 'ui_question',
        IsSync: false,
        ID: 1,
        Content: bytes(JSON.stringify({ id: 'question', state: 'pending', questions: [] })),
      }),
    )
    vi.mocked(notifyAISystemFromChat).mockClear()
    vi.mocked(dismissOSNotification).mockClear()
    await aiInteractiveUIHandlers.ui_question(
      info({
        Type: 'ui_question',
        IsSync: false,
        ID: 2,
        Content: bytes(JSON.stringify({ id: 'question', state: 'cancelled', questions: [] })),
      }),
    )
    expect(notifyAISystemFromChat).not.toHaveBeenCalled()
    expect(dismissOSNotification).toHaveBeenCalledWith({
      sessionId: 'session',
      reviewId: 'ui-question:question',
    })
  })
  it.each([true, false])(
    'deduplicates a late answer and dequeue regardless of arrival order (%s)',
    async (messageFirst) => {
      const metadata: UISubmission = { id: 'receipt', source: 'questionnaire', requestId: 'question', answers: [] }
      const message = info({
        Type: 'user_message',
        IsSync: true,
        Content: bytes(
          JSON.stringify({
            id: 'receipt',
            taskId: 'new-task',
            text: '回答',
            metadata,
          }),
        ),
      })
      const dequeue = info({
        Type: 'structured',
        NodeId: 'react_task_dequeue',
        IsSync: true,
        TaskId: 'new-task',
        Content: bytes(JSON.stringify({ reason: 'normal', react_task_id: 'new-task', react_task_input: '回答' })),
      })
      const handleMessage = () => aiInteractiveUIHandlers.user_message(message)
      const handleDequeue = () => aiOtherDataHandlers.react_task_dequeue(dequeue)
      if (messageFirst) {
        await handleMessage()
        await handleDequeue()
      } else {
        await handleDequeue()
        await handleMessage()
      }
      expect(contents.size).toBe(1)
      expect(contents.get('new-task').interactionMetadata).toEqual(metadata)
      expect(state.items['new-task']).toBeUndefined()
      expect(state.chatElements).toEqual([])
      if (!messageFirst) expect(deletePersistedContent).toHaveBeenCalledWith('session', 'new-task', expect.anything())
    },
  )
  it('deletes the idle questionnaire uuid on dequeue without persisting or dispatching a user bubble', async () => {
    const metadata: UISubmission = { id: 'receipt', source: 'questionnaire', requestId: 'question', answers: [] }
    contents.set('temp-uuid', {
      id: 'temp-uuid',
      type: AIChatQSDataTypeEnum.QUESTION,
      interactionMetadata: metadata,
      data: '对追问的回答：\n1. 目标：生产',
    })
    dispatch.mockClear()
    vi.mocked(persistIndependentItem).mockClear()
    await aiOtherDataHandlers.react_task_dequeue(
      info({
        Type: 'structured',
        NodeId: 'react_task_dequeue',
        IsSync: true,
        TaskId: 'new-task',
        Content: bytes(
          JSON.stringify({
            reason: 'normal',
            react_task_id: 'new-task',
            react_task_input: '对追问的回答：\n1. 目标：生产',
            react_task_user_input_uuid: 'temp-uuid',
          }),
        ),
      }),
    )
    expect(contents.has('temp-uuid')).toBe(false)
    expect(contents.get('new-task').interactionMetadata).toEqual(metadata)
    expect(persistIndependentItem).not.toHaveBeenCalled()
    expect(dispatch).not.toHaveBeenCalled()
    expect(state.replaceItemToken).not.toHaveBeenCalled()
  })
  it('merges streaming and authoritative snapshots into one stable block and preserves view state', async () => {
    const request = info({ Type: 'stream_start', Content: bytes('{"event_writer_id":"stream"}') })
    await handleComponentStream(request)
    const source = JSON.stringify(doc)
    request.res.Type = 'stream'
    request.res.Content = bytes('')
    for (let i = 0; i < source.length; i += 20) {
      request.res.StreamDelta = bytes(source.slice(i, i + 20))
      await handleComponentStream(request)
    }
    const block = contents.get('ui-component:block')
    expect(block.type).toBe(AIChatQSDataTypeEnum.UI_COMPONENT)
    expect(block.data.source).toBe(source)
    block.uiState = { table: { view: { page: 2 } } }
    await handleComponentUI({
      ...request,
      res: { ...request.res, Type: 'ui_component', Content: bytes(JSON.stringify({ document: doc, revision: 0 })) },
    })
    expect(contents.size).toBe(1)
    expect(contents.get('ui-component:block').data.final).toBe(true)
    expect(contents.get('ui-component:block').uiState).toEqual(block.uiState)
  })
  it('keeps the newest revision during backwards history replay', async () => {
    await handleComponentUI(
      info({ Type: 'ui_component', IsSync: true, Content: bytes(JSON.stringify({ document: doc, revision: 1 })) }),
    )
    await handleComponentUI(
      info({
        Type: 'ui_component',
        IsSync: true,
        Content: bytes(JSON.stringify({ document: { ...doc, fallback: 'old' }, revision: 0 })),
      }),
    )
    expect(contents.get('ui-component:block').data.revision).toBe(1)
    expect(contents.get('ui-component:block').data.source).not.toContain('old')
  })
})
