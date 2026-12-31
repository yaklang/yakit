import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DropdownMenu } from '../../../baseTemplate/DropdownMenu'
import { YakitDropdownMenu } from '../YakitDropdownMenu'

const data = [
  { key: 'copy', label: '复制' },
  { key: 'edit', label: '编辑', disabled: true },
]

it('点击打开，禁用项不触发，选择菜单项后关闭并返回键路径', async () => {
  const onClick = vi.fn()
  const onOpenChange = vi.fn()
  render(
    <YakitDropdownMenu dropdown={{ trigger: ['click'], onOpenChange }} menu={{ data, onClick }}>
      <button>操作</button>
    </YakitDropdownMenu>,
  )
  expect(screen.queryByText('复制')).toBeNull()
  fireEvent.click(screen.getByText('操作'))
  const disabled = await screen.findByText('编辑')
  expect(disabled.closest('[role=menu]')).toHaveClass('yakit-dropdown-menu')
  fireEvent.click(disabled)
  expect(onClick).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('复制'))
  expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ key: 'copy', keyPath: ['copy'] }))
  expect(onOpenChange).toHaveBeenLastCalledWith(false, { source: 'menu' })
  await waitFor(() => expect(screen.queryByText('复制')).toBeNull())
})

it('基础菜单选中后只通知受控调用方关闭一次', async () => {
  const onOpenChange = vi.fn()
  const onClick = vi.fn()
  render(
    <DropdownMenu
      dropdown={{ open: true, onOpenChange }}
      menu={{ data: [{ key: 'copy', title: '复制' }] }}
      onClick={onClick}
    >
      <button>操作</button>
    </DropdownMenu>,
  )
  fireEvent.click(await screen.findByText('复制'))
  expect(onClick).toHaveBeenCalledWith('copy')
  expect(onOpenChange.mock.calls).toEqual([[false, { source: 'menu' }]])
})

it('受控菜单按 Escape 通知调用方，外部关闭后移除弹层', async () => {
  const onOpenChange = vi.fn()
  const view = (open: boolean) => (
    <YakitDropdownMenu dropdown={{ open, onOpenChange, overlayClassName: 'custom' }} menu={{ data }}>
      <button>操作</button>
    </YakitDropdownMenu>
  )
  const { rerender } = render(view(true))
  expect((await screen.findByText('复制')).closest('.yakit-dropdown')).toHaveClass('custom')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onOpenChange).toHaveBeenCalledWith(false, { source: 'trigger' })
  expect(screen.getByText('复制')).toBeInTheDocument()
  rerender(view(false))
  expect(screen.queryByText('复制')).toBeNull()
})

it('鼠标进入二级菜单后仍可选择，键路径由子项指向父项', async () => {
  const onClick = vi.fn()
  render(
    <YakitDropdownMenu
      dropdown={{ trigger: ['hover'], mouseEnterDelay: 0 }}
      menu={{ data: [{ key: 'more', label: '更多', children: data }], onClick }}
    >
      <button>操作</button>
    </YakitDropdownMenu>,
  )
  fireEvent.mouseEnter(screen.getByText('操作'))
  const parent = await screen.findByText('更多')
  fireEvent.mouseEnter(parent)
  fireEvent.mouseMove(parent)
  const copy = await screen.findByText('复制')
  expect(copy.closest('.yakit-dropdown')).toBe(parent.closest('.yakit-dropdown'))
  fireEvent.click(copy)
  expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ keyPath: ['copy', 'more'] }))
  await waitFor(() => expect(screen.queryByText('更多')).toBeNull())
})

it('右键菜单点击后只通知一次关闭', async () => {
  const onOpenChange = vi.fn()
  render(
    <YakitDropdownMenu dropdown={{ trigger: ['contextMenu'], onOpenChange }} menu={{ data }}>
      <button>目标</button>
    </YakitDropdownMenu>,
  )
  fireEvent.contextMenu(screen.getByText('目标'), { clientX: 80, clientY: 60 })
  fireEvent.click(await screen.findByText('复制'))
  expect(onOpenChange.mock.calls.map(([open]) => open)).toEqual([true, false])
})

it('复杂菜单仍保留原有 antd 菜单语义，右键不误用库定位', async () => {
  const onClick = vi.fn()
  render(
    <YakitDropdownMenu dropdown={{ open: true }} menu={{ data, multiple: true, onClick }}>
      <button>批量操作</button>
    </YakitDropdownMenu>,
  )
  const copy = await screen.findByText('复制')
  expect(copy.closest('[role=menu]')).toHaveClass('ant-menu')
  fireEvent.click(copy)
  expect(onClick).toHaveBeenCalledOnce()
  expect(copy).toBeInTheDocument()
})
