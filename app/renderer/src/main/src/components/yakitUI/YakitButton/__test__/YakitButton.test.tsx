import { fireEvent, render, screen } from '@testing-library/react'
import { ConfigProvider, Form } from 'antd'
import { describe, expect, it, vi } from 'vitest'
import { YakitButton } from '../YakitButton'
import { LegacyButton } from '../LegacyButton'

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
})

describe('LegacyButton', () => {
  it('继承表单尺寸和禁用状态，保持虚线按钮样式', () => {
    render(
      <ConfigProvider componentSize="small" componentDisabled>
        <LegacyButton type="dashed">添加</LegacyButton>
        <LegacyButton size="middle" type="link" disabled={false}>
          详情
        </LegacyButton>
      </ConfigProvider>,
    )
    const add = screen.getByRole('button', { name: '添加' })
    expect(add).toHaveClass('yakit-btn-medium', 'yakit-btn-outline2')
    expect(add).toHaveAttribute('data-dashed', 'true')
    expect(add).toBeDisabled()
    const link = screen.getByRole('button', { name: '详情' })
    expect(link).toHaveClass('yakit-btn-huge', 'yakit-btn-link1')
    expect(link).toBeEnabled()
  })

  it.each([LegacyButton, YakitButton])('加载时阻止重复点击，结束后恢复交互', (Button) => {
    const onClick = vi.fn()
    const { rerender } = render(
      <Button loading onClick={onClick}>
        保存
      </Button>,
    )
    const save = screen.getByRole('button', { name: '保存' })
    expect(save).toHaveClass('yakit-btn-loading')
    expect(save).not.toHaveAttribute('data-disabled')
    fireEvent.click(save)
    expect(onClick).not.toHaveBeenCalled()
    rerender(<Button onClick={onClick}>保存</Button>)
    fireEvent.click(save)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
