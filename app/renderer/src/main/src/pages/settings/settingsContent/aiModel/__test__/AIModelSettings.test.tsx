import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { AIModelSettings } from '../AIModelSettings'
import emiter from '@/utils/eventBus/eventBus'

const mocks = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  setAIGlobalConfig: vi.fn(),
  notify: vi.fn(),
  selectModel: vi.fn(),
}))

const createConfig = () => ({
  Enabled: false,
  SingleModelMode: false,
  RoutingPolicy: 'auto',
  DisableFallback: false,
  DefaultModelId: '',
  GlobalWeight: 0,
  IntelligentModels: [
    {
      ProviderId: '1',
      ModelName: 'standard',
      Provider: { Type: 'aibalance' },
      ExtraParams: [],
      SupportsImageInput: true,
      SupportsImageToolCalling: false,
    },
    {
      ProviderId: '2',
      ModelName: 'thinking',
      Provider: { Type: 'aibalance' },
      ExtraParams: [],
      SupportsImageInput: false,
      SupportsImageToolCalling: true,
    },
  ],
  LightweightModels: [{ ProviderId: '3', ModelName: 'lite', Provider: { Type: 'openai' }, ExtraParams: [] }],
  VisionModels: [{ ProviderId: '4', ModelName: 'vision', Provider: { Type: 'openai' }, ExtraParams: [] }],
  AIPresetPrompt: '',
  AIPlanPrompt: '',
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

vi.mock('lottie-web', () => ({ default: { loadAnimation: vi.fn(), destroy: vi.fn() } }))

vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: () => [
    {
      queryLoading: false,
      updateLoading: false,
      aiGlobalConfig: mocks.config,
    },
    { onRefresh: vi.fn(), setAIGlobalConfig: mocks.setAIGlobalConfig },
  ],
}))

vi.mock('@/utils/notification', () => ({
  yakitNotify: mocks.notify,
}))

vi.mock('@/pages/ai-agent/aiModelList/AIModelList', async (importOriginal) => {
  // 模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const { AIOnlineModel } = await importOriginal<typeof import('@/pages/ai-agent/aiModelList/AIModelList')>()
  return {
    AIOnlineModel,
    AILocalModelList: () => <div>local-list</div>,
    AILocalModelListItemPromptHint: () => null,
    getTipByType: () => 'tip',
    onEditAIModel: vi.fn(),
    onRemoveAIModel: vi.fn(),
    onSelectAIModel: mocks.selectModel,
    setAIModal: vi.fn(),
  }
})

vi.mock('@/pages/ai-agent/aiModelList/utils', () => ({
  getModelName: (name: string) => name,
  grpcClearAllModels: vi.fn(),
  canEnableSingleModelMode: (config: {
    IntelligentModels?: { Provider?: { Type?: string }; ModelName?: string }[]
  }) => {
    const model = config.IntelligentModels?.[0]
    return !!model?.Provider?.Type?.trim() && !!model?.ModelName?.trim()
  },
}))

vi.mock('@/pages/ai-agent/aiModelList/addAIModel/AddAIModel', () => ({
  AddAIModel: () => null,
}))

vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: vi.fn(),
}))

describe('AIModelSettings', () => {
  beforeEach(() => {
    mocks.config = createConfig()
    mocks.setAIGlobalConfig.mockReset().mockResolvedValue(undefined)
    mocks.notify.mockReset()
    mocks.selectModel.mockReset()
  })

  it('配置页刷新不通知 AI 页，选择器依赖回页刷新', () => {
    const onAvailableRefresh = vi.fn()
    emiter.on('onRefreshAvailableAIModelList', onAvailableRefresh)
    try {
      const { unmount } = render(<AIModelSettings />)
      act(() => emiter.emit('onRefreshAIModelList'))
      expect(onAvailableRefresh).not.toHaveBeenCalled()
      unmount()
    } finally {
      emiter.off('onRefreshAvailableAIModelList', onAvailableRefresh)
    }
  })

  it('收起分组时右侧只保留选中模型（列表第一项）', async () => {
    const user = userEvent.setup()
    render(<AIModelSettings />)
    expect(screen.getByText('standard')).toBeVisible()
    expect(screen.getByText('thinking')).toBeVisible()
    await user.click(screen.getByText('AiAgengt.intelligentModels'))
    expect(screen.getByText('standard')).toBeVisible()
    expect(screen.queryByText('thinking')).not.toBeInTheDocument()
  })

  it('在已配置模型旁展示识图状态，查看详情时保留当前模型', async () => {
    const user = userEvent.setup()
    render(<AIModelSettings />)
    const row = (name: string) => within(screen.getByText(name).parentElement!)
    const supported = row('standard').getByRole('img', { name: /ModelVision.readImage/ })
    expect(supported).toHaveAccessibleName(
      'ModelVision.readImage: ModelVision.supported; ModelVision.imageTools: ModelVision.unsupported',
    )
    // 图片输入不支持但带图工具调用支持时仍展示图标
    const toolOnly = row('thinking').getByRole('img', { name: /ModelVision.readImage/ })
    expect(toolOnly).toHaveAccessibleName(
      'ModelVision.readImage: ModelVision.unsupported; ModelVision.imageTools: ModelVision.supported',
    )
    // 识图能力待验证时不展示图标
    expect(row('lite').queryByRole('img', { name: /ModelVision.readImage/ })).not.toBeInTheDocument()
    await user.hover(supported)
    const details = await screen.findByRole('tooltip')
    expect(within(details).getByText('ModelVision.readImage')).toBeInTheDocument()
    expect(within(details).getByText('ModelVision.supported')).toBeInTheDocument()
    expect(within(details).getByText('ModelVision.imageTools')).toBeInTheDocument()
    expect(within(details).getByText('ModelVision.unsupported')).toBeInTheDocument()
    await user.click(supported)
    expect(mocks.selectModel).not.toHaveBeenCalled()
  })

  it('开启单模型模式时完整保留已有全局配置', async () => {
    const user = userEvent.setup()
    render(<AIModelSettings />)

    await user.click(screen.getAllByRole('switch')[0])

    await waitFor(() => expect(mocks.setAIGlobalConfig).toHaveBeenCalledTimes(1))
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledWith({
      ...mocks.config,
      SingleModelMode: true,
    })
    expect(mocks.setAIGlobalConfig.mock.calls[0][0].LightweightModels).toEqual(mocks.config.LightweightModels)
    expect(mocks.setAIGlobalConfig.mock.calls[0][0].VisionModels).toEqual(mocks.config.VisionModels)
    expect(mocks.notify).toHaveBeenCalledWith('success', 'AIOnlineModeSetting.singleModelModeSaved')
  })

  it('首个高质模型不完整时拒绝开启单模型模式', async () => {
    mocks.config = { ...createConfig(), IntelligentModels: [] }
    const user = userEvent.setup()
    render(<AIModelSettings />)

    await user.click(screen.getAllByRole('switch')[0])

    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('error', 'AIOnlineModeSetting.singleModelModeInvalid')
  })

  it('单模型模式下只展示高质模型', () => {
    mocks.config = { ...createConfig(), SingleModelMode: true }
    render(<AIModelSettings />)

    expect(screen.getByText('standard')).toBeVisible()
    expect(screen.getByText('thinking')).toBeVisible()
    expect(screen.queryByText('lite')).not.toBeInTheDocument()
    expect(screen.queryByText('vision')).not.toBeInTheDocument()
    expect(screen.getByText('AiAgengt.intelligentModels')).toBeInTheDocument()
    expect(screen.queryByText('AiAgengt.callingMode')).not.toBeInTheDocument()
    expect(screen.queryByText('AIOnlineModeSetting.disableFallback')).not.toBeInTheDocument()
    expect(screen.queryByText('AiAgengt.lightweightModels')).not.toBeInTheDocument()
    expect(screen.queryByText('AiAgengt.visionModels')).not.toBeInTheDocument()
  })
})
