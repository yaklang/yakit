import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SessionSpaceItem from '../SessionSpaceItem'
import type { SessionSpaceView } from '../../type'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../currentWorkspace', () => ({
  useCurrentWorkspace: () => ({ id: '11', name: '213' }),
  useWorkspaceNames: () => ({ '11': '213' }),
}))

const item = {
  SessionID: 'session-1',
  Title: '活跃会话',
  kind: 'running',
  WorkSpaceId: 11,
  StartParams: { WorkSpaceId: 999 },
} as SessionSpaceView

const openMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
}

describe('SessionSpaceItem 更多菜单', () => {
  const onEdit = vi.fn()
  const onDelete = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    onDelete.mockResolvedValue(undefined)
  })

  const renderItem = () => render(<SessionSpaceItem item={item} onEdit={onEdit} onDelete={onDelete} />)

  it('编辑把当前会话交给父级', async () => {
    renderItem()
    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.editTitle'))
    expect(onEdit).toHaveBeenCalledWith(item)
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('确认后删除，取消不删除', async () => {
    renderItem()
    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.delete'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.cancel' }))
    expect(onDelete).not.toHaveBeenCalled()

    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.delete'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(item))
  })

  it('删除失败后结束加载，由父级处理错误', async () => {
    onDelete.mockRejectedValueOnce(new Error('offline'))
    renderItem()
    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.delete'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    const button = screen.getByRole('button', { name: 'HistoryChatList.more' })
    await waitFor(() => expect(button).not.toHaveClass('ant-btn-loading'))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})
