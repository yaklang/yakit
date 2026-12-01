import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(() => Promise.resolve()) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@yakit-libs/yakit-ui-icons/solid', () => ({ XSolid: () => null }))

import TabRenameModalContent from '../TabRenameModalContent'

const setup = (name = '原标签名') => {
  const onOk = vi.fn()
  const onClose = vi.fn()
  render(<TabRenameModalContent title="重命名" name={name} onOk={onOk} onClose={onClose} />)
  return { onOk, onClose, textarea: screen.getByRole('textbox') as HTMLTextAreaElement }
}

describe('TabRenameModalContent 回车确认', () => {
  afterEach(() => {
    cleanup()
  })

  it('回车提交当前输入值并阻止换行', () => {
    const { onOk, textarea } = setup()
    fireEvent.change(textarea, { target: { value: '新标签名' } })
    // fireEvent 返回 false 说明 preventDefault 生效（不会插入换行）
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 13 })
    expect(onOk).toHaveBeenCalledTimes(1)
    expect(onOk).toHaveBeenCalledWith('新标签名')
    expect(notPrevented).toBe(false)
  })

  it('Shift+Enter 不提交也不换行', () => {
    const { onOk, textarea } = setup()
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 13, shiftKey: true })
    expect(onOk).not.toHaveBeenCalled()
    expect(notPrevented).toBe(false)
  })

  it('输入法选词中的回车（isComposing）不提交也不取消默认行为', () => {
    const { onOk, textarea } = setup()
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 13, isComposing: true })
    expect(onOk).not.toHaveBeenCalled()
    expect(notPrevented).toBe(true)
  })

  it('输入法选词中的回车（keyCode 229 回退）不提交也不取消默认行为', () => {
    const { onOk, textarea } = setup()
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 229 })
    expect(onOk).not.toHaveBeenCalled()
    expect(notPrevented).toBe(true)
  })

  it('非回车按键不提交也不阻止默认行为', () => {
    const { onOk, textarea } = setup()
    const notPrevented = fireEvent.keyDown(textarea, { key: 'a', keyCode: 65 })
    expect(onOk).not.toHaveBeenCalled()
    expect(notPrevented).toBe(true)
  })
})
