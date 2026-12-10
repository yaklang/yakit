import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import type * as AIAgentSideListModule from '../AIAgentSideList'
import { compileReactModule } from '@/utils/__test__/helpers/compileReactModule'
import { AIAgentTabListEnum, SwitchAIAgentTabEventEnum } from '../defaultConstant'
import { openAIAgentTab } from '../aiAgentTabNavigation'

const { AIAgentSideList } = await compileReactModule<typeof AIAgentSideListModule>(
  import.meta.url,
  '../AIAgentSideList.tsx',
)

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(async () => ''),
  setRemoteValue: vi.fn(),
}))
let autoHidden = true
vi.mock('../store/sideHiddenModeStore', () => ({
  isSideAutoHidden: () => autoHidden,
  useSideHiddenMode: () => autoHidden,
  setSideHiddenMode: vi.fn(),
}))
vi.mock('../aiChatWelcome/FileTreeList/FileTreeList', () => ({
  default: () => <div data-testid="file-tree">文件列表</div>,
}))
vi.mock('../aiMCP/AIMCP', () => ({ default: () => <div>MCP 内容</div> }))
vi.mock('../aiScheduledTasks/AIScheduledTasks', () => ({
  default: ({ visible }: { visible: boolean }) => (
    <div data-testid="scheduled" data-visible={visible}>
      定时任务
    </div>
  ),
}))
vi.mock('../browserInstances/BrowserInstancesPanel', () => ({
  BrowserInstancesPanel: () => <div>浏览器实例</div>,
}))
vi.mock('../historyChat/HistoryChat', () => ({
  default: () => <div data-testid="history-chat">历史会话</div>,
}))
vi.mock('../aiWorkspace/AIWorkspace', () => ({
  default: () => <div data-testid="ai-workspace">工作空间</div>,
}))
// 根级 Vitest 将样式映射为空对象，固定本测试依赖的类名以断言悬浮态。
vi.mock('../AIAgentSideList.module.scss', () => ({
  default: {
    'ai-agent-side-list': 'ai-agent-side-list',
    floating: 'floating',
  },
}))

const SideList = () => {
  const [show, setShow] = useState(true)
  return <AIAgentSideList show={show} setShow={setShow} />
}

const emit = (type: SwitchAIAgentTabEventEnum, params: object) =>
  act(() => {
    emiter.emit('switchAIAgentTab', JSON.stringify({ type, params }))
  })

describe('AIAgentSideList', () => {
  beforeEach(() => {
    autoHidden = true
  })

  it('悬停未选中标签时显示对应提示', async () => {
    render(<SideList />)
    const tab = screen.getByRole('button', { name: 'AIAgentTabs.browser' })
    fireEvent.mouseEnter(tab)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('AIAgentTabs.browser')
    expect(tab).toHaveAttribute('aria-pressed', 'false')
  })

  it('标签使用可聚焦的 div，按 Enter 展开并按空格收起', () => {
    render(<SideList />)
    const tab = screen.getByRole('button', { name: 'AIAgentTabs.browser' })
    expect(tab.tagName).toBe('DIV')
    expect(tab.tabIndex).toBe(0)
    fireEvent.keyDown(tab, { key: 'Enter' })
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('浏览器实例')).toBeVisible()
    fireEvent.keyDown(tab, { key: ' ' })
    expect(tab).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('浏览器实例')).not.toBeVisible()
  })

  it('当前页签不变时更新定时任务的可见状态', async () => {
    render(<SideList />)
    const tab = screen.getByRole('button', { name: 'AIAgentTabs.scheduled' })
    fireEvent.click(tab)
    expect(await screen.findByTestId('scheduled')).toHaveAttribute('data-visible', 'true')
    emit(SwitchAIAgentTabEventEnum.SET_TAB_SHOW, { show: false })
    expect(screen.getByTestId('scheduled')).toHaveAttribute('data-visible', 'false')
    expect(tab).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(tab)
    expect(screen.getByTestId('scheduled')).toHaveAttribute('data-visible', 'true')
    expect(tab).toHaveAttribute('aria-pressed', 'true')
  })

  it('默认激活 workspace 页，会话和文件系统页已隐藏', () => {
    render(<SideList />)
    expect(screen.getByRole('button', { name: 'AIAgentTabs.workspace' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'AIAgentTabs.workspace',
      'AIAgentTabs.browser',
      'AIAgentTabs.scheduled',
      'MCP',
    ])
    expect(screen.getByTestId('ai-workspace')).toBeVisible()
    expect(screen.queryByTestId('history-chat')).not.toBeInTheDocument()
    expect(screen.queryByTestId('file-tree')).not.toBeInTheDocument()
  })

  it('挂载后消费打开浏览器实例页签的导航意图', () => {
    openAIAgentTab(AIAgentTabListEnum.Browser)
    render(<SideList />)
    expect(screen.getByRole('button', { name: 'AIAgentTabs.browser' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
    expect(screen.getByText('浏览器实例')).toBeVisible()
  })

  it('点击 workspace 收起和打开工作空间，事件可切换激活', () => {
    render(<SideList />)
    const tab = screen.getByRole('button', { name: 'AIAgentTabs.workspace' })
    fireEvent.click(tab)
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
    expect(screen.getByTestId('ai-workspace')).not.toBeVisible()
    fireEvent.click(tab)
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('ai-workspace')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'YakitButton.close' })).not.toBeInTheDocument()
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'workspace', show: true, toggle: true })
    expect(tab).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
    expect(screen.getByTestId('ai-workspace')).not.toBeVisible()
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'workspace', show: true, toggle: true })
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('ai-workspace')).toBeVisible()
  })

  it('点击 scheduled/browser/mcp 切换对应内容', async () => {
    render(<SideList />)
    fireEvent.click(screen.getByRole('button', { name: 'AIAgentTabs.scheduled' }))
    expect(await screen.findByText('定时任务')).toBeVisible()
    expect(screen.getByRole('button', { name: 'AIAgentTabs.scheduled' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'AIAgentTabs.browser' }))
    expect(screen.getByText('浏览器实例')).toBeVisible()
    expect(screen.getByRole('button', { name: 'AIAgentTabs.browser' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'MCP' }))
    expect(await screen.findByText('MCP 内容')).toBeVisible()
    expect(screen.getByRole('button', { name: 'MCP' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'AIAgentTabs.fileSystem' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIAgentTabs.session' })).not.toBeInTheDocument()
  })

  it('toggle 同一已展开页则收起，其它页或未展开则打开', async () => {
    render(<SideList />)
    expect(screen.getByRole('button', { name: 'AIAgentTabs.workspace' })).toHaveAttribute('aria-pressed', 'true')
    const browser = screen.getByRole('button', { name: 'AIAgentTabs.browser' })
    fireEvent.click(browser)
    expect(browser).toHaveAttribute('aria-pressed', 'true')
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'browser', show: true, toggle: true })
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
    expect(browser).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('浏览器实例')).not.toBeVisible()
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'browser', show: true, toggle: true })
    expect(browser).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('浏览器实例')).toBeVisible()
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'mcp', show: true, toggle: true })
    expect(screen.getByRole('button', { name: 'MCP' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
    expect(await screen.findByText('MCP 内容')).toBeVisible()
  })

  it('事件切换和显隐仍有效，卸载后移除监听', async () => {
    const off = vi.spyOn(emiter, 'off')
    const result = render(<SideList />)
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'mcp' })
    expect(await screen.findByText('MCP 内容')).toBeVisible()
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
    emit(SwitchAIAgentTabEventEnum.SET_TAB_SHOW, { show: false })
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
    emit(SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE, { active: 'workspace' })
    expect(screen.getByRole('button', { name: 'AIAgentTabs.workspace' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('ai-workspace')).toBeVisible()
    expect(screen.queryByTestId('history-chat')).not.toBeInTheDocument()
    result.unmount()
    expect(off).toHaveBeenCalledWith('switchAIAgentTab', expect.any(Function))
    off.mockRestore()
  })

  it('固定后失焦不收起', () => {
    autoHidden = false
    render(<SideList />)
    emit(SwitchAIAgentTabEventEnum.SET_TAB_SHOW, { show: false })
    expect(screen.getByRole('button', { name: 'AIAgentTabs.workspace' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('ai-workspace')).toBeVisible()
  })

  it('悬浮模式仅在展开时挂悬浮类，收起后恢复标签栏样式', () => {
    const FloatingSideList = () => {
      const [show, setShow] = useState(true)
      return <AIAgentSideList floating show={show} setShow={setShow} />
    }
    const { container } = render(<FloatingSideList />)
    const root = container.firstElementChild!
    const workspaceTab = screen.getByRole('button', { name: 'AIAgentTabs.workspace' })

    expect(root).toHaveClass('ai-agent-side-list', 'floating')
    fireEvent.click(workspaceTab)
    expect(root).toHaveClass('ai-agent-side-list')
    expect(root).not.toHaveClass('floating')
    fireEvent.click(workspaceTab)
    expect(root).toHaveClass('ai-agent-side-list', 'floating')
  })
})
