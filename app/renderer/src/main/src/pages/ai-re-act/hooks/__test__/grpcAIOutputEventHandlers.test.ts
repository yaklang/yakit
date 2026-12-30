import { describe, expect, it, vi } from 'vitest'
import { grpcAIMessageHandlers } from '../grpcStreamHandler/grpcAIOutputEventHandlers'
import { aiOtherDataHandlers } from '../grpcStreamHandler/aiOther'
import { aiStreamDataHandlers } from '../grpcStreamHandler/aiStream'
import { aiSingleItemDataHandlers } from '../grpcStreamHandler/aiSingleItem'
import { aiToolResultDataHandlers } from '../grpcStreamHandler/aiToolResult'
import { aiReviewDataHandlers } from '../grpcStreamHandler/aiReview'
import { aiTaskDetailDataHandlers } from '../grpcStreamHandler/aiTaskDetail'
import { aiPerfDataHandlers } from '../grpcStreamHandler/aiPerf'
import { aiYakExecResultDataHandlers } from '../grpcStreamHandler/yakExecResult'
import { aiInteractiveUIHandlers } from '../grpcStreamHandler/aiInteractiveUI'
import { notifyAISystemFromChat } from '../aiSystemNotification'
import { clearUIDrafts, setUIDraft } from '../persist/uiDraftStore'
import { makeGrpcJsonRes, makeHandlerRequest } from './fixtures'

vi.mock('../persist/contentPersistHelper', () => ({
  persistGetSessionContent: vi.fn().mockResolvedValue(undefined),
  persistIndependentItem: vi.fn(),
  deletePersistedContent: vi.fn(),
}))
vi.mock('../aiSystemNotification', () => ({
  notifyAISystemFromChat: vi.fn(),
}))

describe('grpcAIMessageHandlers', () => {
  it('D1: aggregator includes all handler map keys', () => {
    const expected = {
      ...aiPerfDataHandlers,
      ...aiOtherDataHandlers,
      ...aiReviewDataHandlers,
      ...aiToolResultDataHandlers,
      ...aiSingleItemDataHandlers,
      ...aiStreamDataHandlers,
      ...aiYakExecResultDataHandlers,
      ...aiTaskDetailDataHandlers,
    }
    for (const key of Object.keys(expected)) {
      expect(typeof grpcAIMessageHandlers[key]).toBe('function')
    }
    expect(typeof grpcAIMessageHandlers.skip_subtask_in_plan).toBe('function')
  })

  it('does not notify when restoring questions from history or receiving live updates to the same prompt', async () => {
    vi.mocked(notifyAISystemFromChat).mockClear()
    const payload = { id: 'saved', state: 'pending', questions: [] }
    const req = makeHandlerRequest({ res: makeGrpcJsonRes('ui_question', payload, { IsSync: true, ID: 1 }) })
    await aiInteractiveUIHandlers.ui_question(req)
    expect(notifyAISystemFromChat).not.toHaveBeenCalled()
    for (const ID of [2, 3]) {
      await aiInteractiveUIHandlers.ui_question({
        ...req,
        res: makeGrpcJsonRes('ui_question', { ...payload, id: 'new' }, { IsSync: false, ID }),
      })
    }
    expect(notifyAISystemFromChat).toHaveBeenCalledTimes(1)
  })

  it('keeps an expired async question with a draft in the panel without notifying again', async () => {
    vi.mocked(notifyAISystemFromChat).mockClear()
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'ui_question',
        { id: 'expired', mode: 'async', state: 'expired', questions: [] },
        { IsSync: false, ID: 1 },
      ),
    })
    const token = 'ui-question:expired'
    setUIDraft(req.sessionId, token, { touched: true })
    try {
      await aiInteractiveUIHandlers.ui_question(req)
      expect(req.store.getState().questionPanelTokens).toContain(token)
      expect(notifyAISystemFromChat).not.toHaveBeenCalled()
    } finally {
      clearUIDrafts(req.sessionId)
    }
  })

  it('notifies needUser for a live pending ui_question', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'ui_question',
        { id: 'question', state: 'pending', questions: [] },
        { IsSync: false, ID: 1 },
      ),
    })
    await aiInteractiveUIHandlers.ui_question(req)
    expect(notifyAISystemFromChat).toHaveBeenCalledWith('needUser', {
      ...req,
      reviewId: 'ui-question:question',
    })
  })
})
