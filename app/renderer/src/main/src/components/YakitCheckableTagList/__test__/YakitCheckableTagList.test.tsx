import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { YakitCheckableTagList } from '../YakitCheckableTagList'

it('使用组件库多选标签组，保留选中顺序、取消选择和禁用状态', () => {
  const setValue = vi.fn()
  const data = [
    { label: '网络', value: 'network' },
    { label: '本地', value: 'local' },
    { label: '禁用', value: 'disabled', disable: true },
  ]
  const { rerender } = render(<YakitCheckableTagList data={data} value={['local']} setValue={setValue} />)
  expect(screen.getByRole('group')).toHaveClass('yakit-tag-checkable-group')
  expect(screen.getByRole('checkbox', { name: '本地' })).toBeChecked()
  fireEvent.click(screen.getByRole('checkbox', { name: '网络' }))
  expect(setValue).toHaveBeenCalledWith(['local', 'network'])
  rerender(<YakitCheckableTagList data={data} value={['local', 'network']} setValue={setValue} />)
  fireEvent.click(screen.getByRole('checkbox', { name: '本地' }))
  expect(setValue).toHaveBeenLastCalledWith(['network'])
  fireEvent.click(screen.getByRole('checkbox', { name: '禁用' }))
  expect(setValue).toHaveBeenCalledTimes(2)
})
