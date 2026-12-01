import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { setRemoteValue } from '@/utils/kv'
import emiter from '@/utils/eventBus/eventBus'
import buttonStyles from '@/components/yakitUI/YakitButton/yakitButton.module.scss'
import { isSideAutoHidden, setSideHiddenMode } from '../../../store/sideHiddenModeStore'
import AIAgentSideBox from '../AIAgentSideBox'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn().mockResolvedValue(undefined),
  setRemoteValue: vi.fn().mockResolvedValue(undefined),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('AIAgentSideBox 图钉', () => {
  it.each([false, true])('自动隐藏为 %s 时按图钉状态展示按钮，点击后同步切换', (autoHidden) => {
    setSideHiddenMode(autoHidden)
    vi.mocked(setRemoteValue).mockClear()
    const emit = vi.spyOn(emiter, 'emit')
    const onParentClick = vi.fn()
    render(
      <div onClick={onParentClick}>
        <AIAgentSideBox title="会话历史">会话内容</AIAgentSideBox>
      </div>,
    )
    const pin = screen.getByRole('button')
    expect(pin).toHaveClass(buttonStyles[autoHidden ? 'yakit-button-text2' : 'yakit-button-text'])

    fireEvent.click(pin)

    expect(pin).toHaveClass(buttonStyles[autoHidden ? 'yakit-button-text' : 'yakit-button-text2'])
    expect(isSideAutoHidden()).toBe(!autoHidden)
    expect(setRemoteValue).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSideShowMode, `${!autoHidden}`)
    expect(emit).toHaveBeenCalledWith('switchSideHiddenMode', `${!autoHidden}`)
    expect(onParentClick).not.toHaveBeenCalled()
  })
})
