import type React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AIReasoningEffortSelect, ReasoningEffortSlider } from '../AIReasoningEffortSelect'
import type { AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'

const baseModel: AIModelConfig = {
  ProviderId: 'provider-1',
  ModelName: 'model-1',
  Provider: { Type: 'openai', ReasoningEffort: 'low' },
  ExtraParams: [],
}

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@yakit-libs/yakit-ui-icons/outline', () => ({
  RefreshOutlined: () => null,
  ExclamationOutlined: () => null,
  QuestionMarkCircleOutlined: () => null,
  XOutlined: () => null,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  YakitTag: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
}))
vi.mock('@/components/yakitUI/YakitSolidLoading/YakitSolidLoading', () => ({ default: () => null }))

afterEach(cleanup)

describe('AIReasoningEffortSelect', () => {
  it('表单探测失败时使用警告展示详情并可刷新', async () => {
    const onRefresh = vi.fn()
    render(
      <ReasoningEffortSlider
        inline
        probeResponse={{ ErrorMessage: '{"error":{"message":"probe failed"}}' }}
        onRefresh={onRefresh}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('AIReasoningEffort.failed')
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'AIReasoningEffort.error' }))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('probe failed')
    fireEvent.click(screen.getByRole('button', { name: 'AIReasoningEffort.refresh' }))
    expect(onRefresh).toHaveBeenCalledOnce()
  })

  it('悬浮标题不显示提示，悬浮问号图标显示思考强度说明', async () => {
    vi.useFakeTimers()
    try {
      render(<AIReasoningEffortSelect model={{ ...baseModel, EffortProbed: true }} onChange={vi.fn()} />)
      fireEvent.mouseEnter(screen.getByText('AIReasoningEffort.selectQuality'))
      await act(() => vi.advanceTimersByTimeAsync(300))
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
      fireEvent.mouseEnter(screen.getByRole('img', { name: 'AIReasoningEffort.selectQuality' }))
      await act(() => vi.advanceTimersByTimeAsync(300))
      expect(screen.getByRole('tooltip')).toHaveTextContent('AIReasoningEffort.tooltip')
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    { effort: 'high', extended: ['xhigh', 'max'], speed: 0 },
    { effort: 'medium', extended: [], speed: 0.5 },
    { effort: 'xhigh', extended: ['xhigh', 'max'], speed: 2 / 3 },
    { effort: 'high', extended: [], speed: 1 },
    { effort: 'max', extended: ['xhigh', 'max'], speed: 1 },
  ])('选中 $effort 且扩展档为 $extended 时，按刻度进度显示渐变并控制白点速度', ({ effort, extended, speed }) => {
    render(
      <AIReasoningEffortSelect
        model={{ ...baseModel, Provider: { ...baseModel.Provider, ReasoningEffort: effort } }}
        probeResponse={{ Probed: true, SupportedEfforts: ['off', 'low', 'medium', 'high', ...extended] }}
        onChange={vi.fn()}
      />,
    )
    const slider = screen.getByRole('slider')
    expect(!!slider.closest('[data-colorful]')).toBe(speed > 0)
    expect(Number(slider.parentElement!.style.getPropertyValue('--pb-dot-speed'))).toBeCloseTo(speed)
  })

  it('支持的档位按强度排序，none 映射为关闭并排在默认之前', () => {
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        probeResponse={{
          Probed: true,
          SupportedEfforts: ['high', 'none', 'low', 'low', 'unknown'],
        }}
        onChange={vi.fn()}
      />,
    )
    const slider = screen.getByRole('slider')
    expect(slider).toHaveAttribute('max', '3')
    expect(slider).toHaveValue('2')
    expect(slider).toHaveAttribute('aria-valuetext', 'ConfigNetworkPage.effortLow')
  })

  it.each([
    ['xhigh', 'ConfigNetworkPage.effortXhigh'],
    ['max', 'ConfigNetworkPage.effortMax'],
  ])('旧协议未确认扩展档时仍显示已保存的 %s，切换后不再提供该档', (effort, label) => {
    const response = { XhighSupported: false, MaxSupported: false }
    const { rerender } = render(<ReasoningEffortSlider value={effort} probeResponse={response} />)
    const slider = screen.getByRole('slider')
    expect(slider).toHaveAttribute('aria-valuetext', label)
    expect(slider).toHaveAttribute('max', '5')
    rerender(<ReasoningEffortSlider value="high" probeResponse={response} />)
    expect(slider).toHaveAttribute('max', '4')
  })

  it('当前档位不可用时回退到默认', () => {
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        probeResponse={{ Probed: true, SupportedEfforts: ['off', 'high'] }}
        onChange={vi.fn()}
      />,
    )
    const slider = screen.getByRole('slider')
    expect(slider).toHaveValue('1')
    expect(slider).toHaveAttribute('aria-valuetext', 'ConfigNetworkPage.effortDefault')
  })

  it.each([
    ['0', 'off'],
    ['1', undefined],
    ['4', 'high'],
    ['5', 'max'],
  ])('选择第 %s 档时保留连接配置', (index, expected) => {
    const model = { ...baseModel, ProbedExtendedEfforts: ['max'] }
    const onChange = vi.fn<(mutate: (model: AIModelConfig) => AIModelConfig) => void>()
    render(<AIReasoningEffortSelect model={model} onChange={onChange} />)
    fireEvent.change(screen.getByRole('slider'), { target: { value: index } })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0](model)).toEqual({
      ...model,
      Provider: { ...model.Provider, ReasoningEffort: expected },
    })
    expect(model.Provider.ReasoningEffort).toBe('low')
  })

  it('尚未探测时不根据已选值推测支持档位', () => {
    const model = { ...baseModel, Provider: { ...baseModel.Provider, ReasoningEffort: 'xhigh' } }
    render(<AIReasoningEffortSelect model={model} onChange={vi.fn()} />)
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('AIReasoningEffort.unknown')
  })

  it('禁用时不能更改选择', () => {
    const onChange = vi.fn()
    render(<AIReasoningEffortSelect model={{ ...baseModel, EffortProbed: true }} disabled onChange={onChange} />)
    const slider = screen.getByRole('slider')
    expect(slider).toBeDisabled()
    fireEvent.change(slider, { target: { value: '4' } })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('不支持任何档位时隐藏滑杆并保留刷新入口', () => {
    const onRefresh = vi.fn()
    render(
      <AIReasoningEffortSelect
        model={baseModel}
        probeResponse={{ Probed: true, SupportedEfforts: [] }}
        onChange={vi.fn()}
        onRefresh={onRefresh}
      />,
    )
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('AIReasoningEffort.unsupported')
    fireEvent.click(screen.getByRole('button', { name: 'AIReasoningEffort.refresh' }))
    expect(onRefresh).toHaveBeenCalledOnce()
  })
})
