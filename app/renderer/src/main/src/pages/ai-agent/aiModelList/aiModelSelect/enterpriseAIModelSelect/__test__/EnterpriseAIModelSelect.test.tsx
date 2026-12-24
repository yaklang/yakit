import type React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import { EnterpriseAIModelSelect } from '../EnterpriseAIModelSelect'
import { defaultAIGlobalConfig } from '../../../../defaultConstant'
import type { AIGlobalConfig } from '../../../utils'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import type { GetAIModelAvailableTotalResponse } from '../../../../type/aiModel'

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  refresh: vi.fn(),
  save: vi.fn((_config: AIGlobalConfig) => Promise.resolve()),
  names: vi.fn<
    (params: { Config: string; IncludeCapabilities?: boolean }) => Promise<{
      ModelName: string[]
      Models?: Array<{ ModelName: string; SupportsImageInput?: boolean; SupportsImageToolCalling?: boolean }>
    }>
  >(() => Promise.resolve({ ModelName: ['model-edited'] })),
  configure: vi.fn(),
  probe: vi.fn(),
  inViewport: true,
  translateEffort: false,
}))
vi.mock('../../../utils', () => ({
  isForcedSetAIModal: mocks.load,
  grpcListAiModel: mocks.names,
  grpcProbeReasoningEffort: mocks.probe,
  getModelName: (name?: string) => name ?? '',
  isMemfitStart: () => false,
  isFreeEnd: () => false,
  sortMemfitNameFirst: (names: string[]) => names,
}))
vi.mock('../../../AIModelList', () => ({
  OutlineAtomIconByStatus: () => null,
  AIModelFreeTag: () => null,
  setAIModal: mocks.configure,
}))
vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: function useMockAIGlobalConfig() {
    return [
      { aiGlobalConfig: useAIGlobalConfigStore((state) => state.aiGlobalConfig) },
      {
        onRefresh: mocks.refresh,
        setAIGlobalConfig: (config: AIGlobalConfig) => {
          useAIGlobalConfigStore.getState().setAIGlobalConfig(config)
          return mocks.save(config)
        },
      },
    ]
  },
}))
vi.mock('@/i18n/useI18nNamespaces', async () => {
  const { createInstance } = await import('i18next')
  const { default: configNetwork } = await import('@/locales/zh/configNetwork.json')
  const i18n = createInstance()
  await i18n.init({ lng: 'zh', fallbackLng: false, resources: { zh: { configNetwork } } })
  return {
    useI18nNamespaces: (namespaces: string[]) => ({
      t: mocks.translateEffort ? i18n.getFixedT('zh', namespaces) : (key: string) => key,
    }),
  }
})
vi.mock('ahooks', async (importOriginal) => ({
  // ahooks 导出庞大且此处整体 spread，模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  ...(await importOriginal<typeof import('ahooks')>()),
  useInViewport: () => [mocks.inViewport],
}))
vi.mock('@/pages/ai-re-act/aiReviewRuleSelect/AIReviewRuleSelect', () => ({
  AIChatSelect: ({
    open,
    setOpen,
    dropdownRender,
    children,
  }: {
    open: boolean
    setOpen: (open: boolean) => void
    dropdownRender: (menu: React.ReactNode) => React.ReactNode
    children: React.ReactNode
  }) => (
    <>
      <button onClick={() => setOpen(!open)}>{open ? '关闭选择' : '打开选择'}</button>
      {mocks.translateEffort && <div data-testid="selected-model">{children}</div>}
      {open && (
        <div role="region" aria-label="模型列表">
          {dropdownRender(null)}
        </div>
      )}
    </>
  ),
}))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => ({
  YakitSelect: { Option: ({ label }: { label: React.ReactNode }) => (mocks.translateEffort ? label : null) },
}))

const applyModels = (res: GetAIModelAvailableTotalResponse) => {
  useAIGlobalConfigStore.getState().setAIGlobalConfig(res.onlineModels)
}

beforeEach(() => {
  vi.clearAllMocks()
  useAIGlobalConfigStore.getState().setAIGlobalConfig({ ...defaultAIGlobalConfig })
  mocks.load.mockReset().mockResolvedValue(null)
  mocks.save.mockReset().mockResolvedValue(undefined)
  mocks.names.mockReset().mockResolvedValue({ ModelName: ['model-edited'] })
  mocks.probe.mockReset().mockImplementation(() => new Promise(() => {}))
  mocks.inViewport = true
  mocks.translateEffort = false
  // jsdom 没有原生 ResizeObserver；尺寸变化在对应交互用例中主动触发。
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  mocks.refresh.mockReset().mockImplementation(() => {
    applyModels({
      onlineModelsTotal: 2,
      localModelsTotal: 0,
      localModels: [],
      onlineModels: {
        ...defaultAIGlobalConfig,
        IntelligentModels: ['model-a', 'model-b'].map((ModelName) => ({
          ModelName,
          ProviderId: ModelName,
          ExtraParams: [],
          Provider: { Type: 'test-provider', ReasoningEffort: 'off' },
        })),
      },
    })
    return Promise.resolve()
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const openModels = async () => {
  render(<EnterpriseAIModelSelect />)
  fireEvent.click(await screen.findByRole('button', { name: '打开选择' }))
  return screen.getByRole('region', { name: '模型列表' })
}

const getEditButtons = (dropdown: HTMLElement) => within(dropdown).getAllByRole('button', { name: 'YakitButton.edit' })

describe('EnterpriseAIModelSelect', () => {
  it('选中模型的思考强度使用真实翻译文案，而非翻译键', async () => {
    mocks.translateEffort = true
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'qwen3.8-flash',
            ProviderId: 'provider',
            ExtraParams: [],
            Provider: { Type: 'test-provider', ReasoningEffort: 'medium' },
          },
        ],
      })
      return Promise.resolve()
    })
    render(<EnterpriseAIModelSelect />)
    const label = await screen.findByTestId('selected-model')
    await waitFor(() => expect(label).toHaveTextContent('qwen3.8-flash'))
    expect(label).toHaveTextContent('中')
    expect(label).not.toHaveTextContent('ConfigNetworkPage.effortMedium')
  })

  it('探测不支持时显示错误详情，重新打开重试成功后清除错误并更新选项', async () => {
    let defaultProbeCount = 0
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      defaultProbeCount += 1
      if (defaultProbeCount === 1) {
        return Promise.resolve({
          MaxSupported: false,
          MaxErrorMessage: JSON.stringify({ error: { message: '最高档位需要升级客户端' } }),
          XhighSupported: false,
        })
      }
      return Promise.resolve({ MaxSupported: true, XhighSupported: true })
    })
    const dropdown = await openModels()
    fireEvent.mouseEnter(await within(dropdown).findByText('Error'))
    expect((await screen.findByText('最高档位需要升级客户端')).parentElement).toHaveTextContent(
      'ConfigNetworkPage.effortMax',
    )
    expect(screen.getByText('AIReasoningEffort.probeUnsupported').parentElement).toHaveTextContent(
      'ConfigNetworkPage.effortXhigh',
    )
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortMax' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
    await waitFor(() => expect(defaultProbeCount).toBe(2))
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortMax' })).toBeInTheDocument()
    expect(screen.queryByText('Error')).not.toBeInTheDocument()
  })

  it('在模型列表内直接选择思考档位，关闭后保存；重新打开使用缓存优先探测', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      return Promise.resolve({ Probed: true, SupportedEfforts: ['off', 'low', 'medium', 'high', 'xhigh', 'max'] })
    })
    const dropdown = await openModels()
    const highEffort = await within(dropdown).findByRole('button', { name: 'ConfigNetworkPage.effortHigh' })
    await waitFor(() => expect(highEffort).toBeEnabled())
    fireEvent.click(highEffort)
    expect(highEffort).toHaveAttribute('aria-pressed', 'true')
    expect(dropdown).toBeVisible()
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        expect.objectContaining({
          IntelligentModels: expect.arrayContaining([
            expect.objectContaining({
              ModelName: 'model-a',
              Provider: expect.objectContaining({ ReasoningEffort: 'high' }),
            }),
          ]),
        }),
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
    await waitFor(() => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)).toHaveLength(2))
    fireEvent.click(screen.getByText('model-b'))
    await waitFor(() => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)).toHaveLength(3))
    expect(mocks.probe.mock.lastCall?.[0].Model).toBe('model-b')
  })

  it('切换模型后忽略先前模型迟到的探测结果', async () => {
    let resolveFirst!: (value: object) => void
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      if (params.Model === 'model-a') {
        return new Promise((resolve) => {
          resolveFirst = resolve
        })
      }
      return Promise.resolve({ Probed: true, SupportedEfforts: ['off', 'low', 'medium', 'high', 'xhigh', 'max'] })
    })
    const dropdown = await openModels()
    await waitFor(() => expect(mocks.probe.mock.calls.some(([p]) => !p.CacheOnly && p.Model === 'model-a')).toBe(true))
    fireEvent.click(within(dropdown).getByText('model-b'))
    await waitFor(() => expect(mocks.probe.mock.calls.some(([p]) => !p.CacheOnly && p.Model === 'model-b')).toBe(true))
    await act(async () => resolveFirst({ MaxSupported: false, XhighSupported: false }))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(mocks.save.mock.lastCall?.[0].IntelligentModels[0]).toMatchObject({
      ModelName: 'model-b',
      ProbedExtendedEfforts: ['xhigh', 'max'],
    })
  })

  it.each([false, true])('同名模型换连接后重新探测并丢弃旧结果（旧请求先完成：%s）', async (oldResultFirst) => {
    const resolvers: Array<(value: object) => void> = []
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      return new Promise((resolve) => {
        resolvers.push(resolve)
      })
    })
    const dropdown = await openModels()
    await waitFor(() => expect(resolvers).toHaveLength(1))
    if (oldResultFirst) {
      await act(async () => resolvers[0]({ MaxSupported: true, XhighSupported: true }))
    }

    const config = useAIGlobalConfigStore.getState().aiGlobalConfig
    const [model, ...rest] = config.IntelligentModels
    const provider = { ...model.Provider, BaseURL: 'https://new-gateway.example/v1' }
    act(() =>
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...config,
        IntelligentModels: [{ ...model, Provider: provider }, ...rest],
      }),
    )
    await waitFor(() => expect(resolvers).toHaveLength(2))
    expect(mocks.probe).toHaveBeenLastCalledWith({ Config: provider, Model: model.ModelName }, true)
    if (!oldResultFirst) {
      await act(async () => resolvers[0]({ MaxSupported: true, XhighSupported: true }))
    }
    expect(within(dropdown).queryByRole('button', { name: 'ConfigNetworkPage.effortMax' })).not.toBeInTheDocument()
    await act(async () => resolvers[1]({ MaxSupported: false, XhighSupported: true }))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(mocks.save.mock.lastCall?.[0].IntelligentModels[0]).toMatchObject({
      ModelName: model.ModelName,
      Provider: provider,
      ProbedExtendedEfforts: ['xhigh'],
    })
  })

  it.each([false, true])('并发刷新全部结束后才清除 loading（新请求先结束：%s）', async (latestFirst) => {
    vi.useFakeTimers()
    const completions: Array<() => void> = []
    mocks.load.mockImplementation(() => new Promise<void>((resolve) => completions.push(resolve)))
    render(<EnterpriseAIModelSelect />)
    fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
    await act(async () => vi.advanceTimersByTimeAsync(250))
    act(() => emiter.emit('onRefreshAvailableAIModelList'))
    expect(mocks.load).toHaveBeenCalledTimes(2)
    const refresh = within(screen.getByRole('region', { name: '模型列表' })).getByRole('button', {
      name: 'YakitButton.refresh',
    })
    expect(refresh).toHaveClass('ant-btn-loading')

    await act(async () => completions[latestFirst ? 1 : 0]())
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(refresh).toHaveClass('ant-btn-loading')
    await act(async () => completions[latestFirst ? 0 : 1]())
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(refresh).not.toHaveClass('ant-btn-loading')
  })

  it('请求在组件卸载后才完成时不再安排延迟收尾', async () => {
    vi.useFakeTimers()
    let resolveLoad!: () => void
    mocks.load.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveLoad = resolve
        }),
    )
    const { unmount } = render(<EnterpriseAIModelSelect />)
    unmount()
    const pendingTimers = vi.getTimerCount()
    await act(async () => resolveLoad())
    expect(vi.getTimerCount()).toBe(pendingTimers)
  })

  it('首次空配置新增模型后，收到可用模型刷新事件即可显示选择器', async () => {
    mocks.refresh.mockImplementationOnce(() => {
      applyModels({
        onlineModelsTotal: 0,
        localModelsTotal: 0,
        localModels: [],
        onlineModels: { ...defaultAIGlobalConfig },
      })
      return Promise.resolve()
    })
    render(<EnterpriseAIModelSelect />)
    expect(screen.queryByRole('button', { name: '打开选择' })).not.toBeInTheDocument()
    act(() => emiter.emit('onRefreshAvailableAIModelList'))
    fireEvent.click(await screen.findByRole('button', { name: '打开选择' }))
    expect(screen.getByText('model-a')).toBeVisible()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('设置页删除全部模型后，回页的空响应清空列表且不写回旧配置', async () => {
    vi.useFakeTimers()
    const { rerender } = render(<EnterpriseAIModelSelect />)
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(screen.getByRole('button', { name: '打开选择' })).toBeVisible()

    mocks.inViewport = false
    rerender(<EnterpriseAIModelSelect className="hidden-page" />)
    mocks.refresh.mockImplementationOnce(() => {
      applyModels({
        onlineModelsTotal: 0,
        localModelsTotal: 0,
        localModels: [],
        onlineModels: { ...defaultAIGlobalConfig },
      })
      return Promise.resolve()
    })
    mocks.inViewport = true
    rerender(<EnterpriseAIModelSelect />)
    await act(async () => vi.advanceTimersByTimeAsync(500))

    expect(mocks.load).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: '打开选择' })).not.toBeInTheDocument()
    expect(screen.queryByText('model-a')).not.toBeInTheDocument()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it.each([false, true])('保留重新打开后的新选择并保存（第二次关闭前完成上次保存：%s）', async (completed) => {
    let completeSave!: () => void
    mocks.save.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        completeSave = resolve
      }),
    )
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByText('model-b'))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][0].IntelligentModels[0].ModelName).toBe('model-b')

    fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
    fireEvent.click(screen.getByText('model-a'))
    if (completed) await act(async () => completeSave())
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))

    expect(mocks.save).toHaveBeenCalledTimes(2)
    expect(mocks.save.mock.calls[1][0].IntelligentModels[0].ModelName).toBe('model-a')
    if (!completed) await act(async () => completeSave())
  })

  it('编辑名称请求透传自定义连接地址、协议、端点与请求头', async () => {
    mocks.refresh.mockImplementationOnce(() => {
      applyModels({
        onlineModelsTotal: 1,
        localModelsTotal: 0,
        localModels: [],
        onlineModels: {
          ...defaultAIGlobalConfig,
          IntelligentModels: [
            {
              ModelName: 'custom-model',
              ProviderId: 'custom',
              ExtraParams: [],
              Provider: {
                Type: 'custom',
                APIKey: 'test-key',
                APIType: 'responses',
                Domain: 'gateway.example',
                NoHttps: true,
                Proxy: 'http://proxy.example',
                BaseURL: 'https://gateway.example/v1',
                Endpoint: '/models',
                EnableEndpoint: true,
                Headers: [{ Key: 'X-Tenant', Value: 'test' }],
              },
            },
          ],
        },
      })
      return Promise.resolve()
    })
    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    await screen.findByText('model-edited')
    expect(JSON.parse(mocks.names.mock.calls[0][0].Config)).toEqual({
      Type: 'custom',
      api_key: 'test-key',
      api_type: 'responses',
      domain: 'gateway.example',
      no_https: true,
      proxy: 'http://proxy.example',
      base_url: 'https://gateway.example/v1',
      endpoint: '/models',
      enable_endpoint: true,
      Headers: [{ Key: 'X-Tenant', Value: 'test' }],
    })
  })

  it.each([false, true])('重排后按连接加载名称，旧请求不会串入新模型（重排前完成：%s）', async (completed) => {
    let resolveFirst!: (value: { ModelName: string[] }) => void
    mocks.names.mockImplementation(({ Config }) => {
      if (JSON.parse(Config).base_url === 'https://provider-a.example/v1') {
        return new Promise((resolve) => {
          resolveFirst = resolve
        })
      }
      return Promise.resolve({ ModelName: ['provider-b-model'] })
    })
    mocks.refresh.mockImplementationOnce(() => {
      applyModels({
        onlineModelsTotal: 2,
        localModelsTotal: 0,
        localModels: [],
        onlineModels: {
          ...defaultAIGlobalConfig,
          IntelligentModels: ['a', 'b'].map((id) => ({
            ModelName: `model-${id}`,
            ProviderId: id,
            ExtraParams: [],
            Provider: { Type: 'custom', BaseURL: `https://provider-${id}.example/v1` },
          })),
        },
      })
      return Promise.resolve()
    })

    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    await waitFor(() => expect(mocks.names).toHaveBeenCalledTimes(1))
    if (completed) {
      await act(async () => resolveFirst({ ModelName: ['provider-a-model'] }))
      await screen.findByText('provider-a-model')
    }

    fireEvent.click(within(dropdown).getByText('model-b'))
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    await waitFor(() => expect(mocks.names).toHaveBeenCalledTimes(2))
    expect(JSON.parse(mocks.names.mock.calls[1][0].Config).base_url).toBe('https://provider-b.example/v1')
    await screen.findByText('provider-b-model')
    if (!completed) {
      await act(async () => resolveFirst({ ModelName: ['provider-a-model'] }))
    }
    expect(screen.queryByText('provider-a-model')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('provider-b-model'))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    expect(mocks.save.mock.calls[0][0].IntelligentModels[0]).toMatchObject({
      ModelName: 'provider-b-model',
      ProviderId: 'b',
      Provider: { BaseURL: 'https://provider-b.example/v1' },
    })
  })

  it('编辑浮层的标题、空态和刷新按钮使用国际化文案', async () => {
    mocks.names.mockResolvedValueOnce({ ModelName: [] })
    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    expect(await screen.findByText('AIModelSelect.emptyModels')).toBeVisible()
    expect(within(dropdown).getByText('AIModelSelect.selectModel')).toBeVisible()
    expect(within(dropdown).getByText('AiAgengt.intelligentModels')).toBeVisible()
    const editor = screen.getByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(within(editor).getByText('AIModelSelect.selectModel')).toBeVisible()
    const refreshButtons = within(editor).getAllByRole('button', { name: 'YakitButton.refresh' })
    expect(refreshButtons).toHaveLength(2)
    refreshButtons.forEach((button) => expect(button).toBeVisible())
    expect(screen.queryByText('模型选择')).not.toBeInTheDocument()
    expect(screen.queryByText('未获取到数据，可点击')).not.toBeInTheDocument()
  })

  it('AI 页内新增模型成功后直接刷新选择器，不通知模型管理列表', async () => {
    const emit = vi.spyOn(emiter, 'emit')
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByRole('button', { name: 'AIModelList.addModel' }))
    expect(mocks.configure).toHaveBeenCalledTimes(1)
    act(() => mocks.configure.mock.calls[0][0].onSuccess())
    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2))
    expect(emit).not.toHaveBeenCalledWith('onRefreshAIModelList')
  })

  it('离开 AI 页时不响应同步事件，切回后重新加载最新模型', async () => {
    vi.useFakeTimers()
    const { rerender } = render(<EnterpriseAIModelSelect />)
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(mocks.load).toHaveBeenCalledTimes(1)

    mocks.inViewport = false
    rerender(<EnterpriseAIModelSelect className="hidden-page" />)
    act(() => emiter.emit('onRefreshAvailableAIModelList'))
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(mocks.load).toHaveBeenCalledTimes(1)

    mocks.refresh.mockImplementationOnce(() => {
      applyModels({
        onlineModelsTotal: 1,
        localModelsTotal: 0,
        localModels: [],
        onlineModels: {
          ...defaultAIGlobalConfig,
          IntelligentModels: [
            { ModelName: 'updated-in-settings', ProviderId: 'provider', ExtraParams: [], Provider: { Type: 'test' } },
          ],
        },
      })
      return Promise.resolve()
    })
    mocks.inViewport = true
    rerender(<EnterpriseAIModelSelect />)
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(mocks.load).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
    expect(screen.getByText('updated-in-settings')).toBeVisible()
  })

  it('仅可用模型刷新事件触发重新加载，卸载后取消订阅', async () => {
    vi.useFakeTimers()
    render(<EnterpriseAIModelSelect />)
    await act(async () => vi.advanceTimersByTimeAsync(500))
    mocks.load.mockClear()

    act(() => emiter.emit('onRefreshAIModelList'))
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(mocks.load).not.toHaveBeenCalled()

    act(() => emiter.emit('onRefreshAvailableAIModelList'))
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(mocks.load).toHaveBeenCalledTimes(1)

    cleanup()
    act(() => emiter.emit('onRefreshAvailableAIModelList'))
    await act(async () => vi.advanceTimersByTimeAsync(500))
    expect(mocks.load).toHaveBeenCalledTimes(1)
  })

  it('标题栏提供带国际化名称的新增、管理和刷新按钮', async () => {
    const dropdown = await openModels()
    expect(within(dropdown).getByText('model-a')).toBeInTheDocument()
    const configButton = within(dropdown).getByRole('button', { name: 'AIModelSelect.manageModels' })
    expect(configButton).toBeVisible()
    const refreshButton = within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })
    expect(within(dropdown).getByRole('button', { name: 'AIModelList.addModel' })).toBeVisible()
    expect(mocks.configure).not.toHaveBeenCalled()
    await waitFor(() => expect(refreshButton).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(refreshButton)
    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(mocks.probe.mock.calls.filter(([p]) => p.ForceRefresh)).toHaveLength(1))
    expect(mocks.probe.mock.calls.filter(([p]) => p.CacheOnly)).toHaveLength(1)
    expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)).toHaveLength(1)
    expect(mocks.probe.mock.lastCall?.[0]).toMatchObject({ Model: 'model-a', ForceRefresh: true })
  })

  it('选择模型后关闭下拉，将选择结果保存为首选模型', async () => {
    const dropdown = await openModels()
    fireEvent.click(within(dropdown).getByText('model-b'))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        expect.objectContaining({
          IntelligentModels: [
            expect.objectContaining({ ModelName: 'model-b' }),
            expect.objectContaining({ ModelName: 'model-a' }),
          ],
        }),
      ),
    )
  })

  it('悬停编辑按钮后仍可加载模型名称、编辑并保存', async () => {
    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    fireEvent.click(await screen.findByText('model-edited'))
    expect(JSON.parse(mocks.names.mock.calls[0][0].Config)).toEqual({
      Type: 'test-provider',
      api_key: '',
      api_type: '',
      domain: '',
      no_https: false,
      proxy: '',
      base_url: '',
      endpoint: '',
      enable_endpoint: false,
      Headers: [],
    })
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        expect.objectContaining({
          IntelligentModels: [
            expect.objectContaining({ ModelName: 'model-edited' }),
            expect.objectContaining({ ModelName: 'model-b' }),
          ],
        }),
      ),
    )
  })

  it('二级模型名列表按名称展示已配置模型的识图能力', async () => {
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'model-a',
            ProviderId: 'model-a',
            ExtraParams: [],
            Provider: { Type: 'test-provider' },
            SupportsImageInput: true,
            SupportsImageToolCalling: false,
          },
        ],
      })
      return Promise.resolve()
    })
    mocks.names.mockResolvedValue({
      ModelName: ['model-a', 'model-unknown'],
      Models: [{ ModelName: 'model-a', SupportsImageInput: true, SupportsImageToolCalling: false }],
    })

    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    const editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(await within(editor).findByText('model-a')).toBeVisible()
    expect(within(editor).getByText('model-unknown')).toBeVisible()
    const statusIcons = within(editor).getAllByRole('img', { name: /ModelVision.readImage/ })
    expect(statusIcons).toHaveLength(1)
    expect(statusIcons[0]).toHaveAccessibleName(
      'ModelVision.readImage: ModelVision.supported; ModelVision.imageTools: ModelVision.unsupported',
    )
  })

  it('二级模型名列表使用模型列表返回的识图能力', async () => {
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'model-a',
            ProviderId: 'model-a',
            ExtraParams: [],
            Provider: { Type: 'test-provider' },
          },
        ],
      })
      return Promise.resolve()
    })
    mocks.names.mockResolvedValue({
      ModelName: ['model-a', 'listed-vision'],
      Models: [{ ModelName: 'listed-vision', SupportsImageInput: true, SupportsImageToolCalling: false }],
    })

    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    const editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(await within(editor).findByText('listed-vision')).toBeVisible()
    expect(
      within(editor).getByRole('img', {
        name: 'ModelVision.readImage: ModelVision.supported; ModelVision.imageTools: ModelVision.unsupported',
      }),
    ).toBeInTheDocument()
  })

  it('saves the list capability after renaming to a listed model', async () => {
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'standard',
            ProviderId: 'standard',
            ExtraParams: [],
            Provider: { Type: 'test-provider' },
          },
        ],
      })
      return Promise.resolve()
    })
    mocks.names.mockResolvedValue({
      ModelName: ['standard', 'listed-vision'],
      Models: [
        { ModelName: 'standard' },
        { ModelName: 'listed-vision', SupportsImageInput: true, SupportsImageToolCalling: false },
      ],
    })

    const dropdown = await openModels()
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    const editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    fireEvent.click(await within(editor).findByText('listed-vision'))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved).toMatchObject({
      ModelName: 'listed-vision',
      SupportsImageInput: true,
      SupportsImageToolCalling: false,
    })
    expect(saved).not.toHaveProperty('ImageTokenEstimator')
  })

  it('does not show vision capability for a same-name model configured only on another connection', async () => {
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'model-a',
            ProviderId: 'provider-a',
            ExtraParams: [],
            Provider: { Type: 'provider-a' },
          },
          {
            ModelName: 'shared-model',
            ProviderId: 'provider-b',
            ExtraParams: [],
            Provider: { Type: 'provider-b' },
            SupportsImageInput: true,
            SupportsImageToolCalling: false,
          },
        ],
      })
      return Promise.resolve()
    })
    mocks.names.mockResolvedValue({
      ModelName: ['model-a', 'shared-model'],
      Models: [{ ModelName: 'model-a' }, { ModelName: 'shared-model' }],
    })

    const dropdown = await openModels()
    // 编辑项属于 provider-a；provider-b 的同名模型能力不能串到当前连接
    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    const editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(await within(editor).findByText('shared-model')).toBeVisible()
    expect(within(editor).queryByRole('img', { name: /ModelVision.readImage/ })).not.toBeInTheDocument()
  })

  it('切换模型后按列表能力展示，切回立即恢复识图图标', async () => {
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'standard',
            ProviderId: 'standard',
            ExtraParams: [],
            Provider: { Type: 'test-provider' },
            SupportsImageInput: true,
            SupportsImageToolCalling: false,
          },
        ],
      })
      return Promise.resolve()
    })
    mocks.names.mockResolvedValue({
      ModelName: ['standard', 'vision'],
      Models: [{ ModelName: 'standard', SupportsImageInput: true, SupportsImageToolCalling: false }],
    })

    render(<EnterpriseAIModelSelect />)
    fireEvent.click(await screen.findByRole('button', { name: '打开选择' }))
    const dropdown = screen.getByRole('region', { name: '模型列表' })
    const optionIcon = (scope: HTMLElement, name: string) =>
      within(within(scope).getByText(name).parentElement!).queryByRole('img', { name: /ModelVision.readImage/ })

    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    let editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(await within(editor).findByText('standard')).toBeVisible()
    expect(optionIcon(editor, 'standard')).toBeInTheDocument()

    // 切到未探测过的 vision，标准模型的列表能力仍然展示
    fireEvent.click(within(editor).getByText('vision'))
    editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    await waitFor(() => expect(optionIcon(editor, 'standard')).toBeInTheDocument())
    expect(optionIcon(editor, 'vision')).not.toBeInTheDocument()
    expect(within(dropdown).queryByRole('img', { name: /ModelVision.readImage/ })).not.toBeInTheDocument()

    // 切回 standard 时列表仍返回能力，立即恢复
    fireEvent.click(within(editor).getByText('standard'))
    await waitFor(() => expect(within(dropdown).getByRole('img', { name: /ModelVision.readImage/ })).toBeVisible())
    expect(optionIcon(editor, 'standard')).toBeInTheDocument()
    expect(optionIcon(editor, 'vision')).not.toBeInTheDocument()
  })

  it('does not restore a capability cleared by the authoritative config', async () => {
    mocks.probe.mockResolvedValue({ Probed: true, SupportedEfforts: ['off', 'low', 'medium', 'high'] })
    mocks.refresh.mockImplementation(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'standard',
            ProviderId: 'standard',
            ExtraParams: [],
            Provider: { Type: 'test-provider' },
            SupportsImageInput: true,
            SupportsImageToolCalling: false,
          },
        ],
      })
      return Promise.resolve()
    })
    mocks.names.mockResolvedValue({
      ModelName: ['standard', 'vision'],
      Models: [{ ModelName: 'standard', SupportsImageInput: true, SupportsImageToolCalling: false }],
    })

    render(<EnterpriseAIModelSelect />)
    fireEvent.click(await screen.findByRole('button', { name: '打开选择' }))
    const dropdown = screen.getByRole('region', { name: '模型列表' })
    const optionIcon = (scope: HTMLElement, name: string) =>
      within(within(scope).getByText(name).parentElement!).queryByRole('img', { name: /ModelVision.readImage/ })

    fireEvent.mouseEnter(getEditButtons(dropdown)[0])
    let editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    expect(await within(editor).findByText('standard')).toBeVisible()
    fireEvent.click(within(editor).getByText('vision'))
    editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    await waitFor(() => expect(optionIcon(editor, 'standard')).toBeInTheDocument())

    // 权威配置把 standard 的能力从已支持改为未探测，列表回读同步返回未探测
    mocks.names.mockResolvedValue({
      ModelName: ['standard', 'vision'],
      Models: [{ ModelName: 'standard' }, { ModelName: 'vision' }],
    })
    act(() => {
      useAIGlobalConfigStore.getState().setAIGlobalConfig({
        ...defaultAIGlobalConfig,
        IntelligentModels: [
          {
            ModelName: 'standard',
            ProviderId: 'standard',
            ExtraParams: [],
            Provider: { Type: 'test-provider' },
          },
        ],
      })
    })
    editor = await screen.findByRole('region', { name: 'AIModelSelect.selectModel' })
    fireEvent.click(within(editor).getByRole('button', { name: 'YakitButton.refresh' }))
    await waitFor(() => expect(optionIcon(editor, 'standard')).not.toBeInTheDocument())

    mocks.probe.mockResolvedValue({ Probed: true, SupportedEfforts: ['off', 'low', 'medium', 'high'] })
    fireEvent.click(within(editor).getByText('standard'))
    // 等待模型列表刷新结束，否则思考档位按钮仍处于禁用状态
    await waitFor(() =>
      expect(within(dropdown).getByRole('button', { name: 'YakitButton.refresh' })).not.toHaveClass('ant-btn-loading'),
    )
    await waitFor(() =>
      expect(within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeEnabled(),
    )
    // 制造一个与权威配置不同的改动，确保关闭时真的进入保存流程
    fireEvent.click(within(dropdown).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' }))
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved.ModelName).toBe('standard')
    expect(saved.Provider.ReasoningEffort).toBe('high')
    expect(saved).not.toHaveProperty('SupportsImageInput')
    expect(saved).not.toHaveProperty('SupportsImageToolCalling')
  })

  it.each([500, 700])('宽度变为 %s 时，即使未打开编辑浮层也关闭列表并保存模型选择', async (width) => {
    let resizeInput: (width: number) => void = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          resizeInput = (width) =>
            this.callback(
              [{ target, contentRect: { width, height: 120 } } as ResizeObserverEntry],
              this as unknown as ResizeObserver,
            )
        }
        disconnect() {}
        unobserve() {}
      },
    )
    const dropdown = await openModels()
    act(() => resizeInput(600))
    fireEvent.click(within(dropdown).getByText('model-b'))
    act(() => resizeInput(width))
    expect(screen.queryByRole('region', { name: '模型列表' })).not.toBeInTheDocument()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        IntelligentModels: [
          expect.objectContaining({ ModelName: 'model-b' }),
          expect.objectContaining({ ModelName: 'model-a' }),
        ],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
    act(() => resizeInput(width))
    expect(screen.getByRole('region', { name: '模型列表' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '关闭选择' }))
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it('选择器外层宽度变化时关闭一级和二级弹窗，高度变化不关闭，关闭后可重新打开', async () => {
    let resizeInput: (width: number, height: number) => void = () => {}
    let observedTarget: Element | undefined
    const disconnect = vi.fn()
    // 组件观察的是自身触发器元素（triggerRef），记录 observe 到的目标供用例主动触发尺寸变化。
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          observedTarget = target
          resizeInput = (width, height) =>
            this.callback(
              [{ target, contentRect: { width, height } } as ResizeObserverEntry],
              this as unknown as ResizeObserver,
            )
        }
        disconnect = disconnect
        unobserve() {}
      },
    )
    try {
      render(<EnterpriseAIModelSelect className="model-trigger" />)
      fireEvent.click(await screen.findByRole('button', { name: '打开选择' }))
      await waitFor(() => expect(observedTarget).toBe(document.querySelector('.model-trigger')))
      act(() => resizeInput(600, 120))
      const dropdown = screen.getByRole('region', { name: '模型列表' })
      expect(dropdown).toBeVisible()
      const measureDropdown = vi.spyOn(dropdown.firstElementChild!, 'getBoundingClientRect')
      measureDropdown.mockReturnValue(new DOMRect(100, 0, 200, 300))
      fireEvent.mouseEnter(getEditButtons(dropdown)[0])
      expect(await screen.findByText('model-edited')).toBeVisible()
      expect(screen.getByText('model-edited').closest('[style*="translate("]')).toHaveStyle({
        transform: 'translate(306px, 0px)',
      })

      act(() => resizeInput(600, 240))
      expect(screen.getByText('model-edited')).toBeVisible()
      expect(dropdown).toBeVisible()
      act(() => resizeInput(500, 240))
      expect(screen.queryByText('model-edited')).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: '模型列表' })).not.toBeInTheDocument()
      expect(disconnect).toHaveBeenCalled()
      expect(mocks.save).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: '打开选择' }))
      act(() => resizeInput(500, 240))
      const reopenedDropdown = screen.getByRole('region', { name: '模型列表' })
      const reopenedMeasureDropdown = vi.spyOn(reopenedDropdown.firstElementChild!, 'getBoundingClientRect')
      reopenedMeasureDropdown.mockReturnValue(new DOMRect(200, 0, 200, 300))
      fireEvent.mouseEnter(getEditButtons(reopenedDropdown)[0])
      expect(await screen.findByText('model-edited')).toBeVisible()
      expect(screen.getByText('model-edited').closest('[style*="translate("]')).toHaveStyle({
        transform: 'translate(406px, 0px)',
      })
      cleanup()
      expect(disconnect).toHaveBeenCalled()
    } finally {
      cleanup()
      vi.unstubAllGlobals()
    }
  })
  it('新契约 CacheOnly 命中后只展示受支持档位并对齐到 low，不渲染 off 占位', async () => {
    mocks.probe.mockImplementation(() => Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] }))
    const dropdown = await openModels()
    const group = await within(dropdown).findByRole('group', { name: 'AIReasoningEffort.selectQuality' })
    await waitFor(() =>
      expect(within(group).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeEnabled(),
    )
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
    expect(within(group).getByRole('button', { name: 'ConfigNetworkPage.effortLow' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(group).queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
    expect(within(group).queryByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).not.toBeInTheDocument()
  })
})
