import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AIContextCollapse } from '../AIContextCollapse'

vi.mock('../AIContextCollapse.module.scss', () => ({
  default: {
    section: 'section',
    divider: 'divider',
    header: 'header',
    chevron: 'chevron',
    title: 'title',
    body: 'body',
    expanded: 'expanded',
    collapsed: 'collapsed',
    inner: 'inner',
  },
}))

describe('AIContextCollapse', () => {
  it('默认带分割线并展开内容', () => {
    render(
      <AIContextCollapse title="本次产出">
        <span>内容</span>
      </AIContextCollapse>,
    )
    expect(screen.getByRole('separator')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '本次产出' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('内容')).toBeInTheDocument()
    expect(screen.getByText('内容').closest('.body')).toHaveClass('expanded')
    expect(screen.getByRole('button', { name: '本次产出' }).parentElement).not.toHaveClass('collapsed')
  })

  it('divider 为 false 时不渲染分割线', () => {
    render(
      <AIContextCollapse title="运行数据" divider={false}>
        <span>卡片</span>
      </AIContextCollapse>,
    )
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    expect(screen.getByText('卡片')).toBeInTheDocument()
  })

  it('点击标题切换折叠，折叠后内容仍挂载', () => {
    render(
      <AIContextCollapse title="本次产出">
        <span>内容</span>
      </AIContextCollapse>,
    )
    fireEvent.click(screen.getByRole('button', { name: '本次产出' }))
    expect(screen.getByRole('button', { name: '本次产出' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: '本次产出' }).parentElement).toHaveClass('collapsed')
    expect(screen.getByText('内容')).toBeInTheDocument()
    const collapsed = screen.getByText('内容').closest('.body')
    expect(collapsed).not.toHaveClass('expanded')
    expect(collapsed).toHaveAttribute('aria-hidden', 'true')
    expect(collapsed).toHaveAttribute('inert')

    fireEvent.click(screen.getByRole('button', { name: '本次产出' }))
    expect(screen.getByRole('button', { name: '本次产出' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: '本次产出' }).parentElement).not.toHaveClass('collapsed')
    const expanded = screen.getByText('内容').closest('.body')
    expect(expanded).toHaveClass('expanded')
    expect(expanded).toHaveAttribute('aria-hidden', 'false')
    expect(expanded).not.toHaveAttribute('inert')
  })

  it('受控 open 时点击走 onOpenChange', () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <AIContextCollapse title="本次产出" open onOpenChange={onOpenChange}>
        <span>内容</span>
      </AIContextCollapse>,
    )
    fireEvent.click(screen.getByRole('button', { name: '本次产出' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.getByRole('button', { name: '本次产出' })).toHaveAttribute('aria-expanded', 'true')

    rerender(
      <AIContextCollapse title="本次产出" open={false} onOpenChange={onOpenChange}>
        <span>内容</span>
      </AIContextCollapse>,
    )
    expect(screen.getByRole('button', { name: '本次产出' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('渲染 extra', () => {
    render(
      <AIContextCollapse title="本次产出" extra={<span>角标</span>}>
        <span>内容</span>
      </AIContextCollapse>,
    )
    expect(screen.getByText('角标')).toBeInTheDocument()
  })
})
