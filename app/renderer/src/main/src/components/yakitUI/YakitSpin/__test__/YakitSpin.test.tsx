import { act, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { expect, it, vi } from 'vitest'
import { AutoSpin } from '../../../AutoSpin'
import { YakitSpin } from '../YakitSpin'

it('兼容旧尺寸、容器样式和只有提示的加载状态', () => {
  const ref = createRef<HTMLDivElement>()
  render(<YakitSpin ref={ref} size="default" tip="加载中" wrapperClassName="outer" className="inner" />)
  expect(ref.current).toHaveClass('yakit-spin-medium', 'outer', 'inner')
  expect(ref.current).toHaveAttribute('aria-busy', 'true')
  expect(screen.getByText('加载中')).toBeVisible()
})

it('延迟显示遮罩，停止后保留原内容和输入状态', () => {
  vi.useFakeTimers()
  try {
    const view = (spinning: boolean) => (
      <AutoSpin delay={120} spinning={spinning} tip="请稍候">
        <input defaultValue="草稿" />
      </AutoSpin>
    )
    const { rerender } = render(view(false))
    const input = screen.getByDisplayValue('草稿')
    rerender(view(true))
    expect(screen.queryByText('请稍候')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(120)
    })
    expect(screen.getByText('请稍候')).toBeVisible()
    rerender(view(false))
    expect(screen.queryByText('请稍候')).toBeNull()
    expect(screen.getByDisplayValue('草稿')).toBe(input)
  } finally {
    vi.useRealTimers()
  }
})
