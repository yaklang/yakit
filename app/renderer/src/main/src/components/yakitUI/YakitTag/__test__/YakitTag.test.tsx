import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { setClipboardText } from '@/utils/clipboard'
import { YakitCheckableTag } from '../YakitCheckableTag'
import { CopyComponents, YakitTag } from '../YakitTag'
import { yakitNotify } from '@/utils/notification'

vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

it('旧颜色和尺寸映射到组件库，保留原生提示和悬停事件', () => {
  const hover = vi.fn()
  render(
    <YakitTag title="提示" onMouseEnter={hover} size="middle" color="main" fullRadius border={false}>
      标签
    </YakitTag>,
  )
  const tag = screen.getByText('标签').closest('.yakit-tag')
  expect(tag).toHaveClass('yakit-tag-medium', 'yakit-tag-color-primary', 'yakit-tag-round', 'yakit-tag-borderless')
  fireEvent.mouseEnter(screen.getByTitle('提示'))
  expect(hover).toHaveBeenCalledOnce()
})

it('关闭可以取消，关闭按钮不触发标签点击', () => {
  const onClick = vi.fn()
  const onClose = vi.fn().mockImplementationOnce((event) => event.preventDefault())
  render(
    <YakitTag closable onClick={onClick} onClose={onClose}>
      可关闭
    </YakitTag>,
  )
  const close = screen.getByRole('button', { name: '关闭' })
  fireEvent.click(close)
  expect(screen.getByText('可关闭')).toBeInTheDocument()
  fireEvent.click(close)
  expect(screen.queryByText('可关闭')).toBeNull()
  expect(onClick).not.toHaveBeenCalled()
})

it('组件库复制成功时保留通知和回调，不关闭标签或触发父级', async () => {
  const afterCopy = vi.fn()
  const parentClick = vi.fn()
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const { rerender } = render(
    <div onClick={parentClick}>
      <YakitTag enableCopy copyText="abc" onAfterCopy={afterCopy} disable />
    </div>,
  )
  expect(screen.getByRole('button', { name: '复制' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '复制' }))
  expect(writeText).not.toHaveBeenCalled()
  rerender(
    <div onClick={parentClick}>
      <YakitTag enableCopy copyText="abc" onAfterCopy={afterCopy} closable />
    </div>,
  )
  const copy = screen.getByRole('button', { name: '复制' })
  fireEvent.click(copy)
  fireEvent.click(copy)
  await waitFor(() => expect(afterCopy).toHaveBeenCalledOnce())
  expect(writeText).toHaveBeenCalledExactlyOnceWith('abc')
  expect(yakitNotify).toHaveBeenCalledExactlyOnceWith('success', 'YakitNotification.copySuccess')
  expect(setClipboardText).not.toHaveBeenCalled()
  expect(parentClick).not.toHaveBeenCalled()
  expect(screen.getByText('abc')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '关闭' })).toBeNull()
})

it('浏览器剪贴板不可用时回退 Electron，并恢复复制状态', async () => {
  const afterCopy = vi.fn()
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
  const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand')
  Object.defineProperty(document, 'execCommand', { configurable: true, value: vi.fn(() => false) })
  try {
    render(<CopyComponents copyText="abc" copySuccessText="自定义提示" onAfterCopy={afterCopy} />)
    const copy = screen.getByRole('button', { name: '复制' })
    fireEvent.click(copy)
    await waitFor(() => expect(setClipboardText).toHaveBeenCalledOnce())
    const [text, callbacks] = vi.mocked(setClipboardText).mock.calls[0]
    expect(text).toBe('abc')
    expect(callbacks?.hintText).toBe('自定义提示')
    expect(copy).toBeDisabled()
    act(() => callbacks?.finalCallback?.())
    expect(afterCopy).not.toHaveBeenCalled()
    expect(copy).not.toBeDisabled()
    fireEvent.click(copy)
    await waitFor(() => expect(setClipboardText).toHaveBeenCalledTimes(2))
    act(() => {
      const retry = vi.mocked(setClipboardText).mock.calls[1][1]
      retry?.successCallback?.()
      retry?.finalCallback?.()
    })
    expect(afterCopy).toHaveBeenCalledOnce()
    expect(copy).not.toBeDisabled()
  } finally {
    if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand)
    else Reflect.deleteProperty(document, 'execCommand')
  }
})

it('空文本不触发复制', () => {
  render(<CopyComponents copyText="" />)
  expect(screen.getByRole('button', { name: '复制' })).toBeDisabled()
})

it('可选标签按受控状态切换，禁用后不响应点击', () => {
  const onChange = vi.fn()
  const { rerender } = render(
    <YakitCheckableTag checked={false} onChange={onChange}>
      选项
    </YakitCheckableTag>,
  )
  fireEvent.click(screen.getByText('选项'))
  expect(onChange).toHaveBeenCalledWith(true)
  rerender(
    <YakitCheckableTag checked disable onChange={onChange}>
      选项
    </YakitCheckableTag>,
  )
  expect(screen.getByRole('checkbox')).toBeChecked()
  fireEvent.click(screen.getByText('选项'))
  expect(onChange).toHaveBeenCalledOnce()
})
