import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import type * as Ahooks from 'ahooks'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import KnowledgeBaseContent from '../KnowledgeBaseContent'
import { KnowledgeBaseGV } from '@/yakitGV'
import { getLocalValue } from '@/utils/kv'

const state = vi.hoisted(() => ({ cache: new Map<string, unknown>() }))
vi.mock('@/utils/kv', () => ({
  getLocalValue: vi.fn(async (key: string) => state.cache.get(key)),
  setLocalValue: vi.fn((key: string, value: unknown) => {
    state.cache.set(key, value)
  }),
}))
vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof Ahooks>()),
  useInViewport: () => [true],
}))
vi.mock('@/components/historyAIReActChat', () => ({
  HistoryAIReActChatProvider: ({ children }: { children: ReactNode }) => children,
  useHistoryAIReActChat: () => ({
    showFreeChat: false,
    historyAIReActChatBridge: { setValue: vi.fn() },
  }),
}))
vi.mock('../../hooks/useMultipleHoldGRPCStream', () => ({ default: () => [{}, { tokens: [] }] }))
vi.mock('../../hooks/useCheckKnowledgePlugin', () => ({ useCheckKnowledgePlugin: () => ({}) }))
vi.mock('../../utils', () => ({
  joyrideSteps: [{ target: '.second-step', content: '操作引导' }],
  stopList: [
    { title: '介绍一', description: '第一段视频', images: 'first.mp4' },
    { title: '介绍二', description: '第二段视频', images: 'second.mp4' },
    { title: '介绍三', description: '第三段视频', images: 'third.mp4' },
  ],
}))
vi.mock('@/utils/notification', () => ({ failed: vi.fn(), success: vi.fn() }))
vi.mock('@/pages/pluginHub/utils/grpc', () => ({
  grpcFetchLocalPluginDetail: vi.fn(async () => {
    throw new Error('offline')
  }),
}))
vi.mock('@/pages/plugins/utils', () => ({ apiCancelDebugPlugin: vi.fn() }))
vi.mock('@/pages/ai-re-act/hooks/grpcApi', () => ({ AISourceEnum: { knowledgeBase: 'knowledgeBase' } }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../KnowledgeBaseContainer', () => ({ default: () => null }))
vi.mock('../KnowledgeBaseFormModal', () => ({ KnowledgeBaseFormModal: () => null }))
vi.mock('../ImportModal', () => ({ ImportModal: () => null }))
vi.mock('../InstallPluginModal/InstallPluginModal', () => ({ InstallPluginModal: vi.fn() }))
vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({ YakitResizeBox: () => null }))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({ YakitEmpty: () => null }))
vi.mock('@/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult', () => ({ PluginExecuteResult: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
}))
vi.mock('@/components/yakitUI/YakitSpin/YakitSpin', () => ({
  YakitSpin: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('../KnowledgeBaseSidebar', () => ({
  KnowledgeBaseSidebar: ({ onReplayGuide }: { onReplayGuide?: () => void }) => (
    <button className="second-step" onClick={onReplayGuide}>
      重新引导
    </button>
  ),
}))

const mountPage = (inViewport = true) =>
  render(
    <KnowledgeBaseContent
      knowledgeBaseID=""
      setKnowledgeBaseID={vi.fn()}
      knowledgeBases={[]}
      previousKnowledgeBases={null}
      editKnowledgeBase={vi.fn()}
      clearAll={vi.fn()}
      apiRef={{ current: undefined }}
      streamsRef={{ current: undefined }}
      refreshAsync={vi.fn(async () => [])}
      inViewport={inViewport}
      loading={false}
    />,
  )

const finishIntro = () => {
  fireEvent.click(screen.getByText('YakitButton.next'))
  fireEvent.click(screen.getByText('YakitButton.next'))
  fireEvent.click(screen.getByText('GuideFooter.start'))
}

describe('知识库引导流程', () => {
  beforeEach(() => {
    state.cache.clear()
    vi.clearAllMocks()
  })

  it('首次进入先介绍，完成后启动操作引导并记录介绍状态', async () => {
    mountPage()
    expect(await screen.findByText('介绍一')).toBeTruthy()
    expect(screen.queryByText('操作引导')).toBeNull()
    fireEvent.click(screen.getByText('YakitButton.next'))
    expect(screen.getByText('介绍二')).toBeTruthy()
    fireEvent.click(screen.getByText('YakitButton.prev'))
    finishIntro()
    expect(await screen.findByText('操作引导')).toBeTruthy()
    expect(state.cache.get(KnowledgeBaseGV.KnowledgeBaseJoyrideVisible)).toBe(true)
    fireEvent.click(screen.getByText('YakitGuide.last'))
    expect(state.cache.get(KnowledgeBaseGV.KnowledgeBaseJoyrideStep)).toBe(true)
  })

  it('已经完成引导时不重复显示，手动重播从视频介绍开始', async () => {
    state.cache.set(KnowledgeBaseGV.KnowledgeBaseJoyrideVisible, true)
    state.cache.set(KnowledgeBaseGV.KnowledgeBaseJoyrideStep, true)
    mountPage()
    await waitFor(() => expect(getLocalValue).toHaveBeenCalledWith(KnowledgeBaseGV.KnowledgeBaseJoyrideStep))
    expect(screen.queryByText('操作引导')).toBeNull()
    expect(screen.queryByText('介绍一')).toBeNull()
    fireEvent.click(screen.getByText('重新引导'))
    expect(screen.getByText('介绍一')).toBeTruthy()
    expect(screen.queryByText('操作引导')).toBeNull()
    expect(state.cache.get(KnowledgeBaseGV.KnowledgeBaseJoyrideStep)).toBe(false)
    expect(state.cache.get(KnowledgeBaseGV.KnowledgeBaseJoyrideVisible)).toBe(false)
    finishIntro()
    expect(await screen.findByText('操作引导')).toBeTruthy()
  })

  it('介绍已完成但操作引导未完成时直接启动操作引导', async () => {
    state.cache.set(KnowledgeBaseGV.KnowledgeBaseJoyrideVisible, true)
    mountPage()
    expect(await screen.findByText('操作引导')).toBeTruthy()
    expect(screen.queryByText('介绍一')).toBeNull()
  })

  it('介绍缓存读取失败时不自动启动任何引导，仍可手动重播', async () => {
    vi.mocked(getLocalValue).mockRejectedValueOnce(new Error('缓存读取失败'))
    await act(async () => {
      mountPage()
    })
    expect(getLocalValue).toHaveBeenCalledExactlyOnceWith(KnowledgeBaseGV.KnowledgeBaseJoyrideVisible)
    expect(screen.queryByText('介绍一')).toBeNull()
    expect(screen.queryByText('操作引导')).toBeNull()
    expect(state.cache.size).toBe(0)

    fireEvent.click(screen.getByText('重新引导'))
    expect(screen.getByText('介绍一')).toBeTruthy()
    finishIntro()
    expect(await screen.findByText('操作引导')).toBeTruthy()
  })

  it('页面不可见时不开始介绍', () => {
    mountPage(false)
    expect(getLocalValue).not.toHaveBeenCalled()
    expect(screen.queryByText('介绍一')).toBeNull()
    expect(screen.queryByText('操作引导')).toBeNull()
  })
})
