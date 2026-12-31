import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { YakitInputNumber } from '../YakitInputNumber'

it('输入即时更新，回车和失焦不重复提交，清空保留 null', () => {
  const change = vi.fn()
  render(<YakitInputNumber onChange={change} min={0} max={10} />)
  const input = screen.getByRole('spinbutton')
  fireEvent.change(input, { target: { value: '7' } })
  expect(change).toHaveBeenCalledWith(7)
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.blur(input)
  fireEvent.change(input, { target: { value: '' } })
  fireEvent.blur(input)
  expect(change.mock.calls).toEqual([[7], [null]])
})

it('解析不出数字时保留原值，手动清空才提交 null', () => {
  const change = vi.fn()
  render(<YakitInputNumber defaultValue={3} parser={(text) => text?.replace(/\D/g, '') ?? ''} onChange={change} />)
  const input = screen.getByRole('spinbutton')
  fireEvent.change(input, { target: { value: 'abc' } })
  fireEvent.blur(input)
  expect(change).not.toHaveBeenCalled()
  expect(input).toHaveValue('3')
  fireEvent.change(input, { target: { value: '' } })
  fireEvent.blur(input)
  expect(change.mock.calls).toEqual([[null]])
})

it('水平步进按小数精度计算并遵守零上限，禁用后不能修改', () => {
  const change = vi.fn()
  const { rerender } = render(
    <YakitInputNumber type="horizontal" step={0.1} max={0} defaultValue={-0.2} onChange={change} />,
  )
  const [down, up] = screen.getAllByRole('button')
  fireEvent.click(up)
  fireEvent.click(up)
  expect(up).toBeDisabled()
  fireEvent.click(down)
  rerender(<YakitInputNumber type="horizontal" disabled onChange={change} />)
  fireEvent.click(down)
  expect(change.mock.calls).toEqual([[-0.1], [0], [-0.1]])
})

it('失焦时校正越界和精度，支持单位格式化与解析', () => {
  const change = vi.fn()
  render(
    <YakitInputNumber
      min={1}
      max={100}
      precision={1}
      formatter={(value) => value + '%'}
      parser={(value) => value?.replace('%', '') ?? ''}
      onChange={change}
    />,
  )
  const input = screen.getByRole('spinbutton')
  fireEvent.change(input, { target: { value: '105%' } })
  expect(change).not.toHaveBeenCalled()
  fireEvent.blur(input)
  expect(change).toHaveBeenLastCalledWith(100)
  fireEvent.change(input, { target: { value: '3.16%' } })
  fireEvent.blur(input)
  expect(change).toHaveBeenLastCalledWith(3.2)
  expect(input).toHaveValue('3.2%')
})

it('输入中间态不会误报数值，回车先校正边界再通知表单', () => {
  const events: (number | string | null)[] = []
  render(
    <YakitInputNumber
      min={0}
      max={10}
      onChange={(value) => events.push(value)}
      onPressEnter={() => events.push('enter')}
    />,
  )
  const input = screen.getByRole('spinbutton')
  fireEvent.change(input, { target: { value: '-' } })
  fireEvent.change(input, { target: { value: '0xA' } })
  fireEvent.change(input, { target: { value: '22' } })
  expect(events).toEqual([])
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(events).toEqual([10, 'enter'])
})

it('关闭失焦校正时保留原值，字符串模式不会损失精度', () => {
  const change = vi.fn()
  render(
    <YakitInputNumber stringMode min={0} changeOnBlur={false} controls={false} defaultValue="2" onChange={change} />,
  )
  const input = screen.getByRole('spinbutton')
  fireEvent.change(input, { target: { value: '-2' } })
  fireEvent.blur(input)
  expect(input).toHaveValue('2')
  expect(change).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: '9007199254740993' } })
  fireEvent.blur(input)
  expect(change.mock.calls).toEqual([['9007199254740993']])
})
