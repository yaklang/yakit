import { fireEvent, render, screen } from '@testing-library/react'
import { Checkbox } from '@yakit-libs/yakit-ui'
import { Form } from 'antd'
import { expect, it, vi } from 'vitest'
import { YakitCheckbox } from '../YakitCheckbox'

it('继承表单禁用状态，允许显式启用并保留外层样式', () => {
  render(
    <Form disabled>
      <YakitCheckbox indeterminate>全部</YakitCheckbox>
      <YakitCheckbox wrapperClassName="option" disabled={false}>
        单项
      </YakitCheckbox>
    </Form>,
  )
  const all = screen.getByRole('checkbox', { name: '全部' })
  expect(all).toBeDisabled()
  expect(all).toBePartiallyChecked()
  const item = screen.getByRole('checkbox', { name: '单项' })
  expect(item.closest('[data-yakit-checkbox]')).toHaveClass('option')
  fireEvent.click(screen.getByText('单项'))
  expect(item).toBeChecked()
})

it('点击文字回写表单，受控状态可取消', () => {
  const onValuesChange = vi.fn()
  render(
    <Form onValuesChange={onValuesChange} initialValues={{ enabled: true }}>
      <Form.Item noStyle name="enabled" valuePropName="checked">
        <YakitCheckbox>启用</YakitCheckbox>
      </Form.Item>
    </Form>,
  )
  fireEvent.click(screen.getByText('启用'))
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  expect(onValuesChange).toHaveBeenCalledWith({ enabled: false }, { enabled: false })
})

it('预设组中带外层容器的选项也能与普通选项一起勾选和取消', () => {
  const onChange = vi.fn()
  const group = (value: string[]) => (
    <Checkbox.Group value={value} onChange={onChange}>
      <Checkbox value="default">默认</Checkbox>
      <div>
        <Checkbox value="custom" checked={value.includes('custom')}>
          自定义
        </Checkbox>
      </div>
    </Checkbox.Group>
  )
  const { rerender } = render(group(['default']))
  fireEvent.click(screen.getByText('自定义'))
  expect(onChange).toHaveBeenCalledWith(['default', 'custom'])
  rerender(group(['default', 'custom']))
  fireEvent.click(screen.getByText('默认'))
  expect(onChange).toHaveBeenLastCalledWith(['custom'])
})
