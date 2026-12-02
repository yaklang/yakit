import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AIWorkspaceHeader from '../AIWorkspaceHeader'

const mocks = vi.hoisted(() => ({
  onNewChat: vi.fn(),
  onOpenFileFolder: vi.fn(),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => <button type="button">pin</button>,
}))
vi.mock('../../../historyChat/HistoryChat', () => ({
  onNewChat: (...args: unknown[]) => mocks.onNewChat(...args),
}))
vi.mock('../../../components/aiFileSystemList/utils', () => ({
  onOpenFileFolder: (...args: unknown[]) => mocks.onOpenFileFolder(...args),
}))
vi.mock('../../../useContext/useStore', () => ({
  default: () => ({ openChatInNewTab: false, pageId: 'page-1' }),
}))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AIWorkspaceHeader', () => {
  it('无名称时展示占位文案、添加和固定', () => {
    render(<AIWorkspaceHeader />)
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIWorkspace.add' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pin' })).toBeInTheDocument()
  })

  it('有名称时展示当前工作空间', () => {
    render(<AIWorkspaceHeader name="Yak 联调开发" />)
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()
  })

  it('点击选择器打开工作空间下拉并可切换、新建', async () => {
    const onSelect = vi.fn()
    const onCreateWorkspace = vi.fn()
    render(<AIWorkspaceHeader onSelect={onSelect} onCreateWorkspace={onCreateWorkspace} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    expect(await screen.findByText('AIWorkspace.switchWorkspace')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /红队演练 · redhaze/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Yak 联调开发/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Yak 联调开发/ }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'ws-yak', name: 'Yak 联调开发' }))
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Yak 联调开发' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByPlaceholderText('AIWorkspace.namePlaceholder'), {
      target: { value: '新空间' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(onCreateWorkspace).toHaveBeenCalledWith('新空间'))
  })

  it('加号菜单可新建空间、会话、文件夹和文件', async () => {
    const onCreateWorkspace = vi.fn()
    render(<AIWorkspaceHeader onCreateWorkspace={onCreateWorkspace} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    expect(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'AIWorkspace.addFolder' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'AIWorkspace.addFile' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addFolder' }))
    expect(mocks.onOpenFileFolder).toHaveBeenCalledWith(true)

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addFile' }))
    expect(mocks.onOpenFileFolder).toHaveBeenCalledWith(false)

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByPlaceholderText('AIWorkspace.namePlaceholder'), {
      target: { value: '某项目代码审计' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(onCreateWorkspace).toHaveBeenCalledWith('某项目代码审计'))
  })
})
