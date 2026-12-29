import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { VirtuosoMockContext } from 'react-virtuoso'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AISession } from '../../../../type/aiChat'
import { setWorkspaceNames } from '../../../currentWorkspace'
import WorkspacePicker from '../WorkspacePicker'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))

const session = { SessionID: 'session', Title: 'Session', WorkSpaceId: 9 } as AISession

const renderPicker = (
  onSelect = vi.fn(async (_id: number) => {}),
  onCancel = vi.fn(),
  onCreate = vi.fn(),
  item: AISession = session,
) => {
  const result = render(
    <VirtuosoMockContext.Provider value={{ viewportHeight: 264, itemHeight: 38 }}>
      <WorkspacePicker session={item} onSelect={onSelect} onCancel={onCancel} onCreate={onCreate} />
    </VirtuosoMockContext.Provider>,
  )
  return { ...result, onSelect, onCancel, onCreate }
}

afterEach(() => act(() => setWorkspaceNames([])))

describe('WorkspacePicker', () => {
  it('按名称完全匹配、包含和目录匹配排序，支持上键循环和鼠标高亮', async () => {
    setWorkspaceNames([
      { id: '1', name: 'Other', directories: ['/repo/alpha'] },
      { id: '2', name: 'Alpha project' },
      { id: '3', name: 'Alpha' },
    ])
    renderPicker()
    const search = screen.getByRole('combobox')
    fireEvent.change(search, { target: { value: 'alpha' } })
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3))
    const options = screen.getAllByRole('option')
    expect(screen.getByRole('listbox')).toHaveStyle({ maxHeight: '114px' })
    expect(options[2]).toHaveStyle({ height: '38px' })
    expect(options[2]).toHaveTextContent('/repo/alpha')
    expect(options.map((option) => option.querySelector('[title]')?.getAttribute('title'))).toEqual([
      'Alpha',
      'Alpha project',
      'Other',
    ])
    fireEvent.keyDown(search, { key: 'ArrowUp' })
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Other')
    fireEvent.mouseMove(options[1])
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Alpha project')
  })

  it('同一周期重复操作只提交一次，提交期间不能关闭或新建', async () => {
    setWorkspaceNames([{ id: '1', name: 'Alpha' }])
    let resolveMove: () => void = () => {}
    const onSelect = vi.fn(() => new Promise<void>((resolve) => (resolveMove = resolve)))
    const { onCancel, onCreate } = renderPicker(onSelect)
    const option = await screen.findByRole('option')
    const search = screen.getByRole('combobox')
    act(() => {
      fireEvent.click(option)
      fireEvent.click(option)
      fireEvent.keyDown(search, { key: 'Enter' })
      fireEvent.click(screen.getByText('SessionSpace.moveToUnbound'))
      fireEvent.click(screen.getByText('SessionSpace.createWorkspace'))
      fireEvent.keyDown(search, { key: 'Escape' })
    })
    expect(onSelect).toHaveBeenCalledOnce()
    expect(onSelect).toHaveBeenCalledWith(1)
    expect(onCancel).not.toHaveBeenCalled()
    expect(onCreate).not.toHaveBeenCalled()
    await act(async () => resolveMove())
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('卸载后移动完成不再关闭弹窗', async () => {
    setWorkspaceNames([{ id: '1', name: 'Alpha' }])
    let resolveMove: () => void = () => {}
    const onSelect = vi.fn(() => new Promise<void>((resolve) => (resolveMove = resolve)))
    const { unmount, onCancel } = renderPicker(onSelect)
    fireEvent.click(await screen.findByRole('option'))
    unmount()
    await act(async () => resolveMove())
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('目录晚到时自动高亮首项，并从弹窗任意焦点按 Escape 关闭', async () => {
    setWorkspaceNames([])
    const { onCancel } = renderPicker()
    expect(screen.queryByRole('option')).toBeNull()
    await act(async () => setWorkspaceNames([{ id: '1', name: 'Alpha' }]))
    expect(await screen.findByRole('option', { selected: true })).toHaveTextContent('Alpha')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('空标题会话的副标题回退默认文案', async () => {
    setWorkspaceNames([{ id: '1', name: 'Alpha' }])
    renderPicker(undefined, undefined, undefined, { ...session, Title: '' })
    expect(await screen.findByText('AIChatContent.newChatTitle')).toBeInTheDocument()
  })
})
