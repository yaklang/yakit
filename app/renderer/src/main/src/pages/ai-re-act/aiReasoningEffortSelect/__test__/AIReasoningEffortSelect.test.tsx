import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIChatSelect } from '../../aiReviewRuleSelect/AIReviewRuleSelect'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { AIReasoningEffortSelect } from '../AIReasoningEffortSelect'
import { grpcProbeReasoningEffort, type AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'

vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: () => [{ aiGlobalConfig: { IntelligentModels: [] } }, {}],
}))
vi.mock('@/pages/ai-agent/aiModelList/utils', () => ({ grpcProbeReasoningEffort: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0, i18n: { language: 'zh' } }),
}))

const baseModel: AIModelConfig = {
  ProviderId: 'provider-1',
  ModelName: 'model-1',
  Provider: { Type: 'openai', ReasoningEffort: 'low' },
  ExtraParams: [],
}

const ModelSelect = () => {
  const [open, setOpen] = useState(false)
  const [model, setModel] = useState<AIModelConfig>({
    ProviderId: 'provider-1',
    ModelName: 'model-1',
    Provider: { Type: 'openai', ReasoningEffort: 'low' },
    ExtraParams: [],
    EffortProbed: true,
  })
  return (
    <AIChatSelect
      open={open}
      setOpen={setOpen}
      value="select"
      optionLabelProp="label"
      dropdownRender={() => (
        <div data-testid="model-popup" onClick={(event) => event.stopPropagation()}>
          {open && <AIReasoningEffortSelect model={model} onChange={(mutate) => setModel(mutate)} />}
        </div>
      )}
    >
      <YakitSelect.Option value="select" label={<span data-testid="selected-model">model-1</span>}>
        model-1
      </YakitSelect.Option>
    </AIChatSelect>
  )
}

beforeEach(() => {
  vi.mocked(grpcProbeReasoningEffort).mockReset()
})

afterEach(cleanup)

describe('模型列表内的思考强度', () => {
  it('直接显示档位，点击后保持面板打开，点击外部后隐藏档位', async () => {
    render(<ModelSelect />)
    fireEvent.click(screen.getByTestId('selected-model'))
    const popup = await screen.findByTestId('model-popup')
    const group = within(popup).getByRole('group', { name: 'AIReasoningEffort.selectQuality' })
    await waitFor(() => expect(group).toBeVisible())
    expect(within(group).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    const high = within(group).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })
    fireEvent.mouseDown(high)
    fireEvent.click(high)
    expect(within(group).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(group).toBeVisible()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.mouseDown(document.body)
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'AIReasoningEffort.selectQuality' })).not.toBeInTheDocument(),
    )
    fireEvent.click(screen.getByTestId('selected-model'))
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('Probed=true 且只支持部分档位时仅展示受支持档位并对齐旧值', () => {
    const model = {
      ...baseModel,
      Provider: { ...baseModel.Provider, ReasoningEffort: 'off' },
    }
    render(
      <AIReasoningEffortSelect
        model={model}
        probeResponse={{ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] }}
        onChange={vi.fn()}
      />,
    )
    const buttons = within(screen.getByRole('group', { name: 'AIReasoningEffort.selectQuality' })).getAllByRole(
      'button',
    )
    expect(buttons.map((button) => button.textContent)).toEqual([
      'ConfigNetworkPage.effortDefault',
      'ConfigNetworkPage.effortLow',
      'ConfigNetworkPage.effortMedium',
      'ConfigNetworkPage.effortHigh',
    ])
    buttons.forEach((button) => expect(button).toBeEnabled())
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortLow' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('ConfigNetworkPage.effortAdjusted')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).not.toBeInTheDocument()
  })

  it('Probed=true 且支持列表为空时展示状态栏，不渲染假选项', () => {
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        probeResponse={{ Probed: true, SupportedEfforts: [] }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText('ConfigNetworkPage.effortUnsupportedAll')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'AIReasoningEffort.selectQuality' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ConfigNetworkPage\.effort(Off|Low|High)/ })).not.toBeInTheDocument()
  })

  it('新引擎响应 Probed=false 无历史结果时展示失败状态和当前档位，不生成基础假档位', () => {
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        probeResponse={{ Probed: false, SupportedEfforts: [], ErrorMessage: 'rate limited' }}
        onRefresh={vi.fn()}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText('ConfigNetworkPage.effortProbeFailed')).toBeInTheDocument()
    expect(screen.getByText('ConfigNetworkPage.effortCurrentValue')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortRetryProbe' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).not.toBeInTheDocument()
    expect(screen.getByText('Error')).toBeInTheDocument()
  })
})

describe('AIReasoningEffortSelect 探测生命周期与状态', () => {
  it('初始探测阶段展示 30px 骨架与文案，不渲染假按钮；命中缓存后仅展示受支持档位', async () => {
    let resolveProbe!: (value: object) => void
    vi.mocked(grpcProbeReasoningEffort).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveProbe = resolve
      }) as never,
    )
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    expect(screen.getByText('ConfigNetworkPage.reasoningEffortProbing')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'AIReasoningEffort.selectQuality' })).not.toBeInTheDocument()
    resolveProbe({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortLow' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('重新探测时保留旧分段但置灰禁用，完成后更新', async () => {
    vi.mocked(grpcProbeReasoningEffort).mockResolvedValueOnce({
      Probed: true,
      SupportedEfforts: ['low', 'medium', 'high'],
    } as never)
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeInTheDocument(),
    )
    let resolveRefresh!: (value: object) => void
    vi.mocked(grpcProbeReasoningEffort).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRefresh = resolve
      }) as never,
    )
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => {
      expect(refresh).toBeEnabled()
      expect(refresh).not.toHaveClass('ant-btn-loading')
    })
    fireEvent.click(refresh)
    const group = screen.getByRole('group', { name: 'AIReasoningEffort.selectQuality' })
    expect(group).toHaveAttribute('aria-disabled', 'true')
    expect(within(group).getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeDisabled()
    resolveRefresh({ Probed: true, SupportedEfforts: ['low', 'medium', 'high', 'xhigh'] })
    await waitFor(() => expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toBeEnabled())
  })

  it('全部不支持时保持刷新按钮可用并允许重探更新', async () => {
    vi.mocked(grpcProbeReasoningEffort).mockResolvedValueOnce({
      Probed: true,
      SupportedEfforts: [],
    } as never)
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    expect(await screen.findByText('ConfigNetworkPage.effortUnsupportedAll')).toBeInTheDocument()
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    await waitFor(() => {
      expect(refresh).toBeEnabled()
      expect(refresh).not.toHaveClass('ant-btn-loading')
    })
    vi.mocked(grpcProbeReasoningEffort).mockResolvedValueOnce({
      Probed: true,
      SupportedEfforts: ['low', 'medium'],
    } as never)
    fireEvent.click(refresh)
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortMedium' })).toBeInTheDocument()
  })

  it('初始探测失败后展示失败状态与重试按钮，点击重试可恢复', async () => {
    vi.mocked(grpcProbeReasoningEffort).mockResolvedValueOnce({
      Probed: false,
      SupportedEfforts: [],
      ErrorMessage: 'rate limited',
    } as never)
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    expect(await screen.findByText('ConfigNetworkPage.effortProbeFailed')).toBeInTheDocument()
    vi.mocked(grpcProbeReasoningEffort).mockResolvedValueOnce({
      Probed: true,
      SupportedEfforts: ['low', 'medium', 'high'],
    } as never)
    fireEvent.click(screen.getByRole('button', { name: 'ConfigNetworkPage.effortRetryProbe' }))
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeInTheDocument()
  })

  it('草稿模式选择只更新对应字段，保留当前模型和连接配置', async () => {
    const model = { ...baseModel, ProbedExtendedEfforts: ['xhigh', 'max'] }
    const onChange = vi.fn<(mutate: (model: AIModelConfig) => AIModelConfig) => void>()
    render(<AIReasoningEffortSelect model={model} onChange={onChange} />)
    const high = screen.getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })
    await waitFor(() => expect(high).toBeEnabled())
    fireEvent.click(high)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0](model)).toEqual({
      ...model,
      Provider: { ...model.Provider, ReasoningEffort: 'high' },
    })
    expect(model.Provider.ReasoningEffort).toBe('low')
  })

  it('禁用时仍显示档位，但不能更改选择', () => {
    const onChange = vi.fn()
    render(
      <AIReasoningEffortSelect
        model={{ ...baseModel, ProbedExtendedEfforts: ['xhigh', 'max'] }}
        capability={{ status: 'probed', supportedEfforts: ['low', 'medium', 'high'] }}
        disabled
        onChange={onChange}
      />,
    )
    const high = screen.getByRole('button', { name: 'ConfigNetworkPage.effortHigh' })
    expect(high).toBeDisabled()
    fireEvent.click(high)
    expect(high).toHaveAttribute('aria-pressed', 'false')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('未探测且非加载时展示等待探测状态，锁定态展示当前档位', () => {
    const { unmount } = render(
      <AIReasoningEffortSelect model={baseModel} capability={{ status: 'unknown' }} onChange={vi.fn()} />,
    )
    expect(screen.getByText('ConfigNetworkPage.effortPendingProbe')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortLow' })).not.toBeInTheDocument()
    unmount()

    render(<AIReasoningEffortSelect model={baseModel} capability={{ status: 'unknown' }} disabled onChange={vi.fn()} />)
    expect(screen.getByText('ConfigNetworkPage.effortCurrentValue')).toBeInTheDocument()
    expect(screen.queryByText('ConfigNetworkPage.effortPendingProbe')).not.toBeInTheDocument()
  })

  it('分段控件的每个档位都提供 Tooltip 描述', async () => {
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        capability={{ status: 'probed', supportedEfforts: ['low', 'medium'] }}
        onChange={vi.fn()}
      />,
    )
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'ConfigNetworkPage.effortMedium' }))
    expect(await screen.findByText('ConfigNetworkPage.effortDescMedium')).toBeInTheDocument()
  })

  it('标题栏右侧提供 Error 标签和刷新按钮', () => {
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        capability={{
          status: 'legacy',
          conclusive: false,
          extendedEfforts: ['xhigh'],
          errors: [{ value: 'max', message: 'max timeout' }],
        }}
        onRefresh={vi.fn()}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText('Error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })).toBeInTheDocument()
  })
})
