import { createRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import type { InputRef, TextAreaRef } from '@yakit-libs/yakit-ui'
import { expect, it, vi } from 'vitest'
import { YakitInput } from '../YakitInput'

it('保留前后附加内容、聚焦、清空和表单校验状态', () => {
  const ref = createRef<InputRef>()
  const change = vi.fn()
  render(
    <YakitInput
      ref={ref}
      aria-invalid="true"
      allowClear
      addonBefore="地址"
      addonAfter="单位"
      defaultValue="abc"
      onChange={(e) => change(e.target.value)}
    />,
  )
  const input = screen.getByRole('textbox')
  expect(ref.current?.input).toBe(input)
  expect(screen.getByText('地址')).toBeInTheDocument()
  expect(screen.getByText('单位')).toBeInTheDocument()
  expect(input.closest('.yakit-input')).toHaveClass('yakit-input-error')
  fireEvent.click(screen.getByRole('button'))
  expect(change).toHaveBeenCalledWith('')
  expect(input).toHaveFocus()
})

it('搜索按钮、回车与清空都传递正确的查询值，输入法合成时不搜索', () => {
  const search = vi.fn()
  render(<YakitInput.Search defaultValue="hello" size="maxLarge" onSearch={search} enterButton="查询" />)
  const input = screen.getByRole('textbox')
  expect(input.closest('.yakit-search-input')).toHaveClass('yakit-search-input-huge')
  fireEvent.compositionStart(input)
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.compositionEnd(input)
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.click(screen.getByText('查询'))
  fireEvent.click(screen.getAllByRole('button')[0])
  expect(search.mock.calls.map(([value, , info]) => [value, info.source])).toEqual([
    ['hello', 'input'],
    ['hello', 'input'],
    ['', 'clear'],
  ])
  expect(input).toHaveValue('')
})

it('多行文本保留计数、拖拽开关、原生 ref 和回车事件', () => {
  const ref = createRef<TextAreaRef>()
  const enter = vi.fn()
  const { container } = render(
    <YakitInput.TextArea
      ref={ref}
      rows={3}
      showCount
      maxLength={8}
      defaultValue="文本"
      isShowResize={false}
      onPressEnter={enter}
    />,
  )
  const input = screen.getByRole('textbox')
  expect(ref.current?.resizableTextArea.textArea).toBe(input)
  expect(container.querySelector('.textArea-resizer-icon')).toBeNull()
  expect(screen.getByText('2 / 8')).toBeInTheDocument()
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(enter).toHaveBeenCalledOnce()
})

it('自动增高时空白文本框从一行开始，保留手动指定的行数', () => {
  const { rerender } = render(<YakitInput.TextArea autoSize />)
  expect(screen.getByRole('textbox')).toHaveAttribute('rows', '1')
  rerender(<YakitInput.TextArea rows={4} />)
  expect(screen.getByRole('textbox')).toHaveAttribute('rows', '4')
})

it('密码显隐不会丢失内容，表单禁用可被显式覆盖', () => {
  render(
    <ConfigProvider componentDisabled>
      <YakitInput />
      <YakitInput.Password disabled={false} defaultValue="sample" />
    </ConfigProvider>,
  )
  expect(screen.getByRole('textbox')).toBeDisabled()
  const input = screen.getByDisplayValue('sample')
  expect(input).toHaveAttribute('type', 'password')
  fireEvent.click(screen.getByRole('button'))
  expect(input).toHaveAttribute('type', 'text')
  expect(input).toHaveValue('sample')
})
