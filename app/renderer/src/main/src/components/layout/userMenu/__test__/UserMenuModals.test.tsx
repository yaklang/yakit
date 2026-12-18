import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CeApiKeysListModalProps } from '@/components/CeUserMenu/CeApiKeysListModal'
import type { CeUsageStatisticsModalProps } from '@/components/CeUserMenu/CeUsageStatisticsModal'
import { deriveIMControlBadge } from '@/pages/robotControl/status'
import emiter from '@/utils/eventBus/eventBus'
import { UserMenuModals, type UserMenuModalsProps } from '../UserMenuModals'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({ YakitModal: () => null }))
vi.mock('@/components/CeUserMenu/CeUsageStatisticsModal', () => ({
  default: ({ onShowAllApiKeys }: CeUsageStatisticsModalProps) => <button onClick={onShowAllApiKeys}>显示全部</button>,
}))
vi.mock('@/components/CeUserMenu/CeApiKeysListModal', () => ({
  default: ({ visible, onClose }: CeApiKeysListModalProps) =>
    visible ? (
      <div role="dialog" aria-label="全部 API Key">
        <button onClick={onClose}>关闭</button>
      </div>
    ) : null,
}))

const props: UserMenuModalsProps = {
  userInfo: { isLogin: true },
  loginShow: false,
  onCancelLogin: vi.fn(),
  usageStatisticsShow: false,
  apiKeysInfoLoading: false,
  onCloseUsageStatistics: vi.fn(),
  onUpdateApiKey: vi.fn(),
  passwordShow: false,
  passwordClose: false,
  onCancelPassword: vi.fn(),
  uploadModalShow: false,
  onCancelUpload: vi.fn(),
  robotControlModal: false,
  onCancelRobotControl: vi.fn(),
  imControlBadge: deriveIMControlBadge({ isLogin: false }),
  imControlStatus: undefined,
  refreshIMControlStatus: vi.fn(),
  dynamicControlModal: false,
  onCancelDynamicControl: vi.fn(),
  controlMyselfModal: false,
  onCancelControlMyself: vi.fn(),
  controlOtherModal: false,
  onCancelControlOther: vi.fn(),
  setDynamicControlModal: vi.fn(),
  setControlMyselfModal: vi.fn(),
  setControlOtherModal: vi.fn(),
  runDynamicControlRemote: vi.fn(),
}

const openApiKeysList = () => act(() => emiter.emit('onOpenApiKeysList', ''))

describe('UserMenuModals API Key 列表', () => {
  it('未登录时忽略事件，登录后可直接打开并关闭列表', async () => {
    const { container, rerender } = render(<UserMenuModals {...props} userInfo={{ isLogin: false }} />)
    openApiKeysList()
    expect(container).toBeEmptyDOMElement()

    rerender(<UserMenuModals {...props} />)
    expect(container).toBeEmptyDOMElement()
    openApiKeysList()
    expect(await screen.findByRole('dialog', { name: '全部 API Key' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('退出登录时关闭列表并停止响应事件，重新登录后不会自动打开', async () => {
    const { rerender } = render(<UserMenuModals {...props} />)
    openApiKeysList()
    expect(await screen.findByRole('dialog', { name: '全部 API Key' })).toBeInTheDocument()

    rerender(<UserMenuModals {...props} userInfo={{ isLogin: false }} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    openApiKeysList()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    rerender(<UserMenuModals {...props} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('从 AI 使用情况点击显示全部，关闭列表后仍保留使用情况弹窗', async () => {
    render(<UserMenuModals {...props} usageStatisticsShow apiKeysInfo={{}} />)
    fireEvent.click(await screen.findByRole('button', { name: '显示全部' }))
    expect(await screen.findByRole('dialog', { name: '全部 API Key' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '显示全部' })).toBeInTheDocument()
    expect(props.onCloseUsageStatistics).not.toHaveBeenCalled()
  })
})
