import { fireEvent, render, screen } from '@testing-library/react'
import { Form } from 'antd'
import { describe, expect, it, vi } from 'vitest'
import { YakitButton } from '../YakitButton'

describe('YakitButton', () => {
  it.each([
    ['small', 'small'],
    ['middle', 'medium'],
    ['large', 'large'],
    ['max', 'huge'],
  ] as const)('将旧尺寸 %s 映射到 %s', (size, expected) => {
    render(<YakitButton size={size}>保存</YakitButton>)
    expect(screen.getByRole('button')).toHaveClass('yakit', `yakit-btn-${expected}`)
  })

  it('继承 antd 表单禁用状态，并保留显式启用的操作', () => {
    const onClick = vi.fn()
    render(
      <Form disabled>
        <YakitButton onClick={onClick}>保存</YakitButton>
        <YakitButton disabled={false} onClick={onClick}>
          取消
        </YakitButton>
      </Form>,
    )
    const save = screen.getByRole('button', { name: '保存' })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(onClick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('保留提交行为，显式颜色优先于 danger', () => {
    const submit = vi.fn((event) => event.preventDefault())
    render(
      <form onSubmit={submit}>
        <YakitButton htmlType="submit" colors="success" danger>
          提交
        </YakitButton>
      </form>,
    )
    const button = screen.getByRole('button')
    expect(button).toHaveClass('yakit-btn-primary', 'yakit-btn-medium', 'yakit-btn-color-success')
    fireEvent.click(button)
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('复合内容只将 Fragment 组合成一个布局项，保留相邻元素和图标按钮', () => {
    const { rerender } = render(
      <YakitButton>
        <b>项目</b>
        <>
          <i>添加</i>
          <svg />
        </>
      </YakitButton>,
    )
    const button = screen.getByRole('button')
    const group = screen.getByText('添加').parentElement
    expect(group).toContainElement(button.querySelector('svg'))
    expect(group).not.toContainElement(screen.getByText('项目'))
    rerender(<YakitButton icon={<svg />}>{false}</YakitButton>)
    expect(button).toHaveClass('yakit-btn-icon-only')
  })

  it('空字符串不占用图标旁的空间，数字 0 仍然显示', () => {
    const { rerender } = render(<YakitButton icon={<svg />}>{''}</YakitButton>)
    const button = screen.getByRole('button')
    expect(button).toHaveClass('yakit-btn-icon-only')
    rerender(<YakitButton icon={<svg />}>{0}</YakitButton>)
    expect(button).not.toHaveClass('yakit-btn-icon-only')
    expect(button).toHaveTextContent('0')
  })

  it('禁用链接时阻止跳转，恢复后可以点击', () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <YakitButton href="#details" disabled onClick={onClick}>
        详情
      </YakitButton>,
    )
    const link = screen.getByText('详情').closest('a')
    expect(link).toHaveAttribute('aria-disabled', 'true')
    expect(link).not.toHaveAttribute('href')
    expect(link).toHaveAttribute('tabindex', '-1')
    fireEvent.click(screen.getByText('详情'))
    expect(onClick).not.toHaveBeenCalled()
    rerender(
      <YakitButton href="#details" onClick={onClick}>
        详情
      </YakitButton>,
    )
    expect(screen.getByRole('link')).toHaveAttribute('href', '#details')
    fireEvent.click(screen.getByRole('link'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('加载时阻止重复点击，结束后恢复交互', () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <YakitButton loading onClick={onClick}>
        保存
      </YakitButton>,
    )
    const save = screen.getByRole('button', { name: '保存' })
    expect(save).toHaveClass('yakit-btn-loading')
    expect(save).not.toHaveAttribute('data-disabled')
    fireEvent.click(save)
    expect(onClick).not.toHaveBeenCalled()
    rerender(<YakitButton onClick={onClick}>保存</YakitButton>)
    fireEvent.click(save)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
