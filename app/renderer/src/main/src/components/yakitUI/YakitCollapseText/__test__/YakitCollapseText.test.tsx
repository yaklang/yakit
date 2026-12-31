import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { YakitCollapseText } from '../YakitCollapseText'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ i18n: { language: 'en' }, t: (key: string) => key.split('.').pop() }),
}))

it('长文本按指定行高折叠，切换后可收起，短文本不显示按钮', () => {
  const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(72)
  try {
    const { rerender } = render(<YakitCollapseText rows={2} lineHeight={18} content="long" wrapperClassName="demo" />)
    const content = screen.getByText('long')
    expect(content.parentElement).toHaveClass('demo')
    expect(content).toHaveStyle({ maxHeight: '36px' })
    fireEvent.click(screen.getByRole('button', { name: 'expand' }))
    expect(content.style.maxHeight).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'collapse' }))
    expect(content).toHaveStyle({ maxHeight: '36px' })
    height.mockReturnValue(16)
    rerender(<YakitCollapseText content="short" />)
    expect(screen.queryByRole('button')).toBeNull()
  } finally {
    height.mockRestore()
  }
})
