import '../../pages/ai-re-act/hooks/__test__/setupElectron'
import { useContext, useState } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type * as Ahooks from 'ahooks'
import AIAgentContext from '@/pages/ai-agent/useContext/AIAgentContext'
import { AIAgentSettingDefault } from '@/pages/ai-agent/defaultConstant'
import type { AIAgentSetting } from '@/pages/ai-agent/aiAgentType'
import type { AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import emiter from '@/utils/eventBus/eventBus'
import { getRemoteValue } from '@/utils/kv'
import { HistroryAIReActChat } from '../HistroryAIReActChat'

const viewport = vi.hoisted(() => ({ visible: false }))
vi.mock('ahooks', async (original) => ({
  ...(await original<typeof Ahooks>()),
  useInViewport: () => [viewport.visible],
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(), setRemoteValue: vi.fn() }))
vi.mock('@/pages/ai-agent/aiModelList/utils', () => ({
  getAIModelAvailableInfo: async () => ({ localModelsTotal: 1, onlineModelsTotal: 0 }),
  isForcedSetAIModal: vi.fn(),
}))
vi.mock('@/pages/spaceEngine/utils', () => ({ apiGetGlobalNetworkConfig: async () => ({}) }))
vi.mock('../configNetwork/ConfigNetworkPage', () => ({ defaultParams: {} }))
vi.mock('@/pages/pluginHub/hooks/useListenWidth', () => ({ default: () => 800 }))
vi.mock('@/pages/ai-agent/aiModelList/aiModelForm/AIModelForm', () => ({ AIModelForm: () => null }))
vi.mock('@/pages/ai-agent/aiGlobalLoading/AIGlobalLoading', () => ({ default: () => null }))
vi.mock('@/pages/ai-re-act/aiReActChat/AIReActChat', () => ({ AIReActChat: () => null }))
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', async () => {
  const { createStore } = await import('zustand')
  const store = createStore(() => ({ initLoading: false }))
  return { useCurrentStore: () => store }
})

afterEach(cleanup)

const runtime = {
  EnablePlan: true,
  SyncPerceptionTrigger: true,
  SingleModelMode: true,
  Strategy: { EnableMultiAgent: true, EnableGoalMode: true },
}

function Panel({ source, showChat = true }: { source: AISource; showChat?: boolean }) {
  const { dispatcher } = useContext(AIAgentContext)
  const [setting, setSetting] = useState<AIAgentSetting>({
    ...AIAgentSettingDefault,
    ...runtime,
    Source: source,
    TimelineSessionID: 'current',
    EnableFunctionCallMode: true,
  })
  return (
    <AIAgentContext.Provider value={{ store: { setting }, dispatcher: { ...dispatcher, setSetting } }}>
      {showChat && (
        <HistroryAIReActChat
          source={source}
          showFreeChat
          setShowFreeChat={vi.fn()}
          aiReActChatRef={{
            current: { setMention: vi.fn(), setValue: vi.fn(), getValue: vi.fn(), handleStart: vi.fn() },
          }}
          onStartRequest={vi.fn()}
          onSendRequest={vi.fn()}
          externalParameters={{}}
          mergeRemoteAIAgentSetting={
            source === 'knowledgeBase'
              ? (cache, prev) => ({ ...cache, TimelineSessionID: prev.TimelineSessionID })
              : undefined
          }
        />
      )}
      <output>{JSON.stringify(setting)}</output>
    </AIAgentContext.Provider>
  )
}

const read = (): AIAgentSetting => JSON.parse(screen.getByRole('status').textContent!)
const broadcast = (patch: Record<string, unknown>) =>
  act(() => emiter.emit('onAIAgentChatSettingChange', JSON.stringify(patch)))

it.each(['webFuzzer', 'yakRunner', 'knowledgeBase'] as const)('%s 切回时刷新共享配置并保留运行模式', async (source) => {
  viewport.visible = false
  const callMode = source === 'yakRunner' ? undefined : false
  vi.mocked(getRemoteValue).mockImplementation(async (key) =>
    key === RemoteAIAgentGV.HistoryAIReviewPolicy
      ? 'ai'
      : JSON.stringify({ ReviewPolicy: 'manual', EnableFunctionCallMode: callMode, Strategy: { MaxSubAgents: 4 } }),
  )
  const { rerender } = render(<Panel source={source} />)
  viewport.visible = true
  rerender(<Panel source={source} />)
  await waitFor(() => expect(read().EnableFunctionCallMode).toBe(callMode))
  expect(read()).toMatchObject({
    ...runtime,
    Strategy: { ...runtime.Strategy, MaxSubAgents: 4 },
    Source: source,
    ReviewPolicy: 'ai',
    ...(source === 'knowledgeBase' && { TimelineSessionID: 'current' }),
  })
})

it('实时广播更新并清空调用模式，保留嵌入页审核策略、来源和会话运行模式', async () => {
  viewport.visible = false
  vi.mocked(getRemoteValue).mockResolvedValue('ai')
  render(<Panel source="yakRunner" />)
  await waitFor(() => expect(read().ReviewPolicy).toBe('ai'))

  broadcast({
    EnableFunctionCallMode: false,
    ReviewPolicy: 'manual',
    Source: 'ai',
    EnablePlan: false,
    SyncPerceptionTrigger: false,
    SingleModelMode: false,
    Strategy: { EnableMultiAgent: false, EnableGoalMode: false, MaxSubAgents: 6 },
  })
  expect(read()).toMatchObject({
    ...runtime,
    Strategy: { ...runtime.Strategy, MaxSubAgents: 6 },
    Source: 'yakRunner',
    ReviewPolicy: 'ai',
    EnableFunctionCallMode: false,
  })

  broadcast({ EnableFunctionCallMode: null })
  expect(read().EnableFunctionCallMode).toBeUndefined()
})

it('聊天面板卸载后不再接收配置广播', async () => {
  viewport.visible = false
  vi.mocked(getRemoteValue).mockResolvedValue('ai')
  const { rerender } = render(<Panel source="webFuzzer" />)
  await waitFor(() => expect(read().ReviewPolicy).toBe('ai'))
  broadcast({ EnableFunctionCallMode: false })
  expect(read().EnableFunctionCallMode).toBe(false)

  // 保留父级配置状态，让未解绑的监听器仍能产生可观察的更新。
  rerender(<Panel source="webFuzzer" showChat={false} />)
  broadcast({ EnableFunctionCallMode: true })
  expect(read().EnableFunctionCallMode).toBe(false)
})
