import type React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIReasoningEffortSelect } from '../AIReasoningEffortSelect'
import type { AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'

const mocks = vi.hoisted(() => ({ probe: vi.fn() }))

const baseModel: AIModelConfig = {
  ProviderId: 'provider-1',
  ModelName: 'model-1',
  Provider: { Type: 'openai', ReasoningEffort: 'low' },
  ExtraParams: [],
}

vi.mock('@/pages/ai-agent/aiModelList/utils', () => ({
  grpcProbeReasoningEffort: mocks.probe,
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@yakit-libs/yakit-ui-icons/outline', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@yakit-libs/yakit-ui-icons/outline')>()),
  InformationCircleOutlined: () => null,
  ExclamationOutlined: () => null,
  RefreshOutlined: () => null,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  YakitTag: ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) => (
    <span {...props}>{children}</span>
  ),
}))
vi.mock('@/components/yakitUI/YakitSolidLoading/YakitSolidLoading', () => ({ default: () => null }))

beforeEach(() => {
  mocks.probe.mockReset()
})

afterEach(cleanup)

describe('AIReasoningEffortSelect 刷新探测', () => {
  it('挂载用 CacheOnly 读取缓存，命中后仅展示受支持档位', async () => {
    mocks.probe.mockResolvedValue({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    await waitFor(() =>
      expect(mocks.probe).toHaveBeenCalledWith(
        { Config: baseModel.Provider, Model: baseModel.ModelName, CacheOnly: true },
        true,
      ),
    )
    const group = screen.getByRole('group', { name: 'AIReasoningEffort.selectQuality' })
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
  })

  it('CacheOnly 未命中时回退到默认探测，命中后更新档位', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.CacheOnly) return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: '' })
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
    })
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    await waitFor(() => expect(mocks.probe).toHaveBeenCalledTimes(2))
    expect(mocks.probe.mock.calls[0][0]).toEqual({
      Config: baseModel.Provider,
      Model: baseModel.ModelName,
      CacheOnly: true,
    })
    expect(mocks.probe.mock.calls[1][0]).toEqual({ Config: baseModel.Provider, Model: baseModel.ModelName })
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
  })

  it('ForceRefresh 成功后用新能力覆盖旧缓存', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.ForceRefresh)
        return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high', 'xhigh'] })
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium'] })
    })
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortMedium' })).toBeInTheDocument(),
    )
    const refresh = screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' })
    fireEvent.click(refresh)
    await waitFor(() => expect(mocks.probe.mock.calls.some(([p]) => p.ForceRefresh)).toBe(true))
    expect(mocks.probe.mock.calls.find(([p]) => p.ForceRefresh)?.[0]).toEqual({
      Config: baseModel.Provider,
      Model: baseModel.ModelName,
      ForceRefresh: true,
    })
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ConfigNetworkPage.effortOff' })).not.toBeInTheDocument()
  })

  it('ForceRefresh 瞬时失败时保留已有能力并展示错误信息', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.ForceRefresh) {
        return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: 'upstream 429' })
      }
      return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'xhigh'] })
    })
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ConfigNetworkPage.effortReprobe' }))
    expect(await screen.findByText('Error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ConfigNetworkPage.effortXhigh' })).toBeEnabled()
    fireEvent.mouseEnter(screen.getByText('Error'))
    expect(await screen.findByText('upstream 429')).toBeInTheDocument()
  })

  it('探测失败后透传 ForceRefresh 重试恢复', async () => {
    mocks.probe.mockImplementation((params: any) => {
      if (params.ForceRefresh) {
        return Promise.resolve({ Probed: true, SupportedEfforts: ['low', 'medium', 'high'] })
      }
      return Promise.resolve({ Probed: false, SupportedEfforts: [], ErrorMessage: 'upstream 502' })
    })
    render(<AIReasoningEffortSelect model={baseModel} onChange={vi.fn()} />)
    expect(await screen.findByText('ConfigNetworkPage.effortProbeFailed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ConfigNetworkPage.effortRetryProbe' }))
    await waitFor(() => expect(mocks.probe.mock.calls.some(([p]) => p.ForceRefresh)).toBe(true))
    expect(await screen.findByRole('button', { name: 'ConfigNetworkPage.effortHigh' })).toBeInTheDocument()
  })
})
