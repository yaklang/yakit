import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { setClipboardText } from '@/utils/clipboard'
import { yakitNotify } from '@/utils/notification'
import { YakitCopyText } from '../YakitCopyText'

vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
afterEach(() => vi.unstubAllGlobals())

it('显示与复制内容分离，成功后提示一次并返回原生事件', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const after = vi.fn()
  const click = vi.fn()
  render(
    <div onClick={click}>
      <YakitCopyText showText="展示" copyText="内容" onAfterCopy={after} />
    </div>,
  )
  expect(screen.getByText('展示')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button'))
  expect(writeText).toHaveBeenCalledWith('内容')
  expect(click).not.toHaveBeenCalled()
  await waitFor(() => expect(after).toHaveBeenCalledWith(expect.any(MouseEvent)))
  expect(yakitNotify).toHaveBeenCalledOnce()
  expect(setClipboardText).not.toHaveBeenCalled()
})

it('未指定复制内容时使用展示文字，网页复制失败后等待桌面端成功', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } })
  const after = vi.fn()
  render(<YakitCopyText showText="备用" copyText="" onAfterCopy={after} />)
  fireEvent.click(screen.getByRole('button'))
  await waitFor(() => expect(setClipboardText).toHaveBeenCalledWith('备用', expect.any(Object)))
  expect(after).not.toHaveBeenCalled()
  vi.mocked(setClipboardText).mock.calls[0][1]?.successCallback?.()
  expect(after).toHaveBeenCalledOnce()
})
