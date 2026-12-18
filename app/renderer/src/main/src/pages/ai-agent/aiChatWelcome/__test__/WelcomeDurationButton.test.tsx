import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AIExecutionStrategy } from '@/pages/ai-re-act/hooks/grpcApi'
import WelcomeDurationButton from '../WelcomeDurationButton/WelcomeDurationButton'

let savedStrategy: AIExecutionStrategy = {}
const onSetStrategy = vi.fn((patch: AIExecutionStrategy) => {
  savedStrategy = { ...savedStrategy, ...patch }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

vi.mock('../../aiRunModeSelect/useAIRunMode', () => ({
  useAIRunMode: () => ({
    strategy: savedStrategy,
    goalDurationSeconds: savedStrategy.GoalDurationSeconds ?? 0,
    onSetStrategy,
  }),
}))

const togglePanel = () => fireEvent.click(screen.getByRole('button', { name: '持续时间' }))

const openPanel = () => {
  togglePanel()
  return within(screen.getByRole('group', { name: '持续时间' }))
}

afterEach(() => {
  cleanup()
  savedStrategy = {}
  onSetStrategy.mockClear()
})

describe('WelcomeDurationButton', () => {
  it.each([
    ['30m', 1800],
    ['1h', 3600],
    ['3h', 10800],
    ['AIMilkdownModeSlash.durationNever', -1],
  ] as const)('选择 %s 后仅在点击图标关闭时同步一次', (name, seconds) => {
    render(<WelcomeDurationButton label="持续时间" />)
    expect(screen.queryByRole('group', { name: '持续时间' })).not.toBeInTheDocument()
    const options = openPanel()
    expect(options.getAllByRole('button', { pressed: false })).toHaveLength(5)
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(onSetStrategy).not.toHaveBeenCalled()

    fireEvent.click(options.getByRole('button', { name }))
    expect(options.getByRole('button', { pressed: true })).toHaveTextContent(name)
    expect(onSetStrategy).not.toHaveBeenCalled()
    togglePanel()
    expect(onSetStrategy).toHaveBeenCalledExactlyOnceWith(
      { EnableGoalMode: true, GoalMinIterations: 0, GoalAcceptanceCriteria: '', GoalDurationSeconds: seconds },
      true,
    )
  })

  it('选择预设后按 Enter 保持弹窗打开，不提交时长', () => {
    render(<WelcomeDurationButton label="持续时间" />)
    const options = openPanel()
    const preset = options.getByRole('button', { name: '3h' })
    fireEvent.click(preset)
    fireEvent.keyDown(preset, { key: 'Enter' })
    expect(screen.getByRole('button', { name: '持续时间' })).toHaveAttribute('aria-expanded', 'true')
    expect(preset).toHaveAttribute('aria-pressed', 'true')
    expect(onSetStrategy).not.toHaveBeenCalled()
  })

  it('自定义时分按 Enter 不触发外层输入框，点击外部关闭时才同步', () => {
    savedStrategy = { EnableGoalMode: true, GoalDurationSeconds: -1 }
    const onEditorEvent = vi.fn()
    render(
      <div onClick={onEditorEvent} onKeyDown={onEditorEvent}>
        <WelcomeDurationButton label="持续时间" />
      </div>,
    )
    const options = openPanel()
    const custom = options.getByRole('button', { name: 'AIRunModeSelect.customDuration' })
    fireEvent.click(custom)
    expect(custom).toHaveAttribute('aria-pressed', 'true')
    const hours = screen.getByRole('spinbutton', { name: 'AIRunModeSelect.durationHours' })
    const minutes = screen.getByRole('spinbutton', { name: 'AIRunModeSelect.durationMinutes' })
    expect(hours).toHaveDisplayValue('1')
    expect(minutes).toHaveDisplayValue('0')
    fireEvent.change(hours, { target: { value: '3' } })
    expect(custom).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(minutes, { target: { value: '15' } })
    fireEvent.keyDown(minutes, { key: 'Enter', code: 'Enter' })
    expect(onEditorEvent).not.toHaveBeenCalled()
    expect(onSetStrategy).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '持续时间' })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.mouseDown(document.body)
    expect(screen.getByRole('button', { name: '持续时间' })).toHaveAttribute('aria-expanded', 'false')
    expect(onSetStrategy).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ GoalDurationSeconds: 11700 }), true)
    openPanel()
    expect(screen.getByLabelText('AIRunModeSelect.durationHours')).toHaveDisplayValue('3')
    expect(screen.getByLabelText('AIRunModeSelect.durationMinutes')).toHaveDisplayValue('15')
    togglePanel()
    expect(onSetStrategy).toHaveBeenCalledOnce()
  })

  it('自定义分钟输入框按 Escape 关闭弹窗并同步一次，不触发外层键盘事件', () => {
    const onEditorKeyDown = vi.fn()
    render(
      <div onKeyDown={onEditorKeyDown}>
        <WelcomeDurationButton label="持续时间" />
      </div>,
    )
    const options = openPanel()
    fireEvent.click(options.getByRole('button', { name: 'AIRunModeSelect.customDuration' }))
    const minutes = screen.getByRole('spinbutton', { name: 'AIRunModeSelect.durationMinutes' })
    act(() => minutes.focus())
    fireEvent.change(minutes, { target: { value: '15' } })
    fireEvent.keyDown(minutes, { key: 'Escape', keyCode: 27 })
    expect(screen.getByRole('button', { name: '持续时间' })).toHaveAttribute('aria-expanded', 'false')
    expect(onEditorKeyDown).not.toHaveBeenCalled()
    expect(onSetStrategy).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ GoalDurationSeconds: 4500 }), true)
  })

  it('分钟超出上限时，按 Enter 仅校正数值，关闭后再提交', () => {
    render(<WelcomeDurationButton label="持续时间" />)
    const options = openPanel()
    fireEvent.click(options.getByRole('button', { name: 'AIRunModeSelect.customDuration' }))
    const minutes = screen.getByLabelText('AIRunModeSelect.durationMinutes')
    fireEvent.change(minutes, { target: { value: '80' } })
    fireEvent.keyDown(minutes, { key: 'Enter' })
    expect(minutes).toHaveDisplayValue('59')
    expect(onSetStrategy).not.toHaveBeenCalled()
    togglePanel()
    expect(onSetStrategy).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ GoalDurationSeconds: 7140 }), true)
  })

  it('未编辑或切换后改回原值时，关闭弹窗不更新配置', () => {
    savedStrategy = { EnableGoalMode: true, GoalDurationSeconds: 1800 }
    render(<WelcomeDurationButton label="持续时间" />)
    openPanel()
    togglePanel()
    const options = openPanel()
    fireEvent.click(options.getByRole('button', { name: '3h' }))
    fireEvent.click(options.getByRole('button', { name: 'AIRunModeSelect.customDuration' }))
    expect(screen.getByLabelText('AIRunModeSelect.durationHours')).toHaveDisplayValue('3')
    fireEvent.click(options.getByRole('button', { name: '30m' }))
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    togglePanel()
    expect(onSetStrategy).not.toHaveBeenCalled()
  })

  it('回显自定义时分，编辑到预设时长时仍可继续输入', () => {
    savedStrategy = { EnableGoalMode: true, GoalDurationSeconds: 5400 }
    render(<WelcomeDurationButton label="持续时间" />)
    const options = openPanel()
    expect(options.getByRole('button', { pressed: true })).toHaveTextContent('AIRunModeSelect.customDuration')
    expect(screen.getByLabelText('AIRunModeSelect.durationHours')).toHaveDisplayValue('1')
    const minutes = screen.getByLabelText('AIRunModeSelect.durationMinutes')
    expect(minutes).toHaveDisplayValue('30')
    expect(onSetStrategy).not.toHaveBeenCalled()
    fireEvent.change(minutes, { target: { value: '0' } })
    expect(minutes).toBeInTheDocument()
    expect(options.getByRole('button', { pressed: true })).toHaveTextContent('AIRunModeSelect.customDuration')
  })
})
