import type React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import browserProcess from 'process'
import { YakitRoute } from '@/enums/yakitRoute'
import { AIModelSelect } from '../AIModelSelect'
import { EnterpriseAIModelSelect } from '../enterpriseAIModelSelect/EnterpriseAIModelSelect'
import type { AIGlobalConfig, AIModelConfig } from '../../utils'
import { defaultAIGlobalConfig } from '../../../defaultConstant'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import cloneDeep from 'lodash/cloneDeep'

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn<(config: AIGlobalConfig) => Promise<void>>(),
  names: vi.fn<
    (params: { Config: string; IncludeCapabilities?: boolean }) => Promise<{
      ModelName: string[]
      Models?: Array<{ ModelName: string; SupportsImageInput?: boolean; SupportsImageToolCalling?: boolean }>
    }>
  >(),
  latest: vi.fn<() => Promise<AIGlobalConfig>>(),
  notify: vi.fn(),
  configure: vi.fn(),
  probe: vi.fn(),
}))
vi.mock('../../utils', () => ({
  isForcedSetAIModal: mocks.load,
  grpcListAiModel: mocks.names,
  grpcProbeReasoningEffort: mocks.probe,
  getModelName: (name?: string) => name ?? '',
  isMemfitStart: () => false,
  isFreeEnd: () => false,
  sortMemfitNameFirst: (names: string[]) => names,
}))
vi.mock('../../AIModelList', () => ({
  OutlineAtomIconByStatus: () => null,
  AIModelFreeTag: () => null,
  setAIModal: mocks.configure,
}))
vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: function useMockAIGlobalConfig() {
    return [
      { aiGlobalConfig: useAIGlobalConfigStore((state) => state.aiGlobalConfig) },
      { setAIGlobalConfig: mocks.save, getLastAIGlobalConfig: mocks.latest, onRefresh: vi.fn() },
    ]
  },
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: mocks.notify }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('ahooks', async (importOriginal) => ({
  // ahooks 导出庞大且此处整体 spread，模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  ...(await importOriginal<typeof import('ahooks')>()),
  useInViewport: () => [true],
}))
vi.mock('@/pages/ai-re-act/aiReviewRuleSelect/AIReviewRuleSelect', () => ({
  AIChatSelect: ({
    open,
    setOpen,
    dropdownRender,
    children,
  }: {
    children: React.ReactNode
    open: boolean
    setOpen: (open: boolean) => void
    dropdownRender: (menu: React.ReactNode) => React.ReactNode
  }) => (
    <>
      {children}
      <button onClick={() => setOpen(!open)}>{open ? '关闭选择' : '打开选择'}</button>
      {open && (
        <div role="region" aria-label="模型列表">
          {dropdownRender(null)}
        </div>
      )}
    </>
  ),
}))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => ({
  YakitSelect: { Option: ({ label }: { label: React.ReactNode }) => <div data-testid="selected-model">{label}</div> },
}))

const createModel = (ModelName: string, Type: string, builtin = false): AIModelConfig => ({
  ModelName,
  ProviderId: Type,
  ExtraParams: builtin ? [{ Key: 'isBuildin', Value: 'true' }] : [],
  Provider: { Type, APIKey: 'test-key', Domain: 'models.test', Proxy: 'http://proxy.test', NoHttps: true },
  EffortProbed: true,
})
let config: AIGlobalConfig
let latestConfig: AIGlobalConfig
const originalEdition = browserProcess.env.YAKIT_EDITION
const setEdition = (edition: string) => {
  vi.stubEnv('YAKIT_EDITION', edition)
  // 渲染端使用 Vite 注入的 process polyfill，需同步它的环境值。
  browserProcess.env.YAKIT_EDITION = edition
}

beforeEach(() => {
  vi.clearAllMocks()
  setEdition('yakit')
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  config = {
    ...defaultAIGlobalConfig,
    IntelligentModels: [createModel('configured-a', 'current-provider'), createModel('configured-b', 'other-provider')],
  }
  latestConfig = {
    ...config,
    IntelligentModels: [...config.IntelligentModels, createModel('builtin-default', 'builtin-provider', true)],
  }
  useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
  mocks.save.mockReset().mockImplementation((config) => {
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    return Promise.resolve()
  })
  mocks.latest.mockReset().mockImplementation(() => Promise.resolve(latestConfig))
  mocks.probe.mockReset().mockRejectedValue(new Error('probe unavailable'))
  mocks.names.mockReset().mockImplementation(({ Config }) =>
    Promise.resolve({
      ModelName:
        JSON.parse(Config).Type === 'builtin-provider'
          ? ['builtin-default', 'builtin-alternative']
          : ['remote-model-1', 'remote-model-2'],
    }),
  )
  mocks.load.mockImplementation(({ haveDataCall }) => {
    haveDataCall?.({
      onlineModelsTotal: config.IntelligentModels.length,
      localModelsTotal: 0,
      localModels: [],
      onlineModels: config,
    })
    return Promise.resolve()
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  if (originalEdition === undefined) delete browserProcess.env.YAKIT_EDITION
  else browserProcess.env.YAKIT_EDITION = originalEdition
  vi.restoreAllMocks()
})

const openModels = async () => {
  render(<AIModelSelect />)
  const trigger = await screen.findByRole('button', { name: '打开选择' })
  await act(async () => fireEvent.click(trigger))
  return screen.getByRole('region', { name: '模型列表' })
}
const closeModels = () => fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
const resetModel = () => fireEvent.click(screen.getByRole('button', { name: 'AIModelSelect.resetModel' }))
const expectModelOptions = (dropdown: HTMLElement, names: string[]) => {
  const options = within(dropdown).getAllByRole('option')
  expect(options).toHaveLength(names.length)
  names.forEach((name, index) => expect(options[index]).toHaveAccessibleName(name))
}
const expectModelRequest = (Type: string) =>
  expect(mocks.names).toHaveBeenLastCalledWith({
    Config: JSON.stringify({
      Type,
      api_key: 'test-key',
      api_type: '',
      domain: 'models.test',
      no_https: true,
      proxy: 'http://proxy.test',
      base_url: '',
      endpoint: '',
      enable_endpoint: false,
      Headers: [],
    }),
    IncludeCapabilities: true,
  })

describe('AIModelSelect', () => {
  it.each([
    ['社区版', AIModelSelect, false],
    ['社区版', AIModelSelect, true],
    ['企业版', EnterpriseAIModelSelect, false],
    ['企业版', EnterpriseAIModelSelect, true],
  ] as const)('%s 点击管理模型关闭下拉并打开设置（用例 %#）', async (_edition, ModelSelect, withCallback) => {
    const emit = vi.spyOn(emiter, 'emit')
    const onOpenModelSettings = withCallback ? vi.fn() : undefined
    render(<ModelSelect onOpenModelSettings={onOpenModelSettings} />)
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: '打开选择' })))
    const dropdown = screen.getByRole('region', { name: '模型列表' })

    fireEvent.click(within(dropdown).getByRole('button', { name: 'AIModelSelect.manageModels' }))

    expect(screen.queryByRole('region', { name: '模型列表' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '打开选择' })).toBeVisible()
    expect(emit).toHaveBeenCalledWith(
      'openPage',
      JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'ai-model' } }),
    )
    if (onOpenModelSettings) expect(onOpenModelSettings).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['社区版', AIModelSelect],
    ['企业版', EnterpriseAIModelSelect],
  ] as const)('%s 会话模式只展示模型图标，仍可打开模型列表', async (_edition, ModelSelect) => {
    config.IntelligentModels[0] = createModel('configured-a', 'aibalance')
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    render(<ModelSelect iconOnly />)

    const selected = await screen.findByTestId('selected-model')
    expect(selected.textContent).toBe('')
    expect(within(selected).getByTitle('configured-a').querySelector('svg')).toBeInTheDocument()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    expect(screen.getByRole('region', { name: '模型列表' })).toBeVisible()
  })

  it.each([
    [undefined, 'effortDefault'],
    ['off', 'effortOff'],
    ['low', 'effortLow'],
    ['medium', 'effortMedium'],
    ['high', 'effortHigh'],
    ['xhigh', 'effortXhigh'],
    ['max', 'effortMax'],
  ])('在已选模型名称后展示思考强度 %s', async (effort, label) => {
    config.IntelligentModels[0].Provider.ReasoningEffort = effort
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    render(<AIModelSelect />)
    const selected = await screen.findByTestId('selected-model')
    expect(within(selected).getByText(`ConfigNetworkPage.${label}`)).toBeVisible()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('图片输入或带图工具调用支持时展示图标，已选模型不展示', async () => {
    const [current] = config.IntelligentModels
    config.IntelligentModels = [
      {
        ...current,
        ModelName: 'vision-model',
        SupportsImageInput: true,
        SupportsImageToolCalling: false,
      },
      { ...current, ModelName: 'text-model', SupportsImageInput: false, SupportsImageToolCalling: true },
      { ...current, ModelName: 'same-name', SupportsImageInput: undefined, SupportsImageToolCalling: true },
    ]
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.names.mockResolvedValue({
      ModelName: ['vision-model', 'text-model', 'same-name'],
      Models: [
        { ModelName: 'vision-model', SupportsImageInput: true, SupportsImageToolCalling: false },
        { ModelName: 'text-model', SupportsImageInput: false, SupportsImageToolCalling: true },
        { ModelName: 'same-name', SupportsImageToolCalling: true },
      ],
    })

    const dropdown = await openModels()
    expect(within(screen.getByTestId('selected-model')).queryByRole('img')).not.toBeInTheDocument()
    expect(within(dropdown).getByRole('option', { name: 'vision-model' })).toHaveAccessibleDescription(
      'ModelVision.readImage: ModelVision.supported; ModelVision.imageTools: ModelVision.unsupported',
    )
    // 图片输入不支持时，带图工具调用支持仍然点亮
    expect(within(dropdown).getByRole('option', { name: 'text-model' })).toHaveAccessibleDescription(
      'ModelVision.readImage: ModelVision.unsupported; ModelVision.imageTools: ModelVision.supported',
    )
    const unverified = within(dropdown).getByRole('option', { name: 'same-name' })
    expect(unverified).toHaveAccessibleDescription(
      'ModelVision.readImage: ModelVision.unknown; ModelVision.imageTools: ModelVision.supported',
    )
    await act(async () => fireEvent.click(unverified))
    expect(within(screen.getByTestId('selected-model')).queryByRole('img')).not.toBeInTheDocument()
  })

  it('辅助/视觉分层配置的模型也展示识图能力', async () => {
    config.LightweightModels = [{ ...createModel('light', 'current-provider'), SupportsImageInput: true }]
    config.VisionModels = [{ ...createModel('vision', 'current-provider'), SupportsImageToolCalling: true }]
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.names.mockResolvedValue({
      ModelName: ['configured-a', 'light', 'vision'],
      Models: [
        { ModelName: 'light', SupportsImageInput: true },
        { ModelName: 'vision', SupportsImageToolCalling: true },
      ],
    })

    const dropdown = await openModels()
    expect(within(dropdown).getByRole('option', { name: 'light' })).toHaveAccessibleDescription(
      'ModelVision.readImage: ModelVision.supported; ModelVision.imageTools: ModelVision.unknown',
    )
    expect(within(dropdown).getByRole('option', { name: 'vision' })).toHaveAccessibleDescription(
      'ModelVision.readImage: ModelVision.unknown; ModelVision.imageTools: ModelVision.supported',
    )
  })

  it('模型列表返回的识图能力优先用于展示和保存', async () => {
    config = { ...config, IntelligentModels: [createModel('current-model', 'current-provider')] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.names.mockResolvedValueOnce({
      ModelName: ['current-model', 'listed-vision'],
      Models: [
        { ModelName: 'current-model' },
        { ModelName: 'listed-vision', SupportsImageInput: true, SupportsImageToolCalling: false },
      ],
    })

    const dropdown = await openModels()
    const option = within(dropdown).getByRole('option', { name: 'listed-vision' })
    expect(option).toHaveAccessibleDescription(
      'ModelVision.readImage: ModelVision.supported; ModelVision.imageTools: ModelVision.unsupported',
    )

    await act(async () => fireEvent.click(option))
    closeModels()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved.ModelName).toBe('listed-vision')
    expect(saved).toMatchObject({ SupportsImageInput: true, SupportsImageToolCalling: false })
  })

  it('does not copy vision capabilities or effort from a same-name model on another connection', async () => {
    const otherModel: AIModelConfig = {
      ...createModel('shared-model', 'other-provider'),
      Provider: { Type: 'other-provider', APIKey: 'other-key', Domain: 'models.test', ReasoningEffort: 'high' },
      SupportsImageInput: true,
      SupportsImageToolCalling: true,
      ImageTokenEstimator: 'tile512',
    }
    config = {
      ...config,
      IntelligentModels: [createModel('current-model', 'current-provider'), otherModel],
    }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.names.mockResolvedValueOnce({
      ModelName: ['current-model', 'shared-model'],
      Models: [{ ModelName: 'shared-model' }],
    })

    const dropdown = await openModels()
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'shared-model' })))
    closeModels()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved.ModelName).toBe('shared-model')
    // 当前连接没有配置过同名模型时必须保留未探测状态
    for (const field of ['SupportsImageInput', 'SupportsImageToolCalling', 'ImageTokenEstimator']) {
      expect(saved).not.toHaveProperty(field)
    }
    expect(saved.Provider.ReasoningEffort).toBeUndefined()
  })

  it('企业模型列表展示识图能力，触发器不展示', async () => {
    config.IntelligentModels[0].SupportsImageInput = true
    config.IntelligentModels[1].SupportsImageInput = false
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    render(<EnterpriseAIModelSelect />)
    expect(
      within(screen.getByTestId('selected-model')).queryByRole('img', { name: /ModelVision/ }),
    ).not.toBeInTheDocument()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    const dropdown = within(screen.getByRole('region', { name: '模型列表' }))
    expect(dropdown.getByRole('img', { name: /ModelVision.supported/ })).toBeVisible()
    expect(dropdown.queryByRole('img', { name: /ModelVision.unsupported/ })).not.toBeInTheDocument()
  })

  it.each(['memfit', 'yakitEE'])('%s 的脚本模型使用已配置名称，不触发模型发现', async (edition) => {
    setEdition(edition)
    config = {
      ...config,
      IntelligentModels: [createModel('script-model', 'yak-script')],
    }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    const dropdown = await openModels()
    expect(within(dropdown).getByText('script-model')).toBeVisible()
    if (edition === 'yakitEE') {
      fireEvent.mouseEnter(within(dropdown).getByRole('button', { name: 'YakitButton.edit' }))
      await waitFor(() => expect(screen.getAllByText('script-model')).toHaveLength(3))
    }
    const panel = edition === 'yakitEE' ? screen.getByRole('region', { name: 'AIModelSelect.selectModel' }) : dropdown
    expect(within(panel).getByRole('button', { name: 'YakitButton.refresh' })).toBeDisabled()
    expect(mocks.names).not.toHaveBeenCalled()
  })

  it('脚本 Provider 更新后关闭旧编辑浮层，再次打开仍使用配置名称', async () => {
    setEdition('yakitEE')
    config = { ...config, IntelligentModels: [createModel('script-model', 'yak-script')] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    const dropdown = await openModels()
    const editButton = within(dropdown).getByRole('button', { name: 'YakitButton.edit' })
    fireEvent.mouseEnter(editButton)
    const editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(within(editor).getByRole('button', { name: 'YakitButton.refresh' })).toBeDisabled()

    const model = config.IntelligentModels[0]
    act(() =>
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...config,
        IntelligentModels: [
          { ...model, Provider: { ...model.Provider, ExtraParams: [{ Key: 'script', Value: 'updated-script' }] } },
        ],
      }),
    )
    expect(screen.queryByRole('region', { name: 'AIModelSelect.selectModel' })).not.toBeInTheDocument()
    fireEvent.mouseEnter(editButton)
    const reopenedEditor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(within(reopenedEditor).getByRole('button', { name: 'YakitButton.refresh' })).toBeDisabled()
    expect(screen.getAllByText('script-model')).toHaveLength(3)
    expect(mocks.names).not.toHaveBeenCalled()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it.each(['yakitEE', 'yakitSE', 'irifyEE'])('%s 使用企业旧版模型列表并保存首选顺序', async (edition) => {
    setEdition(edition)
    const dropdown = await openModels()
    expect(within(dropdown).queryByRole('button', { name: 'AIModelSelect.resetModel' })).not.toBeInTheDocument()
    expect(within(dropdown).getAllByRole('button', { name: 'YakitButton.edit' })).toHaveLength(2)
    expect(mocks.names).not.toHaveBeenCalled()
    fireEvent.click(within(dropdown).getByText('configured-b'))
    closeModels()
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({
        ...config,
        IntelligentModels: [config.IntelligentModels[1], config.IntelligentModels[0]],
      }),
    )
    expect(mocks.load).toHaveBeenCalledTimes(1)
  })

  it.each(['yakit', 'irify', 'memfit', 'breachtrace'])('%s 保持当前单层名称选择和重置入口', async (edition) => {
    setEdition(edition)
    const dropdown = await openModels()
    expect(within(dropdown).getByRole('button', { name: 'AIModelSelect.resetModel' })).toBeVisible()
    expect(within(dropdown).queryByRole('button', { name: 'YakitButton.edit' })).not.toBeInTheDocument()
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' })))
    closeModels()
    expect(mocks.save).toHaveBeenCalledWith({
      ...config,
      IntelligentModels: [
        { ...config.IntelligentModels[0], ModelName: 'remote-model-2', EffortProbed: undefined },
        config.IntelligentModels[1],
      ],
    })
    expect(mocks.load).toHaveBeenCalledTimes(1)
  })

  it('将非空连接字段透传给模型列表请求，不发送 Provider 扩展参数', async () => {
    const currentModel = config.IntelligentModels[0]
    config = {
      ...config,
      IntelligentModels: [
        {
          ...currentModel,
          ExtraParams: [{ Key: 'isBuildin', Value: 'true' }],
          Provider: {
            ...currentModel.Provider,
            APIType: 'responses',
            BaseURL: 'https://gateway.example.test/custom/v1',
            Endpoint: '/deployment/models',
            EnableEndpoint: true,
            Headers: [{ Key: 'X-Tenant', Value: 'tenant-a' }],
            ExtraParams: [{ Key: 'api_version', Value: '2026-01-01' }],
          },
        },
        config.IntelligentModels[1],
      ],
    }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)

    await openModels()

    expect(mocks.names).toHaveBeenCalledTimes(1)
    const requestConfig = JSON.parse(mocks.names.mock.calls[0][0].Config)
    expect(requestConfig).not.toHaveProperty('ExtraParams')
    expect(requestConfig).toEqual({
      Type: 'current-provider',
      api_key: 'test-key',
      api_type: 'responses',
      domain: 'models.test',
      no_https: true,
      proxy: 'http://proxy.test',
      base_url: 'https://gateway.example.test/custom/v1',
      endpoint: '/deployment/models',
      enable_endpoint: true,
      Headers: [{ Key: 'X-Tenant', Value: 'tenant-a' }],
    })
  })

  it('只改变 BaseURL 时重新请求模型列表，不沿用旧地址的结果', async () => {
    config = {
      ...config,
      IntelligentModels: [
        {
          ...config.IntelligentModels[0],
          Provider: { ...config.IntelligentModels[0].Provider, BaseURL: 'https://first.example.test/v1' },
        },
      ],
    }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    const dropdown = await openModels()
    expect(JSON.parse(mocks.names.mock.calls[0][0].Config).base_url).toBe('https://first.example.test/v1')
    mocks.names.mockResolvedValueOnce({ ModelName: ['second-server-model'] })

    act(() =>
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...config,
        IntelligentModels: [
          {
            ...config.IntelligentModels[0],
            Provider: { ...config.IntelligentModels[0].Provider, BaseURL: 'https://second.example.test/v1' },
          },
        ],
      }),
    )

    expect(await within(dropdown).findByRole('option', { name: 'second-server-model' })).toBeVisible()
    expect(mocks.names).toHaveBeenCalledTimes(2)
    const firstRequest = JSON.parse(mocks.names.mock.calls[0][0].Config)
    expect(JSON.parse(mocks.names.mock.calls[1][0].Config)).toEqual({
      ...firstRequest,
      base_url: 'https://second.example.test/v1',
    })
    expect(within(dropdown).queryByRole('option', { name: 'remote-model-1' })).not.toBeInTheDocument()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('用当前显示模型的连接配置调用 grpcListAiModel，下拉只展示响应中的名称', async () => {
    render(<AIModelSelect />)
    expect(await screen.findByTestId('selected-model')).toHaveTextContent('configured-a')
    expect(mocks.names).not.toHaveBeenCalled()
    expect(mocks.latest).not.toHaveBeenCalled()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    const dropdown = screen.getByRole('region', { name: '模型列表' })
    expectModelOptions(dropdown, ['remote-model-1', 'remote-model-2'])
    expect(within(dropdown).queryByText('configured-a')).not.toBeInTheDocument()
    expect(within(dropdown).queryByText('configured-b')).not.toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'YakitButton.edit' })).not.toBeInTheDocument()
    expectModelRequest('current-provider')
    expect(mocks.latest).not.toHaveBeenCalled()
  })

  it('刷新同时更新模型名称和当前模型的思考档位', async () => {
    const currentModel = {
      ...config.IntelligentModels[0],
      Provider: { ...config.IntelligentModels[0].Provider, ReasoningEffort: 'max' },
      ProbedExtendedEfforts: ['max'],
    }
    config = { ...config, IntelligentModels: [currentModel, config.IntelligentModels[1]] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    const dropdown = await openModels()
    expect(within(dropdown).getByText('AIModelSelect.modelTitle')).toBeVisible()
    mocks.names.mockResolvedValueOnce({ ModelName: ['refreshed-model'] })
    mocks.probe.mockResolvedValueOnce({
      XhighSupported: true,
      MaxSupported: false,
      MaxErrorMessage: JSON.stringify({ error: { message: '最高档位需要升级客户端' } }),
    })
    fireEvent.click(within(dropdown).getByRole('button', { name: 'YakitButton.refresh' }))
    expect(await within(dropdown).findByRole('option', { name: 'refreshed-model' })).toBeVisible()
    expect(within(dropdown).getAllByRole('option')).toHaveLength(1)
    expect(mocks.names).toHaveBeenCalledTimes(2)
    expect(mocks.load).toHaveBeenCalledTimes(1)
    expect(mocks.latest).not.toHaveBeenCalled()
    expectModelRequest('current-provider')
    expect(mocks.probe).toHaveBeenLastCalledWith(
      { Config: config.IntelligentModels[0].Provider, Model: 'configured-a', ForceRefresh: true },
      true,
    )
    fireEvent.mouseEnter(within(dropdown).getByText('Error'))
    expect(await screen.findByText('最高档位需要升级客户端')).toBeInTheDocument()
    expect(within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortMax' })).not.toBeInTheDocument()
  })

  it('重新打开有 Error 的模型时默认探测一次，恢复后再次打开再次命中缓存且不残留错误', async () => {
    let defaultProbeCount = 0
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      defaultProbeCount += 1
      if (defaultProbeCount === 1) {
        return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: 'probe failed' })
      }
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max'] })
    })
    const dropdown = await openModels()
    expect(await within(dropdown).findByText('Error')).toBeVisible()
    closeModels()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    await waitFor(() => expect(screen.queryByText('Error')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortMax' })).toBeInTheDocument()
    expect(mocks.probe).toHaveBeenLastCalledWith(
      { Config: config.IntelligentModels[0].Provider, Model: 'configured-a' },
      true,
    )
    closeModels()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    await waitFor(() => expect(defaultProbeCount).toBe(3))
    expect(screen.queryByText('Error')).not.toBeInTheDocument()
  })

  it('悬停 Error 标签按档位显示两个错误，切换模型后不沿用上一模型的错误', async () => {
    mocks.probe.mockResolvedValueOnce({
      MaxSupported: false,
      XhighSupported: false,
      MaxErrorMessage: JSON.stringify({ error: { message: '最高档位的错误' } }),
      XhighErrorMessage: JSON.stringify({ error: { message: '极高档位的错误' } }),
    })
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByRole('button', { name: 'YakitButton.refresh' }))
    fireEvent.mouseEnter(await within(dropdown).findByText('Error'))
    const maxError = await screen.findByText('最高档位的错误')
    const xhighError = screen.getByText('极高档位的错误')
    expect(maxError.parentElement).toHaveTextContent('ConfigNetworkPage.effortMax')
    expect(xhighError.parentElement).toHaveTextContent('ConfigNetworkPage.effortXhigh')

    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' })))
    expect(within(dropdown).queryByText('Error')).not.toBeInTheDocument()
    expect(dropdown).toBeVisible()
  })

  it('切换模型后只提示当前模型的探测失败，忽略旧请求迟到的错误', async () => {
    let rejectPreviousProbe!: (error: Error) => void
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      if (params.Model === 'configured-a') {
        return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
      }
      if (params.Model === 'remote-model-1') {
        return new Promise((_, reject) => {
          rejectPreviousProbe = reject
        })
      }
      return Promise.reject(new Error('current probe failed'))
    })
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-1' }))
    await waitFor(() =>
      expect(mocks.probe.mock.calls.some(([p]) => !p.CacheOnly && p.Model === 'remote-model-1')).toBe(true),
    )

    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' })))
    await waitFor(() =>
      expect(mocks.probe.mock.calls.some(([p]) => !p.CacheOnly && p.Model === 'remote-model-2')).toBe(true),
    )
    await act(async () => rejectPreviousProbe(new Error('previous probe failed')))
    expect(mocks.notify).toHaveBeenCalledExactlyOnceWith(
      'error',
      'grpcProbeReasoningEffort 失败:Error: current probe failed',
    )
  })

  it('选择接口返回的名称时保留连接配置和其他条目，清除旧模型的探测状态', async () => {
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' }))
    expect(screen.getByTestId('selected-model')).toHaveTextContent('remote-model-2')
    expect(within(dropdown).getByRole('option', { name: 'remote-model-2' })).toHaveAttribute('aria-selected', 'true')
    expect(mocks.save).not.toHaveBeenCalled()
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(config)
    closeModels()
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({
        ...config,
        IntelligentModels: [
          { ...config.IntelligentModels[0], ModelName: 'remote-model-2', EffortProbed: undefined },
          config.IntelligentModels[1],
        ],
      }),
    )
    expect(mocks.names).toHaveBeenCalledTimes(1)
    expect(mocks.latest).not.toHaveBeenCalled()
  })

  it.each([false, true])('初始化响应迟到时保留用户选择及保存结果（已关闭保存：%s）', async (saved) => {
    const initialConfig = cloneDeep(config)
    let completeLoad!: () => void
    mocks.load.mockImplementationOnce(
      ({ haveDataCall }) =>
        new Promise((resolve) => {
          completeLoad = () => {
            haveDataCall?.({
              onlineModelsTotal: initialConfig.IntelligentModels.length,
              localModelsTotal: 0,
              localModels: [],
              onlineModels: initialConfig,
            })
            resolve(null)
          }
        }),
    )
    const dropdown = await openModels()
    expect(mocks.load).toHaveBeenCalledTimes(1)
    fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' }))
    if (saved) closeModels()

    await act(async () => completeLoad())

    expect(screen.getByTestId('selected-model')).toHaveTextContent('remote-model-2')
    if (!saved) closeModels()
    const expectedConfig = {
      ...initialConfig,
      IntelligentModels: [
        { ...initialConfig.IntelligentModels[0], ModelName: 'remote-model-2', EffortProbed: undefined },
        initialConfig.IntelligentModels[1],
      ],
    }
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save).toHaveBeenCalledWith(expectedConfig)
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(expectedConfig)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    expect(screen.getByRole('option', { name: 'remote-model-2' })).toHaveAttribute('aria-selected', 'true')
    closeModels()
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it('点击重置时才获取内置高质模型，并使用最新配置而非本地缓存加载列表', async () => {
    config.IntelligentModels.push(createModel('cached-default', 'cached-provider', true))
    const dropdown = await openModels()
    expect(mocks.latest).not.toHaveBeenCalled()
    resetModel()
    expect(await within(dropdown).findByRole('option', { name: 'builtin-default' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId('selected-model')).toHaveTextContent('builtin-default')
    expectModelOptions(dropdown, ['builtin-default', 'builtin-alternative'])
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    expectModelRequest('builtin-provider')
    expect(mocks.save).not.toHaveBeenCalled()
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(config)
    closeModels()
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({
        ...latestConfig,
        IntelligentModels: [latestConfig.IntelligentModels[2], ...latestConfig.IntelligentModels.slice(0, 2)],
      }),
    )
  })

  it.each(['reset', 'store'] as const)('初始化响应迟到时不覆盖后续配置更新（来源：%s）', async (source) => {
    const initialConfig = cloneDeep(config)
    let completeLoad!: () => void
    mocks.load.mockImplementationOnce(
      ({ haveDataCall }) =>
        new Promise((resolve) => {
          completeLoad = () => {
            haveDataCall?.({
              onlineModelsTotal: initialConfig.IntelligentModels.length,
              localModelsTotal: 0,
              localModels: [],
              onlineModels: initialConfig,
            })
            resolve(null)
          }
        }),
    )
    const dropdown = await openModels()
    const expectedConfig = {
      ...latestConfig,
      IntelligentModels: [latestConfig.IntelligentModels[2], ...latestConfig.IntelligentModels.slice(0, 2)],
    }
    if (source === 'reset') resetModel()
    else act(() => useAIGlobalConfigStore.getState().setAIGlobalConfig(expectedConfig))
    expect(await within(dropdown).findByRole('option', { name: 'builtin-default' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await act(async () => completeLoad())

    expect(screen.getByTestId('selected-model')).toHaveTextContent('builtin-default')
    expectModelRequest('builtin-provider')
    closeModels()
    expect(mocks.save).toHaveBeenCalledTimes(source === 'reset' ? 1 : 0)
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(expectedConfig)
  })

  it('最新配置的内置模型已在首位时，关闭重置仍同步到全局配置且不重复保存', async () => {
    latestConfig = {
      ...config,
      IntelligentModels: [createModel('builtin-default', 'builtin-provider', true), ...config.IntelligentModels],
    }
    const dropdown = await openModels()
    resetModel()
    expect(await within(dropdown).findByRole('option', { name: 'builtin-default' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(mocks.save).not.toHaveBeenCalled()
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(config)

    closeModels()

    expect(mocks.save).toHaveBeenCalledWith(latestConfig)
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(latestConfig)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    expect(screen.getByRole('option', { name: 'builtin-default' })).toHaveAttribute('aria-selected', 'true')
    closeModels()
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it('重置首次立即执行，500ms 内重复点击忽略且不补发，之后可重新获取', async () => {
    const dropdown = await openModels()
    vi.useFakeTimers()
    const resetButton = within(dropdown).getByRole('button', { name: 'AIModelSelect.resetModel' })
    expect(resetButton).toBeEnabled()
    await act(async () => resetModel())
    expect(within(dropdown).getByRole('option', { name: 'builtin-default' })).toBeVisible()
    await act(async () => resetModel())
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(499))
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    mocks.names.mockResolvedValueOnce({ ModelName: ['new-default', 'new-alternative'] })
    latestConfig = { ...latestConfig, IntelligentModels: [createModel('new-default', 'new-builtin-provider', true)] }
    await act(async () => resetModel())
    expect(within(dropdown).getByRole('option', { name: 'new-default' })).toHaveAttribute('aria-selected', 'true')
    expect(mocks.latest).toHaveBeenCalledTimes(2)
    expect(mocks.names).toHaveBeenCalledTimes(3)
    expectModelRequest('new-builtin-provider')
  })

  it.each([false, true])('重置未完成时关闭，保留已完成的选择且忽略迟到响应（已有修改：%s）', async (hasDraft) => {
    let resolveConfig!: (value: AIGlobalConfig) => void
    mocks.latest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConfig = resolve
        }),
    )
    const dropdown = await openModels()
    if (hasDraft) fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' }))
    const expectedName = hasDraft ? 'remote-model-2' : 'configured-a'
    resetModel()
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    closeModels()
    expect(mocks.save).toHaveBeenCalledTimes(hasDraft ? 1 : 0)
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig.IntelligentModels[0].ModelName).toBe(expectedName)

    await act(async () => resolveConfig(latestConfig))
    expect(screen.getByTestId('selected-model')).toHaveTextContent(expectedName)
    expect(mocks.names).toHaveBeenCalledTimes(1)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    expectModelRequest('current-provider')
    expect(screen.getByRole('button', { name: 'AIModelSelect.resetModel' })).toBeEnabled()
    closeModels()
    expect(mocks.save).toHaveBeenCalledTimes(hasDraft ? 1 : 0)
  })

  it.each([false, true])('切换连接并重新打开后，旧响应不影响新列表及 loading（旧请求先完成：%s）', async (oldFirst) => {
    let resolveOldNames!: (value: { ModelName: string[] }) => void
    let resolveNewNames!: (value: { ModelName: string[] }) => void
    mocks.names
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldNames = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveNewNames = resolve
          }),
      )
    await openModels()
    closeModels()
    config = { ...config, IntelligentModels: [latestConfig.IntelligentModels[2]] }
    act(() => useAIGlobalConfigStore.getState().setAIGlobalConfig(config))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    const dropdown = screen.getByRole('region', { name: '模型列表' })
    expect(mocks.names).toHaveBeenCalledTimes(2)
    expectModelRequest('builtin-provider')
    if (oldFirst) {
      await act(async () => resolveOldNames({ ModelName: ['old-model'] }))
      expect(within(dropdown).queryAllByRole('option')).toHaveLength(0)
      expect(within(dropdown).getByRole('button', { name: 'AIModelSelect.resetModel' })).toBeDisabled()
      expect(within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })).toBeDisabled()
    }
    await act(async () => resolveNewNames({ ModelName: ['builtin-default', 'builtin-alternative'] }))
    if (!oldFirst) await act(async () => resolveOldNames({ ModelName: ['old-model'] }))
    expectModelOptions(dropdown, ['builtin-default', 'builtin-alternative'])
    expect(within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })).toBeEnabled()
    expect(mocks.save).not.toHaveBeenCalled()
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'builtin-alternative' })))
    closeModels()
    expect(mocks.save).toHaveBeenCalledWith({
      ...config,
      IntelligentModels: [
        { ...config.IntelligentModels[0], ModelName: 'builtin-alternative', EffortProbed: undefined },
      ],
    })
  })

  it('刷新首次立即执行，500ms 内重复点击忽略且不补发', async () => {
    const dropdown = await openModels()
    vi.useFakeTimers()
    const refreshButton = within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })
    await act(async () => fireEvent.click(refreshButton))
    expect(mocks.names).toHaveBeenCalledTimes(2)
    await act(async () => fireEvent.click(refreshButton))
    await act(async () => vi.advanceTimersByTimeAsync(499))
    expect(mocks.names).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(mocks.names).toHaveBeenCalledTimes(2)
    await act(async () => fireEvent.click(refreshButton))
    expect(mocks.names).toHaveBeenCalledTimes(3)
    const cacheCalls = mocks.probe.mock.calls.filter(([p]) => p.CacheOnly)
    const defaultCalls = mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)
    const forceCalls = mocks.probe.mock.calls.filter(([p]) => p.ForceRefresh)
    expect(cacheCalls).toHaveLength(1)
    expect(defaultCalls).toHaveLength(1)
    expect(forceCalls).toHaveLength(2)
    expect(mocks.latest).not.toHaveBeenCalled()
  })

  it('同名模型重新打开仍执行默认缓存优先探测，切换名称时 CacheOnly + 默认探测各一次', async () => {
    const first = { ...config.IntelligentModels[0], ModelName: 'remote-model-1', EffortProbed: undefined }
    const second = { ...first, ModelName: 'remote-model-2', EffortProbed: true }
    config = { ...config, IntelligentModels: [first, second] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    })

    await openModels()
    await waitFor(() => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly)).toHaveLength(1))
    expect(mocks.probe).toHaveBeenCalledWith({ Config: first.Provider, Model: first.ModelName, CacheOnly: true }, true)
    expect(mocks.probe.mock.calls.find(([p]) => !p.CacheOnly)?.[0]).toEqual({
      Config: first.Provider,
      Model: first.ModelName,
    })
    closeModels()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    await waitFor(() => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly)).toHaveLength(2))
    fireEvent.click(screen.getByRole('option', { name: first.ModelName }))
    expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly)).toHaveLength(2)
    await act(async () => fireEvent.click(screen.getByRole('option', { name: second.ModelName })))
    await waitFor(() => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly)).toHaveLength(3))
    expect(mocks.probe).toHaveBeenLastCalledWith({ Config: second.Provider, Model: second.ModelName }, true)
    expect(mocks.probe).toHaveBeenCalledWith(
      { Config: second.Provider, Model: second.ModelName, CacheOnly: true },
      true,
    )
  })

  it('同一连接重置也重新读取配置并获取模型列表', async () => {
    latestConfig = { ...config, IntelligentModels: [createModel('remote-model-1', 'current-provider', true)] }
    const dropdown = await openModels()
    resetModel()
    await waitFor(() => expect(mocks.names).toHaveBeenCalledTimes(2))
    expect(await within(dropdown).findByRole('option', { name: 'remote-model-1' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    expectModelRequest('current-provider')
  })

  it('最新配置没有内置高质模型时保留当前选择，不使用内置轻量模型', async () => {
    latestConfig = { ...config, LightweightModels: [createModel('lightweight', 'builtin-provider', true)] }
    const dropdown = await openModels()
    resetModel()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('warning', 'AIModelSelect.noBuiltinModel'))
    expect(screen.getByTestId('selected-model')).toHaveTextContent('configured-a')
    expect(within(dropdown).getByRole('option', { name: 'remote-model-1' })).toBeVisible()
    expect(mocks.names).toHaveBeenCalledTimes(1)
    closeModels()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('获取内置配置失败时保留当前模型与列表', async () => {
    mocks.latest.mockRejectedValueOnce(new Error('config unavailable'))
    const dropdown = await openModels()
    await act(async () => resetModel())
    expect(screen.getByTestId('selected-model')).toHaveTextContent('configured-a')
    expect(within(dropdown).getByRole('option', { name: 'remote-model-1' })).toBeVisible()
    expect(mocks.names).toHaveBeenCalledTimes(1)
  })

  it('列表加载超过 500ms 时仍禁用刷新、重置和思考质量，完成后恢复', async () => {
    let resolveNames!: (value: { ModelName: string[] }) => void
    mocks.names.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveNames = resolve
        }),
    )
    const dropdown = await openModels()
    vi.useFakeTimers()
    const refreshButton = within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })
    const resetButton = within(dropdown).getByRole('button', { name: 'AIModelSelect.resetModel' })
    const highEffort = within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })
    expect(refreshButton).toBeDisabled()
    expect(resetButton).toBeDisabled()
    expect(highEffort).toBeDisabled()
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    fireEvent.click(refreshButton)
    fireEvent.click(resetButton)
    fireEvent.click(highEffort)
    expect(highEffort).toHaveAttribute('aria-pressed', 'false')
    expect(mocks.names).toHaveBeenCalledTimes(1)
    expect(mocks.latest).not.toHaveBeenCalled()
    await act(async () => resolveNames({ ModelName: ['remote-model-1'] }))
    expect(refreshButton).toBeEnabled()
    expect(resetButton).toBeEnabled()
    expect(highEffort).toBeEnabled()
    fireEvent.click(highEffort)
    expect(highEffort).toHaveAttribute('aria-pressed', 'true')
  })

  it('重置获取配置和模型列表期间持续禁用两个按钮，完成后恢复', async () => {
    let resolveConfig!: (value: AIGlobalConfig) => void
    let resolveNames!: (value: { ModelName: string[] }) => void
    mocks.latest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConfig = resolve
        }),
    )
    const dropdown = await openModels()
    vi.useFakeTimers()
    mocks.names.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveNames = resolve
        }),
    )
    const refreshButton = within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })
    const resetButton = within(dropdown).getByRole('button', { name: 'AIModelSelect.resetModel' })
    resetModel()
    expect(refreshButton).toBeDisabled()
    expect(resetButton).toBeDisabled()
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    fireEvent.click(refreshButton)
    fireEvent.click(resetButton)
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    expect(mocks.names).toHaveBeenCalledTimes(1)
    await act(async () => resolveConfig(latestConfig))
    expect(mocks.names).toHaveBeenCalledTimes(2)
    expect(refreshButton).toBeDisabled()
    expect(resetButton).toBeDisabled()
    await act(async () => resolveNames({ ModelName: ['builtin-default'] }))
    expect(refreshButton).toBeEnabled()
    expect(resetButton).toBeEnabled()
    expect(within(dropdown).getByRole('option', { name: 'builtin-default' })).toHaveAttribute('aria-selected', 'true')
  })

  it('列表接口失败显示空态，可通过刷新重试', async () => {
    mocks.names.mockRejectedValueOnce(new Error('failed'))
    const dropdown = await openModels()
    expect(within(dropdown).getByText('AIModelSelect.emptyModels')).toBeVisible()
    fireEvent.click(within(dropdown).getAllByRole('button', { name: 'YakitButton.refresh' })[0])
    expect(await within(dropdown).findByRole('option', { name: 'remote-model-1' })).toBeVisible()
    expect(mocks.names).toHaveBeenCalledTimes(2)
    expect(mocks.latest).not.toHaveBeenCalled()
  })

  it('全局配置变化时无需切换视口即可同步选中模型及列表', async () => {
    const dropdown = await openModels()
    config = { ...config, IntelligentModels: [latestConfig.IntelligentModels[2]] }
    act(() => useAIGlobalConfigStore.getState().setAIGlobalConfig(config))
    expect(await within(dropdown).findByRole('option', { name: 'builtin-default' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expectModelRequest('builtin-provider')
    expect(mocks.latest).not.toHaveBeenCalled()
    expect(mocks.load).toHaveBeenCalledTimes(1)
    closeModels()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('在同一面板直接选择模型和思考档位，关闭时保存草稿', async () => {
    mocks.probe.mockResolvedValue({ Probed: true, SupportedEfforts: ['off', 'low', 'medium', 'high'] })
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' }))
    const highEffort = await within(dropdown).findByRole('button', { name: 'ConfigNetworkPage.effortHigh' })
    await waitFor(() => expect(highEffort).toBeEnabled())
    fireEvent.click(highEffort)
    expect(screen.getByTestId('selected-model')).toHaveTextContent('remote-model-2')
    expect(dropdown).toBeVisible()
    expect(within(screen.getByTestId('selected-model')).getByText('ConfigNetworkPage.effortHigh')).toBeVisible()
    expect(highEffort).toHaveAttribute('aria-pressed', 'true')
    expect(mocks.save).not.toHaveBeenCalled()
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig).toEqual(config)

    closeModels()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    expect(mocks.save).toHaveBeenCalledWith({
      ...config,
      IntelligentModels: [
        {
          ...config.IntelligentModels[0],
          ModelName: 'remote-model-2',
          EffortProbed: true,
          ProbedExtendedEfforts: [],
          Provider: { ...config.IntelligentModels[0].Provider, ReasoningEffort: 'high' },
        },
        config.IntelligentModels[1],
      ],
    })
  })

  it('按名称读取思考档位和探测结果，切换到未配置的模型时回到默认', async () => {
    const source = {
      ...config.IntelligentModels[0],
      ModelName: 'remote-model-1',
      Provider: { ...config.IntelligentModels[0].Provider, ReasoningEffort: 'high' },
    }
    const target = {
      ...source,
      ModelName: 'remote-model-2',
      Provider: { ...source.Provider, ReasoningEffort: 'xhigh' },
      ProbedExtendedEfforts: ['xhigh'],
    }
    config = { ...config, IntelligentModels: [source, target, config.IntelligentModels[1]] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.names.mockResolvedValueOnce({ ModelName: ['remote-model-1', 'remote-model-2', 'new-model'] })
    const dropdown = await openModels()
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' })))
    expect(screen.getByTestId('selected-model')).toHaveTextContent('ConfigNetworkPage.effortXhigh')
    expect(within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'new-model' })))
    expect(screen.getByTestId('selected-model')).toHaveTextContent('ConfigNetworkPage.effortDefault')
    await waitFor(() => expect(mocks.probe).toHaveBeenCalledWith(expect.objectContaining({ Model: 'new-model' }), true))
    expect(await within(dropdown).findByText('ConfigNetworkPage.effortPendingProbe')).toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortDefault' })).not.toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).not.toBeInTheDocument()

    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-1' })))
    expect(screen.getByTestId('selected-model')).toHaveTextContent('ConfigNetworkPage.effortHigh')
    closeModels()
    expect(mocks.save).not.toHaveBeenCalled()
    expect(mocks.names).toHaveBeenCalledTimes(1)
    expect(mocks.load).toHaveBeenCalledTimes(1)
  })

  it.each(['remote-model-2', 'new-model'])('persists vision capabilities for the selected name %s', async (name) => {
    const source = {
      ...config.IntelligentModels[0],
      ModelName: 'remote-model-1',
      SupportsImageInput: true,
      SupportsImageToolCalling: true,
      ImageTokenEstimator: 'tile512',
    }
    const target = {
      ...source,
      ModelName: 'remote-model-2',
      SupportsImageInput: true,
      SupportsImageToolCalling: false,
      ImageTokenEstimator: 'patch32',
    }
    config = { ...config, IntelligentModels: [source, target] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.names.mockResolvedValueOnce({
      ModelName: ['remote-model-1', 'remote-model-2', 'new-model'],
      Models: [{ ModelName: 'remote-model-2', SupportsImageInput: true, SupportsImageToolCalling: false }],
    })
    const dropdown = await openModels()
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name })))
    closeModels()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved.ModelName).toBe(name)
    if (name === target.ModelName) {
      expect(saved).toMatchObject({
        SupportsImageInput: true,
        SupportsImageToolCalling: false,
        ImageTokenEstimator: 'patch32',
      })
    } else {
      for (const field of ['SupportsImageInput', 'SupportsImageToolCalling', 'ImageTokenEstimator']) {
        expect(saved).not.toHaveProperty(field)
      }
    }
  })

  it('全局配置内容未变时，不覆盖下拉中尚未保存的模型选择', async () => {
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' }))
    act(() => useAIGlobalConfigStore.getState().setAIGlobalConfig(cloneDeep(config)))
    expect(screen.getByTestId('selected-model')).toHaveTextContent('remote-model-2')
    closeModels()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
  })

  it('首次新增及删除全部模型时，根据全局配置更新选择器显示状态', async () => {
    config = cloneDeep(defaultAIGlobalConfig)
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    render(<AIModelSelect />)
    expect(screen.queryByRole('button', { name: '打开选择' })).not.toBeInTheDocument()
    act(() => useAIGlobalConfigStore.getState().setAIGlobalConfig(latestConfig))
    expect(await screen.findByRole('button', { name: '打开选择' })).toBeVisible()
    expect(screen.getByTestId('selected-model')).toHaveTextContent('configured-a')
    act(() => useAIGlobalConfigStore.getState().setAIGlobalConfig(config))
    expect(screen.queryByRole('button', { name: '打开选择' })).not.toBeInTheDocument()
    expect(mocks.load).toHaveBeenCalledTimes(1)
  })

  it.each([500, 700])('宽度变为 %s 时关闭并保存，高度变化不关闭', async (width) => {
    let resizeInput: (width: number, height: number) => void = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          resizeInput = (width, height) =>
            this.callback(
              [{ target, contentRect: { width, height } } as ResizeObserverEntry],
              this as unknown as ResizeObserver,
            )
        }
        disconnect() {}
        unobserve() {}
      },
    )
    const dropdown = await openModels()
    act(() => resizeInput(600, 120))
    await act(async () => fireEvent.click(within(dropdown).getByRole('option', { name: 'remote-model-2' })))
    act(() => resizeInput(640, 120))
    act(() => resizeInput(640, 240))
    expect(dropdown).toBeVisible()
    act(() => resizeInput(width, 240))
    expect(screen.queryByRole('region', { name: '模型列表' })).not.toBeInTheDocument()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        IntelligentModels: [expect.objectContaining({ ModelName: 'remote-model-2' }), config.IntelligentModels[1]],
      }),
    )
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '打开选择' })))
    expect(screen.getByRole('option', { name: 'remote-model-2' })).toHaveAttribute('aria-selected', 'true')
    closeModels()
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })
  it('CacheOnly 命中新契约时只展示受支持档位并对齐到 low，不渲染 off 占位', async () => {
    const current = {
      ...createModel('configured-a', 'current-provider'),
      EffortProbed: undefined,
      Provider: { ...createModel('configured-a', 'current-provider').Provider, ReasoningEffort: 'off' },
    }
    config = { ...config, IntelligentModels: [current, config.IntelligentModels[1]] }
    useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
    mocks.probe.mockImplementation((params: any) =>
      Promise.resolve({
        Probed: true,
        SupportedEfforts: params.CacheOnly ? ['low', 'medium', 'high'] : ['low', 'medium', 'high'],
      }),
    )
    const dropdown = await openModels()
    await waitFor(() =>
      expect(within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeEnabled(),
    )
    const group = within(dropdown).getByRole('group', { name: 'AIReasoningEffort.selectQuality' })
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'ConfigNetworkPage.effortDefault',
      'ConfigNetworkPage.effortLow',
      'ConfigNetworkPage.effortMedium',
      'ConfigNetworkPage.effortHigh',
    ])
    expect(within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortLow' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).not.toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortMax' })).not.toBeInTheDocument()
  })

  it('Probed=true 且支持列表为空时展示状态栏，不渲染假选项', async () => {
    mocks.probe.mockResolvedValue({ Probed: true, SupportedEfforts: [] })
    const dropdown = await openModels()
    await waitFor(() => expect(within(dropdown).getByText('ConfigNetworkPage.effortUnsupportedAll')).toBeVisible())
    expect(within(dropdown).queryByRole('group', { name: 'AIReasoningEffort.selectQuality' })).not.toBeInTheDocument()
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
  })
})
