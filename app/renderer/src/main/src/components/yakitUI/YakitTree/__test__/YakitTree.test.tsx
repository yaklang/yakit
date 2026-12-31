import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DirectoryTree } from '../Tree'
import YakitTree from '../YakitTree'

vi.mock('../../YakitEmpty/YakitEmpty', () => ({ YakitEmpty: () => <span>暂无数据</span> }))

it('从空状态切换到有数据，展开后勾选子节点并保留半选状态', () => {
  const onCheck = vi.fn()
  const { container, rerender } = render(<YakitTree treeData={[]} />)
  expect(screen.getByText('暂无数据')).toBeVisible()
  const children = [
    { key: 'a', title: '文件 A' },
    { key: 'b', title: '文件 B' },
  ]
  rerender(<YakitTree treeData={[{ key: 'dir', title: '目录', children }]} checkable onCheck={onCheck} />)
  expect(screen.queryByText('文件 A')).toBeNull()
  fireEvent.click(container.querySelector('.ant-tree-switcher')!)
  fireEvent.click(container.querySelectorAll('.ant-tree-checkbox')[1])
  expect(onCheck).toHaveBeenCalledWith(['a'], expect.objectContaining({ halfCheckedKeys: ['dir'] }))
  expect(container.querySelector('.ant-tree-checkbox-indeterminate')).toBeInTheDocument()
})

it('文件树按 path 选中节点并返回原始业务字段', () => {
  const onSelect = vi.fn()
  render(
    <DirectoryTree
      fieldNames={{ key: 'path', title: 'name' }}
      treeData={[{ path: '/demo', name: '示例文件', isLeaf: true }]}
      onSelect={onSelect}
    />,
  )
  fireEvent.click(screen.getByText('示例文件'))
  expect(onSelect).toHaveBeenCalledWith(
    ['/demo'],
    expect.objectContaining({ node: expect.objectContaining({ path: '/demo' }) }),
  )
})
