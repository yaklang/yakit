import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import AIRunModeSelect from '../aiRunModeSelect/AIRunModeSelect'
import WelcomeDurationButton from '../aiChatWelcome/WelcomeDurationButton/WelcomeDurationButton'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/kv', () => ({ getLocalValue: vi.fn(), setLocalValue: vi.fn() }))
vi.mock('../aiRunModeSelect/useAIRunMode', () => ({ useAIRunMode: () => ({ selectedModes: [] }) }))
vi.mock('../aiRunModeSelect/AIRunModeMenu', () => ({ AIRunModeMenu: () => null }))

const cache = new Map<string, boolean>()
const observed = new Map<Element, (visible: boolean) => void>()

beforeEach(() => {
  vi.clearAllMocks()
  cache.clear()
  vi.mocked(getLocalValue).mockImplementation(async (key) => cache.get(key))
  vi.mocked(setLocalValue).mockImplementation((key, value) => {
    cache.set(key, value)
  })
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private notify: (entries: Partial<IntersectionObserverEntry>[]) => void) {}
      observe = (target: Element) => {
        observed.set(target, (isIntersecting) => this.notify([{ target, isIntersecting }]))
      }
      disconnect = () => {}
    },
  )
})

afterEach(() => {
  observed.clear()
  vi.unstubAllGlobals()
})

describe('AI 输入框首次引导', () => {
  it('仅跟随可见按钮，执行模式和持续时间分别记录，重新进入不再弹出', async () => {
    const onSubmit = vi.fn()
    const input = (
      <div onClick={onSubmit} onKeyDown={onSubmit}>
        <AIRunModeSelect />
        <WelcomeDurationButton label="持续时间" showGuide />
      </div>
    )
    const showButtons = () =>
      act(async () => {
        observed.get(screen.getByRole('button', { name: 'AIRunModeSelect.executionMode' }))?.(true)
        observed.get(screen.getByRole('button', { name: '持续时间' }))?.(true)
      })
    const view = render(input)
    expect(getLocalValue).not.toHaveBeenCalled()
    await showButtons()
    const mode = within(await screen.findByRole('alertdialog'))
    expect(mode.getByText('AIRunModeSelect.guideContent')).toBeInTheDocument()
    const done = mode.getByRole('button', { name: 'YakitButton.iKnow' })
    fireEvent.keyDown(done, { key: 'Enter' })
    fireEvent.click(done)
    expect(setLocalValue).toHaveBeenCalledExactlyOnceWith('ai-run-mode-guide-seen', true)

    expect(await screen.findByText('AIChatWelcome.durationGuideContent')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.close' }))
    expect(setLocalValue).toHaveBeenLastCalledWith('ai-welcome-duration-guide-seen', true)
    expect(onSubmit).not.toHaveBeenCalled()
    view.unmount()
    render(input)
    await showButtons()
    expect(getLocalValue).toHaveBeenCalledTimes(4)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('隐藏输入框让出引导，另一标签页完成后返回不会重复弹出', async () => {
    render(
      <>
        <AIRunModeSelect />
        <AIRunModeSelect />
        <WelcomeDurationButton label="持续时间" />
      </>,
    )
    const [first, second] = screen.getAllByRole('button', { name: 'AIRunModeSelect.executionMode' })
    expect(observed.has(screen.getByRole('button', { name: '持续时间' }))).toBe(false)
    act(() => observed.get(first)?.(true))
    expect(await screen.findByText('AIRunModeSelect.guideContent')).toBeInTheDocument()
    act(() => {
      observed.get(first)?.(false)
      observed.get(second)?.(true)
    })
    expect(setLocalValue).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.iKnow' }))
    await act(async () => observed.get(first)?.(true))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(setLocalValue).toHaveBeenCalledExactlyOnceWith('ai-run-mode-guide-seen', true)
  })
})
