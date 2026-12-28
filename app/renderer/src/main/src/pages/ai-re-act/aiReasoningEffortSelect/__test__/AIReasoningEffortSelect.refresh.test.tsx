import type React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AIReasoningEffortSelect } from '../AIReasoningEffortSelect'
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
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  YakitTag: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
}))
vi.mock('@/components/yakitUI/YakitSolidLoading/YakitSolidLoading', () => ({ default: () => null }))

afterEach(cleanup)

describe('AIReasoningEffortSelect', () => {
  it.each(['high', 'xhigh', 'max'])('最高可选档位为 %s 时仅极限启用彩色渐变', (effort) => {
    render(
      <AIReasoningEffortSelect
        model={{ ...baseModel, Provider: { ...baseModel.Provider, ReasoningEffort: effort } }}
        probeResponse={{ Probed: true, SupportedEfforts: ['low', effort] }}
        onChange={vi.fn()}
      />,
    )
    const slider = screen.getByRole('slider')
    expect(slider).toHaveValue('2')
    expect(!!slider.closest('[data-max]')).toBe(effort === 'max')
  })

  it('支持的档位按强度排序，默认是第一档，none 映射为关闭', () => {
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
    ['0', undefined],
    ['1', 'off'],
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
