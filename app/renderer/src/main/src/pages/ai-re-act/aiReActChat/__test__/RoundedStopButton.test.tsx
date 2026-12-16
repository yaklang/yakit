import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RoundedStopButton } from '../AIReActComponent'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

describe('RoundedStopButton', () => {
  it('使用 div 渲染，点击时触发停止', () => {
    const onStop = vi.fn()
    render(<RoundedStopButton aria-label="停止" onClick={onStop} />)

    const button = screen.getByRole('button', { name: '停止' })
    expect(button.tagName).toBe('DIV')
    fireEvent.click(button)
    expect(onStop).toHaveBeenCalledOnce()
  })

  it.each([{ loading: true }, { disabled: true }])('在 %o 时阻止重复停止', (props) => {
    const onStop = vi.fn()
    render(<RoundedStopButton {...props} onClick={onStop} />)

    const button = screen.getByRole('button', { name: 'YakitButton.stop' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(button)
    expect(onStop).not.toHaveBeenCalled()
  })
})
