import { fireEvent, render, screen } from '@testing-library/react'
import { Form } from 'antd'
import { expect, it, vi } from 'vitest'
import { YakitRadioButtons } from '../YakitRadioButtons'

it('单选按钮回写表单时保留数字类型，禁用项不可选择', () => {
  const onValuesChange = vi.fn()
  render(
    <Form initialValues={{ level: 1 }} onValuesChange={onValuesChange}>
      <Form.Item name="level" noStyle>
        <YakitRadioButtons
          buttonStyle="solid"
          options={[
            { label: '基础', value: 1 },
            { label: '详细', value: 2 },
            { label: '全部', value: 3, disabled: true },
          ]}
        />
      </Form.Item>
    </Form>,
  )
  expect(screen.getByRole('radio', { name: '基础' })).toBeChecked()
  expect(screen.getByRole('radio', { name: '全部' })).toBeDisabled()
  fireEvent.click(screen.getByText('详细'))
  expect(screen.getByRole('radio', { name: '详细' })).toBeChecked()
  expect(onValuesChange).toHaveBeenCalledWith({ level: 2 }, { level: 2 })
})
