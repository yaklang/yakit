import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import SessionSpaceToolbar from '../SessionSpaceToolbar'

const widths = { toolbar: 400, radio: 120, source: 80, actions: 140 }
const layout = { paddingLeft: '0px', paddingRight: '0px', gap: '0px', marginLeft: '0px' }

const { clearState, clearProps, workspace } = vi.hoisted(() => ({
  clearState: {
    disabled: false,
    menuData: [{ key: '1', label: 'HistoryChat.oneDay' }],
  },
  clearProps: {
    current: undefined as
      | {
          clearTarget?: string
          workSpaceId?: number
          includeUnboundWorkspace?: boolean
          preciseSessionImages?: boolean
        }
      | undefined,
  },
  workspace: { id: '11', name: '213', directories: [] as string[] },
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../../historyChat/ClearHistoryChatsButton', () => ({
  useClearHistoryChats: (props: { clearTarget?: string; workSpaceId?: number; preciseSessionImages?: boolean }) => {
    clearProps.current = props
    return {
      disabled: clearState.disabled,
      menuData: clearState.menuData,
    }
  },
  default: function ClearHistoryChatsButton() {
    return <button type="button" aria-label="HistoryChat.clearChats" />
  },
}))
vi.mock('../../../currentWorkspace', () => ({
  useCurrentWorkspace: () => workspace,
  useWorkspaceNames: () => ({}),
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
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() {
      if (this.hasAttribute('data-toolbar-radio')) return widths.radio
      if (this.hasAttribute('data-toolbar-source')) return widths.source
      if (this.hasAttribute('data-toolbar-actions')) return widths.actions
      return 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      if (this.hasAttribute('data-toolbar')) return widths.toolbar
      return 0
    },
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        this.callback()
      }
      disconnect() {}
    },
  )
})

const renderToolbar = (
  override?: Partial<Pick<ComponentProps<typeof SessionSpaceToolbar>, 'scope' | 'sourceFilter'>>,
) => {
  const onSearchReset = vi.fn()
  const onNewChat = vi.fn()
  const view = render(
    <SessionSpaceToolbar
      scope="all"
      search=""
      sessions={[]}
      visibleSessions={[]}
      dispatcher={{ setSessions: vi.fn(), resetPagination: vi.fn() }}
      onScopeChange={vi.fn()}
      onSearchChange={vi.fn()}
      onSearchReset={onSearchReset}
      onNewChat={onNewChat}
      sourceFilter="local"
      onSourceFilter={vi.fn()}
      {...override}
    />,
  )
  return { onSearchReset, onNewChat, unmount: view.unmount }
}

beforeEach(() => {
  clearProps.current = undefined
  workspace.id = '11'
  workspace.name = '213'
  workspace.directories = []
  clearState.disabled = false
  widths.toolbar = 400
  widths.actions = 140
  layout.paddingLeft = '0px'
  layout.paddingRight = '0px'
  layout.gap = '0px'
  layout.marginLeft = '0px'
  const realGetComputedStyle = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElt) => {
    const node = element as HTMLElement
    if (node.hasAttribute?.('data-toolbar')) {
      return {
        paddingLeft: layout.paddingLeft,
        paddingRight: layout.paddingRight,
        columnGap: layout.gap,
        gap: layout.gap,
        marginLeft: '0px',
      } as CSSStyleDeclaration
    }
    if (node.hasAttribute?.('data-toolbar-source')) {
      return {
        paddingLeft: '0px',
        paddingRight: '0px',
        columnGap: '0px',
        gap: '0px',
        marginLeft: layout.marginLeft,
      } as CSSStyleDeclaration
    }
    return realGetComputedStyle(element, pseudoElt)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SessionSpaceToolbar', () => {
  it('宽度够时直接显示清空、新建和搜索', () => {
    renderToolbar()
    expect(screen.getByRole('button', { name: 'YakitInput.search' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'HistoryChatList.more' })).not.toBeInTheDocument()
  })

  it('宽度不够时收成更多菜单', () => {
    widths.toolbar = 200
    renderToolbar()
    expect(screen.queryByRole('button', { name: 'YakitInput.search' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
    expect(screen.getByText('HistoryChat.clearChats')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'YakitInput.search' })).toBeInTheDocument()
  })

  it('把 padding、gap 和外边距算进可用宽度', () => {
    widths.actions = 116
    layout.paddingLeft = '10px'
    layout.paddingRight = '10px'
    layout.gap = '30px'
    layout.marginLeft = '10px'
    renderToolbar()
    expect(screen.getByRole('button', { name: 'HistoryChatList.more' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitInput.search' })).not.toBeInTheDocument()
  })

  it('紧凑菜单里可以搜索、关闭并悬浮出清空二级菜单', async () => {
    widths.toolbar = 200
    const { onSearchReset, onNewChat } = renderToolbar()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' }))
    expect(onNewChat).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'YakitInput.search' }))
    expect(screen.getByPlaceholderText('YakitInput.searchKeyWordPlaceholder')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.close' }))
    expect(onSearchReset).toHaveBeenCalledOnce()
    expect(screen.queryByPlaceholderText('YakitInput.searchKeyWordPlaceholder')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
    fireEvent.mouseEnter(screen.getByText('HistoryChat.clearChats'))
    expect(await screen.findByText('HistoryChat.oneDay')).toBeInTheDocument()
  })

  it('本空间传工作空间 id，飞书清空不限定工作空间', () => {
    const { unmount } = renderToolbar({ scope: 'space', sourceFilter: 'local' })
    expect(clearProps.current).toEqual(
      expect.objectContaining({
        clearTarget: 'workspace',
        workSpaceId: 11,
        includeUnboundWorkspace: false,
        preciseSessionImages: true,
      }),
    )
    unmount()

    renderToolbar({ scope: 'space', sourceFilter: 'feishu' })
    expect(clearProps.current).toEqual(
      expect.objectContaining({ clearTarget: 'all', workSpaceId: undefined, preciseSessionImages: true }),
    )
  })

  it('未绑定本空间清空传 workSpaceId=0 且 includeUnboundWorkspace', () => {
    workspace.id = '0'
    renderToolbar({ scope: 'space', sourceFilter: 'local' })
    expect(clearProps.current).toEqual(
      expect.objectContaining({
        clearTarget: 'workspace',
        workSpaceId: 0,
        includeUnboundWorkspace: true,
        preciseSessionImages: true,
      }),
    )
  })

  it('紧凑菜单在清空禁用时不展开二级菜单', () => {
    widths.toolbar = 200
    clearState.disabled = true
    renderToolbar()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
    const clearItem = screen.getByRole('menuitem', { name: /HistoryChat.clearChats/ })
    expect(clearItem).toHaveAttribute('aria-disabled', 'true')
    fireEvent.mouseEnter(clearItem)
    expect(screen.queryByText('HistoryChat.oneDay')).not.toBeInTheDocument()
  })
})
