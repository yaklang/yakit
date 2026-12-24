import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createRef } from 'react'
import type { FormInstance } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewAIThirdPartyApplicationConfigBase } from '../NewAIThirdPartyApplicationConfig'
import {
  AIModelForm,
  buildAIConfigHealthCheckConfig,
  buildAIConfigHealthCheckFormValues,
  formValueToAIConfigProvider,
} from '@/pages/ai-agent/aiModelList/aiModelForm/AIModelForm'
import type { AIGlobalConfig, AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'
import { AIModelTypeEnum } from '@/pages/ai-agent/defaultConstant'
import { AIOnlineModel } from '@/pages/ai-agent/aiModelList/AIModelList'
import providerExample from '../yakProviderExample.yak?raw'

// textarea 会将 Windows 检出的 CRLF 转为 LF。
const providerExampleTextareaValue = providerExample.replace(/\r\n/g, '\n')

const mocks = vi.hoisted(() => {
  const invoke = vi.fn()
  window.require = (() => ({ ipcRenderer: { invoke } })) as unknown as typeof window.require
  return {
    invoke,
    healthCheck: vi.fn(),
    probe: vi.fn(),
    visionProbe: vi.fn(),
    save: vi.fn(),
    config: {} as AIGlobalConfig,
  }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/envfile', () => ({ isMemfit: () => false, fetchEnv: () => 'yakit' }))
vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('@/utils/editors', () => ({ NewHTTPPacketEditor: () => null }))
vi.mock('@/utils/kv', () => ({ setRemoteValue: vi.fn() }))
vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: () => [
    { aiGlobalConfigRef: { current: mocks.config } },
    { getLastAIGlobalConfig: async () => mocks.config, setAIGlobalConfig: mocks.save },
  ],
}))
vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({
  YakitEditor: ({ value, setValue, readOnly }) => (
    <textarea
      aria-label="yak-model-script"
      value={value}
      onChange={(e) => setValue?.(e.target.value)}
      readOnly={readOnly}
    />
  ),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({ showYakitModal: vi.fn() }))
vi.mock('@/pages/plugins/operator/horizontalScrollCard/HorizontalScrollCard', () => ({
  HorizontalScrollCard: () => null,
}))
vi.mock('@/pages/mitm/MITMRule/MITMRuleFromModal', () => ({ InputHTTPHeaderForm: () => null }))
vi.mock('@/pages/ai-agent/aiModelList/installLlamaServerModelPrompt/InstallLlamaServerModelPrompt', () => ({}))
vi.mock('@/pages/ai-agent/aiModelList/aiStartModelForm/AIStartModelForm', () => ({}))
vi.mock('@/pages/ai-agent/aiModelList/addAIModel/AddAIModel', () => ({}))
vi.mock('@/pages/notepadManage/notepadManage/utils', () => ({ onOpenLocalFileByPath: vi.fn() }))
vi.mock('@/pages/ai-agent/aiModelList/utils', async () => {
  const { normalizeAIAPIType } = await import('@/pages/ai-agent/aiModelList/aiApiTypeOptions')
  const { getModelName } = await import('@/pages/ai-agent/aiModelList/modelName')
  return {
    getModelName,
    normalizeAIAPIType,
    grpcGetAIThirdPartyAppConfigTemplate: async () => ({
      Templates: [
        { Name: 'yak-script', Verbose: 'Yak script' },
        { Name: 'openai', Verbose: 'OpenAI' },
      ],
    }),
    grpcAIConfigHealthCheck: mocks.healthCheck,
    grpcQueryAIProviderAll: async () => ({ Providers: [] }),
    grpcProbeReasoningEffort: mocks.probe,
    grpcProbeModelVision: mocks.visionProbe,
    sortMemfitNameFirst: (names: string[]) => names,
  }
})

beforeEach(() => {
  mocks.invoke.mockReset().mockResolvedValue({ ModelName: ['remote-model'] })
  mocks.healthCheck.mockReset().mockResolvedValue({ Success: true })
  mocks.probe.mockReset().mockResolvedValue({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
  mocks.visionProbe.mockReset().mockResolvedValue({})
  mocks.save.mockReset().mockResolvedValue(undefined)
  mocks.config = { IntelligentModels: [], LightweightModels: [], VisionModels: [] } as unknown as AIGlobalConfig
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
})

describe('Yak script model configuration', () => {
  const script = 'chat = func(req, emit) { return "hello" }'
  const provider = { Type: 'yak-script', Script: script, EnableNativeToolCalling: false }

  it.each([false, true])('tests a saved script from the model list (native tools=%s)', async (enableNative) => {
    const savedProvider = { ...provider, EnableNativeToolCalling: enableNative }
    const onSelect = vi.fn()
    render(
      <AIOnlineModel
        list={[{ ProviderId: '', Provider: savedProvider, ModelName: 'my-script', ExtraParams: [] }]}
        modelType={AIModelTypeEnum.TierIntelligent}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
        onSelect={onSelect}
      />,
    )
    fireEvent.click(screen.getAllByRole('button')[0])
    await waitFor(() => expect(mocks.healthCheck).toHaveBeenCalledWith({ Config: savedProvider, Content: '测试成功' }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('adds a script model with the default editor template through the real save flow', async () => {
    const existing: AIModelConfig = {
      ContextOwnerId: 'saved-owner',
      ModelName: 'existing-script',
      ProviderId: '',
      Provider: provider,
      ExtraParams: [],
    }
    mocks.config.IntelligentModels = [existing]
    render(<AIModelForm onClose={vi.fn()} />)
    fireEvent.change(await screen.findByRole('combobox', { name: 'ConfigNetworkPage.typeLabel' }), {
      target: { value: 'yak-script' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'ConfigNetworkPage.scriptConfigName' }), {
      target: { value: 'script-model' },
    })
    expect(screen.getByRole('switch', { name: 'ConfigNetworkPage.nativeToolCalling' })).not.toBeChecked()
    const editor = await screen.findByLabelText('yak-model-script')
    expect(editor).toHaveValue(providerExampleTextareaValue)
    expect(screen.queryByText('ConfigNetworkPage.scriptTemplate')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.loadProviderExample' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIModelList.confirmAddBtn' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    const [unchanged, saved] = mocks.save.mock.calls[0][0].IntelligentModels
    expect(unchanged).toEqual(existing)
    expect(saved).not.toHaveProperty('ContextOwnerId')
    expect(saved.ModelName).toBe('script-model')
    expect(saved.Provider).toEqual({
      Type: 'yak-script',
      Script: providerExample,
      EnableNativeToolCalling: false,
    })
    expect(mocks.invoke).not.toHaveBeenCalled()
  })

  it('round-trips script and protocol switch without connection fields', async () => {
    const ref = createRef<{ form: FormInstance }>()
    render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{
          ...buildAIConfigHealthCheckFormValues(provider),
          model: 'my-script',
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    expect(await screen.findByLabelText('yak-model-script')).toHaveValue(script)
    expect(screen.queryByLabelText('ConfigNetworkPage.effortLabel')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('ConfigNetworkPage.APItype')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.modelNameRefreshBtn' })).not.toBeInTheDocument()
    let values: any
    await act(async () => {
      values = await ref.current!.form.validateFields()
    })
    const saved = formValueToAIConfigProvider(values)
    expect(saved).toEqual(provider)
    expect(buildAIConfigHealthCheckConfig(values)).toEqual(provider)
    expect(buildAIConfigHealthCheckFormValues(saved)).toEqual({
      Type: 'yak-script',
      script,
      enable_native_tool_calling: false,
    })
    for (const label of ['ApiKey', 'BaseURL', 'Endpoint', 'Header', 'ConfigNetworkPage.scriptTimeout']) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
    }
    expect(screen.queryByText('ConfigNetworkPage.advancedConfigTitle')).not.toBeInTheDocument()
    expect(
      formValueToAIConfigProvider({
        ...values,
        api_key: 'stale',
        base_url: 'https://ignored.invalid',
        ExtraParams: [{ Key: 'tenant', Value: 'ignored' }],
      }),
    ).toEqual(provider)
    expect(mocks.invoke).not.toHaveBeenCalled()
  })

  it('validates nonempty scripts without separate parameter or timeout fields', async () => {
    const ref = createRef<{ form: FormInstance }>()
    render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{ Type: 'yak-script', model_type: AIModelTypeEnum.TierIntelligent }}
      />,
    )
    const editor = await screen.findByLabelText('yak-model-script')
    expect(editor).toHaveValue(providerExampleTextareaValue)
    const form = ref.current!.form
    expect(screen.queryByLabelText('ConfigNetworkPage.scriptParams')).not.toBeInTheDocument()
    await act(async () => {
      form.setFieldsValue({ script: '   ' })
      await expect(form.validateFields()).rejects.toMatchObject({
        errorFields: expect.arrayContaining([expect.objectContaining({ name: ['script'] })]),
      })
    })
  })

  it.each(['script', 'native tools'])('invalidates vision results after changing %s', async (field) => {
    const item: AIModelConfig = {
      ProviderId: '',
      ModelName: 'my-script',
      Provider: { ...provider, EnableNativeToolCalling: false },
      ExtraParams: [],
      SupportsImageInput: true,
      SupportsImageToolCalling: true,
      ImageTokenEstimator: 'tile512',
    }
    mocks.config.IntelligentModels = [item]
    mocks.visionProbe.mockResolvedValueOnce({ SupportsImageInput: true, SupportsImageToolCalling: true })
    render(<AIModelForm item={item} aiModelType={AIModelTypeEnum.TierIntelligent} onClose={vi.fn()} />)
    const editor = await screen.findByLabelText('yak-model-script')
    fireEvent.click(screen.getByRole('button', { name: 'ModelVision.detect' }))
    await waitFor(() => expect(mocks.visionProbe).toHaveBeenCalledTimes(1))
    expect(screen.getAllByText('ModelVision.supported')).toHaveLength(2)

    if (field === 'script') {
      fireEvent.change(editor, { target: { value: 'chat = func(req, emit) { emit("updated"); return nil }' } })
    } else {
      fireEvent.click(screen.getByRole('switch', { name: 'ConfigNetworkPage.nativeToolCalling' }))
    }
    await waitFor(() => expect(screen.getAllByText('ModelVision.unknown')).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    expect(mocks.visionProbe).toHaveBeenCalledTimes(2)
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved.SupportsImageInput).toBeUndefined()
    expect(saved.SupportsImageToolCalling).toBeUndefined()
    expect(saved.ImageTokenEstimator).toBeUndefined()
  })

  it.each([false, true])('tests and saves the edited script and switch (native=%s)', async (enableNative) => {
    const moveTier = enableNative
    const edited = 'chat = func(req, emit) { emit("edited"); return nil }'
    const item = {
      ContextOwnerId: 'saved-owner',
      ModelName: 'my-script',
      Provider: provider,
      ExtraParams: [{ Key: 'unrelated', Value: 'keep' }],
    } as AIModelConfig
    mocks.config.IntelligentModels = [item]
    const onClose = vi.fn()
    const { unmount } = render(
      <AIModelForm item={item} aiModelType={AIModelTypeEnum.TierIntelligent} onClose={onClose} />,
    )
    const editor = await screen.findByLabelText('yak-model-script')
    expect(editor).toHaveValue(script)
    fireEvent.change(editor, { target: { value: edited } })
    if (enableNative) fireEvent.click(screen.getByRole('switch', { name: 'ConfigNetworkPage.nativeToolCalling' }))
    if (moveTier) {
      fireEvent.mouseDown(screen.getByRole('combobox', { name: 'ConfigNetworkPage.modelType' }))
      fireEvent.click(await screen.findByTitle('ConfigNetworkPage.lightweightModel'))
    }
    fireEvent.click(screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    expect(mocks.healthCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        Config: { Type: 'yak-script', Script: edited, EnableNativeToolCalling: enableNative },
      }),
    )
    const config = mocks.save.mock.calls[0][0]
    const saved = (moveTier ? config.LightweightModels : config.IntelligentModels)[0]
    if (moveTier) expect(config.IntelligentModels).toEqual([])
    expect(saved.ContextOwnerId).toBe(item.ContextOwnerId)
    expect(saved.ExtraParams).toEqual([])
    expect(saved.Provider).toEqual({ Type: 'yak-script', Script: edited, EnableNativeToolCalling: enableNative })
    expect(onClose).toHaveBeenCalledOnce()
    unmount()
    render(
      <AIModelForm
        item={saved}
        aiModelType={moveTier ? AIModelTypeEnum.TierLightweight : AIModelTypeEnum.TierIntelligent}
        onClose={onClose}
      />,
    )
    expect(await screen.findByLabelText('yak-model-script')).toHaveValue(edited)
    expect(screen.getByRole('switch', { name: 'ConfigNetworkPage.nativeToolCalling' })).toHaveAttribute(
      'aria-checked',
      String(enableNative),
    )
  })

  it('shows source and disabled protocol switch in the read-only view', () => {
    render(
      <NewAIThirdPartyApplicationConfigBase
        readOnly
        formValues={{
          ...buildAIConfigHealthCheckFormValues(provider),
          model: 'my-script',
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    expect(screen.getByDisplayValue(script)).toBeInTheDocument()
    expect(screen.getByRole('switch')).toBeDisabled()
    expect(screen.queryByText('ConfigNetworkPage.advancedConfigTitle')).not.toBeInTheDocument()
    expect(screen.queryByText('ConfigNetworkPage.scriptTimeout')).not.toBeInTheDocument()
  })

  it('resets the script draft and native tools when switching providers', async () => {
    const ref = createRef<{ form: FormInstance }>()
    render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{
          ...buildAIConfigHealthCheckFormValues({ ...provider, EnableNativeToolCalling: true }),
          model: 'my-script',
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    await screen.findByLabelText('yak-model-script')
    fireEvent.change(screen.getByRole('combobox', { name: 'ConfigNetworkPage.typeLabel' }), {
      target: { value: 'openai' },
    })
    await screen.findByText('ConfigNetworkPage.effortLabel')
    expect(screen.queryByLabelText('yak-model-script')).not.toBeInTheDocument()
    expect(formValueToAIConfigProvider(ref.current!.form.getFieldsValue()).ExtraParams).toEqual([])
    fireEvent.change(screen.getByRole('combobox', { name: 'ConfigNetworkPage.typeLabel' }), {
      target: { value: 'yak-script' },
    })
    expect(await screen.findByLabelText('yak-model-script')).toHaveValue(providerExampleTextareaValue)
    expect(screen.getByRole('switch', { name: 'ConfigNetworkPage.nativeToolCalling' })).not.toBeChecked()
    expect(formValueToAIConfigProvider(ref.current!.form.getFieldsValue())).toEqual({
      Type: 'yak-script',
      Script: providerExample,
      EnableNativeToolCalling: false,
    })
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('NewAIThirdPartyApplicationConfigBase model discovery', () => {
  it.each([false, true])(
    'serializes the actual form through both converters (enable_endpoint=%s)',
    async (enableEndpoint) => {
      const formValues = {
        Type: 'custom',
        api_key: 'test-api-key',
        api_type: 'responses',
        model: 'configured-model',
        base_url: 'https://models.example.test/v1',
        endpoint: 'https://endpoint.example.test/responses',
        enable_endpoint: enableEndpoint,
        proxy: 'http://proxy.example.test:8080',
        Headers: [{ Key: 'X-Tenant', Value: 'tenant-a' }],
        MaxTokens: 4096,
        Temperature: 0,
        _EffortProbed: true,
        _ProbedExtendedEfforts: ['xhigh'],
      }
      render(<NewAIThirdPartyApplicationConfigBase formValues={formValues} />)

      const field = await screen.findByLabelText(enableEndpoint ? 'Endpoint' : 'BaseURL')
      const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.modelNameRefreshBtn' })
      fireEvent.click(refresh)
      await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('ListAiModel', expect.any(Object)))
      const config = JSON.parse(mocks.invoke.mock.calls.at(-1)![1].Config)
      // 与 providerToListAiModelConfig 对齐：ExtraParams 不传给 ListAiModel（后端未使用该字段）
      expect(config).not.toHaveProperty('ExtraParams')
      expect(config).toEqual({
        Type: 'custom',
        api_key: 'test-api-key',
        api_type: 'responses',
        domain: '',
        no_https: false,
        proxy: 'http://proxy.example.test:8080',
        base_url: enableEndpoint ? '' : 'https://models.example.test/v1',
        endpoint: enableEndpoint ? 'https://endpoint.example.test/responses' : '',
        enable_endpoint: enableEndpoint,
        Headers: [{ Key: 'X-Tenant', Value: 'tenant-a' }],
      })

      mocks.invoke.mockClear()
      fireEvent.change(field, { target: { value: 'https://updated.example.test/api' } })
      fireEvent.click(refresh)
      await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('ListAiModel', expect.any(Object)))
      expect(JSON.parse(mocks.invoke.mock.calls.at(-1)![1].Config)).toMatchObject({
        [enableEndpoint ? 'endpoint' : 'base_url']: 'https://updated.example.test/api',
        api_type: 'responses',
        enable_endpoint: enableEndpoint,
      })
    },
  )
})

describe('Saved reasoning effort results', () => {
  it.each([
    { changeBaseURL: false, reprobe: false, expectedEfforts: ['max'] },
    { changeBaseURL: true, reprobe: false, expectedEfforts: undefined },
    { changeBaseURL: true, reprobe: true, expectedEfforts: ['xhigh'] },
  ])(
    '按连接保存探测结果（修改 BaseURL：$changeBaseURL，重探：$reprobe）',
    async ({ changeBaseURL, reprobe, expectedEfforts }) => {
      const item: AIModelConfig = {
        ProviderId: '',
        ModelName: 'current-model',
        Provider: { Type: 'custom', APIKey: 'fixture-key', BaseURL: 'https://old-gateway.example/v1' },
        ExtraParams: [],
        EffortProbed: true,
        ProbedExtendedEfforts: ['max'],
      }
      mocks.config.IntelligentModels = [item]
      mocks.probe.mockImplementation((params: any) => {
        if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
        return Promise.resolve({
          Probed: true,
          SupportedEfforts: ['off', 'low', 'medium', 'high', 'xhigh'],
        })
      })
      render(<AIModelForm item={item} aiModelType={AIModelTypeEnum.TierIntelligent} onClose={vi.fn()} />)
      const baseURL = await screen.findByLabelText('BaseURL')
      if (changeBaseURL) fireEvent.change(baseURL, { target: { value: 'https://new-gateway.example/v1' } })
      if (reprobe) {
        fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
        expect(
          await screen.findByRole('button', { name: 'ConfigNetworkPage.effortXhigh' }, { timeout: 2000 }),
        ).toBeInTheDocument()
        const defaultProbeCalls = mocks.probe.mock.calls.filter(([params]) => !params.CacheOnly && !params.ForceRefresh)
        expect(defaultProbeCalls).toHaveLength(1)
        expect(defaultProbeCalls[0][0]).toEqual({
          Config: expect.objectContaining({ BaseURL: 'https://new-gateway.example/v1' }),
          Model: item.ModelName,
        })
        expect(defaultProbeCalls[0][1]).toBe(true)
      }
      fireEvent.click(screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' }))
      await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
      const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
      expect(saved.Provider.BaseURL).toBe(changeBaseURL ? 'https://new-gateway.example/v1' : item.Provider.BaseURL)
      expect(saved.EffortProbed).toBe(expectedEfforts ? true : undefined)
      expect(saved.ProbedExtendedEfforts).toEqual(expectedEfforts)
      expect(mocks.healthCheck.mock.calls[0][0].Config.ExtraParams).not.toContainEqual(
        expect.objectContaining({ Key: '_EffortProbeKey' }),
      )
    },
  )

  it('挂载用 CacheOnly 读取缓存，展开模型配置面板自动缓存优先探测，重新探测传 ForceRefresh', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.ForceRefresh) {
        return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high', 'xhigh'] })
      }
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    })
    render(
      <NewAIThirdPartyApplicationConfigBase
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: 'current-model',
          model_type: AIModelTypeEnum.TierIntelligent,
          ReasoningEffort: 'low',
        }}
      />,
    )
    await waitFor(() =>
      expect(mocks.probe).toHaveBeenCalledWith(
        expect.objectContaining({ CacheOnly: true, Model: 'current-model' }),
        true,
      ),
    )
    const cacheCalls = mocks.probe.mock.calls.filter(([params]) => params.CacheOnly)
    expect(cacheCalls).toHaveLength(1)

    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    await waitFor(
      () => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)).toHaveLength(1),
      { timeout: 2000 },
    )
    const defaultCall = mocks.probe.mock.calls.find(([p]) => !p.CacheOnly && !p.ForceRefresh)
    expect(defaultCall?.[0]).toEqual({ Config: expect.objectContaining({ Type: 'custom' }), Model: 'current-model' })
    expect(defaultCall?.[0]).not.toHaveProperty('CacheOnly')
    expect(defaultCall?.[0]).not.toHaveProperty('ForceRefresh')

    const group = await screen.findByRole('group', { name: 'ConfigNetworkPage.effortLabel' })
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
    expect(within(group).queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()

    const reprobeButton = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => expect(reprobeButton).toBeEnabled())
    await waitFor(() => expect(reprobeButton).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(reprobeButton)
    await waitFor(() => expect(mocks.probe.mock.calls.some(([p]) => p.ForceRefresh)).toBe(true))
    const forceCall = mocks.probe.mock.calls.find(([p]) => p.ForceRefresh)
    expect(forceCall?.[0]).toEqual({
      Config: expect.objectContaining({ Type: 'custom' }),
      Model: 'current-model',
      ForceRefresh: true,
    })
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toBeInTheDocument()
  })

  it('全局配置展示分段选择器、无配置提示且只在可探测时启用刷新', async () => {
    const ref = createRef<{ form: FormInstance }>()
    mocks.probe.mockImplementation((params: any) =>
      Promise.resolve(
        params.CacheOnly
          ? { Probed: true, SupportedEfforts: ['low', 'medium', 'high'] }
          : { Probed: true, SupportedEfforts: ['low', 'medium', 'high', 'xhigh'] },
      ),
    )
    const { unmount } = render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: 'current-model',
          model_type: AIModelTypeEnum.TierIntelligent,
          ReasoningEffort: 'low',
        }}
      />,
    )
    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    const group = await screen.findByRole('group', { name: 'ConfigNetworkPage.effortLabel' })
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => expect(refresh).toBeEnabled())
    fireEvent.click(within(group).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' }))
    expect(ref.current!.form.getFieldValue('ReasoningEffort')).toBe('high')
    fireEvent.mouseEnter(refresh)
    expect(await screen.findByText('ConfigNetworkPage.effortReprobe')).toBeInTheDocument()
    unmount()

    render(
      <NewAIThirdPartyApplicationConfigBase
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: '',
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    expect(screen.getByText('ConfigNetworkPage.effortSelectModelFirst')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'ConfigNetworkPage.effortLabel' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })).toBeDisabled()
  })

  it('全部档位不支持时仍可点击刷新重探并更新选项', async () => {
    mocks.probe.mockImplementation((params: any) =>
      Promise.resolve(
        params.ForceRefresh
          ? { Probed: true, SupportedEfforts: ['low', 'high'] }
          : { Probed: true, SupportedEfforts: [] },
      ),
    )
    render(
      <NewAIThirdPartyApplicationConfigBase
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: 'current-model',
          model_type: AIModelTypeEnum.TierIntelligent,
          ReasoningEffort: 'high',
        }}
      />,
    )
    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    expect(await screen.findByText('ConfigNetworkPage.effortUnsupportedAll')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).not.toBeInTheDocument()
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => expect(refresh).toBeEnabled())
    await waitFor(() => expect(refresh).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(refresh)
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortHigh' }, { timeout: 2000 })).toBeEnabled()
  })

  it('模型变化且面板打开时防抖合并自动探测，只探测最终模型', async () => {
    const ref = createRef<{ form: FormInstance }>()
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    })
    render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: 'first-model',
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    await waitFor(() =>
      expect(mocks.probe.mock.calls.filter(([p]) => p.CacheOnly && p.Model === 'first-model')).toHaveLength(1),
    )
    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    act(() => {
      ref.current!.form.setFieldsValue({ model: 'second-model' })
    })
    await waitFor(() =>
      expect(mocks.probe.mock.calls.some(([p]) => p.CacheOnly && p.Model === 'second-model')).toBe(true),
    )
    await waitFor(
      () => expect(mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)).toHaveLength(1),
      { timeout: 2000 },
    )
    const defaultCalls = mocks.probe.mock.calls.filter(([p]) => !p.CacheOnly && !p.ForceRefresh)
    expect(defaultCalls[0][0]).toEqual({ Config: expect.objectContaining({ Type: 'custom' }), Model: 'second-model' })
  })

  it('刷新探测期间仅刷新按钮保持单一 loading 状态', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.ForceRefresh) return new Promise(() => {})
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    })
    render(
      <NewAIThirdPartyApplicationConfigBase
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: 'current-model',
          model_type: AIModelTypeEnum.TierIntelligent,
          ReasoningEffort: 'low',
        }}
      />,
    )
    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => expect(refresh).toBeEnabled())
    await waitFor(() => expect(refresh).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(refresh)
    await waitFor(() => expect(refresh).toHaveClass('ant-btn-loading'))
    expect(document.querySelectorAll('.ant-btn-loading')).toHaveLength(1)
  })

  it('ForceRefresh 瞬时失败保留旧能力并展示诊断错误', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.ForceRefresh) {
        return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: 'upstream 429' })
      }
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    })
    render(
      <NewAIThirdPartyApplicationConfigBase
        formValues={{
          Type: 'custom',
          api_key: 'fixture-key',
          api_type: 'chat_completions',
          model: 'current-model',
          model_type: AIModelTypeEnum.TierIntelligent,
          ReasoningEffort: 'low',
        }}
      />,
    )
    await waitFor(() => expect(mocks.probe).toHaveBeenCalled())
    fireEvent.click(screen.getByText('ConfigNetworkPage.modelConfigTitle'))
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => expect(refresh).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(refresh)
    expect(await screen.findByText('upstream 429')).toBeInTheDocument()
  })
})

describe('Ordinary provider extension parameters', () => {
  const extras = [
    { Key: 'tenant', Value: 'tenant-a' },
    { Key: 'api_version', Value: '2026-01-01' },
    { Key: 'model', Value: 'stale-model' },
  ]
  const provider = { Type: 'openai', APIKey: 'fixture-key', ExtraParams: extras }

  it('preserves unknown parameters through editing and saving, replacing the stale model in health checks', async () => {
    mocks.visionProbe.mockResolvedValue({ SupportsImageInput: true, SupportsImageToolCalling: false })
    const item: AIModelConfig = {
      ProviderId: '',
      ModelName: 'current-model',
      Provider: provider,
      ExtraParams: [{ Key: 'model-option', Value: 'keep' }],
    }
    mocks.config.IntelligentModels = [item]
    const { unmount } = render(
      <AIModelForm item={item} aiModelType={AIModelTypeEnum.TierIntelligent} onClose={vi.fn()} />,
    )
    await screen.findByRole('combobox', { name: 'ConfigNetworkPage.typeLabel' })
    fireEvent.click(screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    expect(mocks.visionProbe).toHaveBeenCalledWith(expect.objectContaining({ Type: 'openai' }), 'current-model')
    const health = mocks.healthCheck.mock.calls[0][0].Config
    expect(health.ExtraParams).toEqual(
      expect.arrayContaining([
        { Key: 'tenant', Value: 'tenant-a' },
        { Key: 'api_version', Value: '2026-01-01' },
      ]),
    )
    expect(health.ExtraParams.filter(({ Key }) => Key === 'model')).toEqual([{ Key: 'model', Value: 'current-model' }])
    const saved = mocks.save.mock.calls[0][0].IntelligentModels[0]
    expect(saved.SupportsImageInput).toBe(true)
    expect(saved.SupportsImageToolCalling).toBe(false)
    expect(saved.Provider.ExtraParams).toEqual(extras)
    expect(saved.ExtraParams).toEqual(item.ExtraParams)
    expect(provider.ExtraParams).toEqual(extras)

    unmount()
    const ref = createRef<{ form: FormInstance }>()
    render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{
          ...buildAIConfigHealthCheckFormValues(saved.Provider),
          model: saved.ModelName,
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    expect(ref.current!.form.getFieldValue('ExtraParams')).toEqual(extras)
    expect(formValueToAIConfigProvider(ref.current!.form.getFieldsValue()).ExtraParams).toEqual(extras)
  })

  it('clears nonempty extension parameters when changing providers and does not restore them when switching back', async () => {
    const ref = createRef<{ form: FormInstance }>()
    render(
      <NewAIThirdPartyApplicationConfigBase
        ref={ref}
        formValues={{
          ...buildAIConfigHealthCheckFormValues(provider),
          model: 'current-model',
          model_type: AIModelTypeEnum.TierIntelligent,
        }}
      />,
    )
    const type = await screen.findByRole('combobox', { name: 'ConfigNetworkPage.typeLabel' })
    expect(ref.current!.form.getFieldValue('ExtraParams')).toEqual(extras)
    fireEvent.change(type, { target: { value: 'yak-script' } })
    await screen.findByLabelText('yak-model-script')
    expect(ref.current!.form.getFieldValue('ExtraParams')).toEqual([])
    fireEvent.change(type, { target: { value: 'openai' } })
    await screen.findByText('ConfigNetworkPage.effortLabel')
    const values = ref.current!.form.getFieldsValue()
    expect(values.ExtraParams).toEqual([])
    expect(formValueToAIConfigProvider(values).ExtraParams).toEqual([])
    const health = buildAIConfigHealthCheckConfig({ ...values, model: 'new-model' })
    expect(health.ExtraParams?.filter(({ Key }) => ['tenant', 'api_version', 'model'].includes(Key))).toEqual([
      { Key: 'model', Value: 'new-model' },
    ])
  })
})

describe('Vision capabilities for the model connection', () => {
  const renderModel = (capabilities: Partial<AIModelConfig> = {}) => {
    const item: AIModelConfig = {
      ProviderId: '',
      ModelName: 'current-model',
      Provider: { Type: 'custom', APIKey: 'fixture-key', BaseURL: 'https://old-gateway.example/v1' },
      ExtraParams: [],
      ...capabilities,
    }
    mocks.config.IntelligentModels = [item]
    render(<AIModelForm item={item} aiModelType={AIModelTypeEnum.TierIntelligent} onClose={vi.fn()} />)
    return screen.findByLabelText('BaseURL')
  }

  it('updates the displayed probe result when the connection changes', async () => {
    mocks.visionProbe.mockResolvedValue({ SupportsImageInput: true, SupportsImageToolCalling: false })
    const baseURL = await renderModel()
    fireEvent.click(screen.getByRole('button', { name: 'ModelVision.detect' }))
    await screen.findByText('ModelVision.supported')
    expect(screen.getByText('ModelVision.unsupported')).toBeInTheDocument()
    fireEvent.change(baseURL, { target: { value: 'https://new-gateway.example/v1' } })
    await waitFor(() => expect(screen.getAllByText('ModelVision.unknown')).toHaveLength(2))
    expect(screen.queryByText('ModelVision.supported')).not.toBeInTheDocument()
  })

  it.each([true, false])('skips the probe when saved image support is conclusive (%s)', async (imageSupport) => {
    await renderModel({ SupportsImageInput: imageSupport, SupportsImageToolCalling: imageSupport ? false : undefined })
    fireEvent.click(screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    expect(mocks.visionProbe).not.toHaveBeenCalled()
    expect(mocks.save.mock.calls[0][0].IntelligentModels[0].SupportsImageInput).toBe(imageSupport)
  })

  it('preserves a known read capability when the tool probe only reports its own result', async () => {
    await renderModel({ SupportsImageInput: true, ImageTokenEstimator: 'patch32' })
    mocks.visionProbe.mockResolvedValue({ SupportsImageToolCalling: false })
    fireEvent.click(screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
    expect(mocks.visionProbe).toHaveBeenCalledOnce()
    expect(mocks.save.mock.calls[0][0].IntelligentModels[0]).toMatchObject({
      SupportsImageInput: true,
      SupportsImageToolCalling: false,
      ImageTokenEstimator: 'patch32',
    })
  })

  it('does not save if the connection changes while its vision probe is pending', async () => {
    let finishProbe!: (value: unknown) => void
    mocks.visionProbe.mockReturnValue(
      new Promise((resolve) => {
        finishProbe = resolve
      }),
    )
    const baseURL = await renderModel()
    const submit = screen.getByRole('button', { name: 'AIModelList.testAndAddBtn' })
    fireEvent.click(submit)
    await waitFor(() => expect(mocks.visionProbe).toHaveBeenCalledOnce())
    fireEvent.change(baseURL, { target: { value: 'https://new-gateway.example/v1' } })
    await act(async () => finishProbe({ SupportsImageInput: true }))
    await waitFor(() => expect(submit).not.toHaveClass('ant-btn-loading'))
    expect(mocks.save).not.toHaveBeenCalled()
    expect(screen.getAllByText('ModelVision.unknown')).toHaveLength(2)
  })
})
