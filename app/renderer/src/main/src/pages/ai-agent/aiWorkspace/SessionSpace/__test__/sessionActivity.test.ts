import { describe, expect, it } from 'vitest'
import { AITaskStatus } from '@/pages/ai-re-act/hooks/grpcApi'
import { getSessionItemKind, sessionItemKindFromState } from '../sessionActivity'
import type { ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'

const state = (partial: Partial<ChatStoreState>) =>
  ({
    execute: false,
    pendingReply: false,
    initLoading: false,
    currentChatStatus: { status: AITaskStatus.created },
    currentReviewDetail: undefined,
    ...partial,
  }) as ChatStoreState

describe('sessionItemKindFromState', () => {
  it('没有 store 时为空闲', () => {
    expect(sessionItemKindFromState(undefined, false)).toBe('idle')
  })

  it('有审阅令牌时为 review', () => {
    expect(sessionItemKindFromState(state({ currentReviewDetail: { token: 'r1' } as never }), false)).toBe('review')
  })

  it('执行中为 running', () => {
    expect(
      sessionItemKindFromState(
        state({ execute: true, currentChatStatus: { status: AITaskStatus.inProgress } as never }),
        false,
      ),
    ).toBe('running')
  })

  it('等待回复或启动中为 running', () => {
    expect(sessionItemKindFromState(state({ execute: true, pendingReply: true }), false)).toBe('running')
    expect(sessionItemKindFromState(state({ execute: true, initLoading: true }), true)).toBe('running')
  })

  it('普通空闲', () => {
    expect(sessionItemKindFromState(state({}), false)).toBe('idle')
  })
})

describe('getSessionItemKind', () => {
  it('store 尚未登记时为空闲', () => {
    expect(getSessionItemKind('missing-session')).toBe('idle')
  })
})
