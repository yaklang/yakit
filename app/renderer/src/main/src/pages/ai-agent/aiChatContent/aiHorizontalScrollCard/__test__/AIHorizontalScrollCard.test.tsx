import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { AIHorizontalScrollCard } from '../AIHorizontalScrollCard'

const store = createStore(() => ({ card: [] as { title: string }[], focusMode: '' }))
const { newChat, isMemfitMock, emit } = vi.hoisted(() => ({
  newChat: vi.fn(),
  isMemfitMock: vi.fn(() => false),
  emit: vi.fn(),
}))
vi.mock('@/utils/envfile', () => ({ isMemfit: () => isMemfitMock() }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit, on: vi.fn(), off: vi.fn() } }))
vi.mock('@/components/layout/whatsNew/memfitWhatsNewConfig', () => ({
  MEMFIT_WHATS_NEW: { enabled: true, targetVersion: '1.4.9-1023', items: [{ title: 't', description: 'd' }] },
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({ useCurrentStore: () => store }))
vi.mock('../../../useContext/useStore', () => ({ default: () => ({ activeChat: { Title: '当前会话' } }) }))
vi.mock('../../../historyChat/HistoryChat', () => ({ onNewChat: newChat }))
vi.mock('../../AIContextToken/ContextDetailPopover', () => ({ default: () => <button>上下文详情</button> }))
vi.mock('@/pages/plugins/operator/horizontalScrollCard/HorizontalScrollCard', () => ({
  HorizontalScrollCard: () => <div>执行结果</div>,
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

beforeEach(() => {
  vi.clearAllMocks()
  isMemfitMock.mockReturnValue(false)
  store.setState({ card: [], focusMode: '' })
})

describe('AIHorizontalScrollCard', () => {
  it('在会话标题右侧显示当前场景，场景为空时隐藏标签', () => {
    render(<AIHorizontalScrollCard />)
    const title = screen.getByText('当前会话')
    expect(title.nextElementSibling).toBeNull()

    act(() => store.setState({ focusMode: 'fast_context' }))

    expect(title.nextElementSibling).toHaveTextContent('场景:fast_context')
  })

  it('头部保留新建会话入口，上下文详情移到运行数据标题旁', () => {
    render(<AIHorizontalScrollCard />)
    expect(screen.getByText('当前会话')).toBeVisible()
    expect(screen.queryByRole('button', { name: '上下文详情' })).not.toBeInTheDocument()
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    expect(newChat).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('执行结果')).not.toBeInTheDocument()
  })

  it('memfit 下点击更新说明按钮打开弹窗', () => {
    isMemfitMock.mockReturnValue(true)
    render(<AIHorizontalScrollCard />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0])
    expect(emit).toHaveBeenCalledWith('openMemfitWhatsNew')
  })

  it('移除操作按钮后，执行结果仍支持展开和收起', () => {
    store.setState({ card: [{ title: '结果' }] })
    render(<AIHorizontalScrollCard />)
    expect(screen.getByText('执行结果')).toBeInTheDocument()
    fireEvent.click(screen.getByText('YakitButton.collapse'))
    expect(screen.getByText('YakitButton.expand')).toBeInTheDocument()
    fireEvent.click(screen.getByText('YakitButton.expand'))
    expect(screen.getByText('YakitButton.collapse')).toBeInTheDocument()
  })
})
