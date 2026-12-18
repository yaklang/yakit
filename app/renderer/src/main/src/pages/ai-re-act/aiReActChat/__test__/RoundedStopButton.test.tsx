import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RoundedStopButton } from '../AIReActComponent'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

describe('RoundedStopButton', () => {
  it('点击时触发停止，且不会提交表单', () => {
    const onStop = vi.fn()
    render(<RoundedStopButton aria-label="停止" onClick={onStop} />)

    const button = screen.getByRole('button', { name: '停止' })
    expect(button).toHaveAttribute('type', 'button')
    fireEvent.click(button)
    expect(onStop).toHaveBeenCalledOnce()
  })

  it.each(['Enter', 'Space'])('Tab 聚焦后按 %s 只触发一次停止', async (key) => {
    const user = userEvent.setup()
    const onStop = vi.fn()
    render(<RoundedStopButton onClick={onStop} />)

    await user.tab()
    expect(screen.getByRole('button', { name: 'YakitButton.stop' })).toHaveFocus()
    await user.keyboard(`[${key}]`)
    expect(onStop).toHaveBeenCalledOnce()
  })

  it.each([{ loading: true }, { disabled: true }])('在 %o 时跳过 Tab 聚焦并阻止重复停止', async (props) => {
    const user = userEvent.setup()
    const onStop = vi.fn()
    render(<RoundedStopButton {...props} onClick={onStop} />)

    const button = screen.getByRole('button', { name: 'YakitButton.stop' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await user.tab()
    expect(button).not.toHaveFocus()
    fireEvent.click(button)
    expect(onStop).not.toHaveBeenCalled()
  })
})
