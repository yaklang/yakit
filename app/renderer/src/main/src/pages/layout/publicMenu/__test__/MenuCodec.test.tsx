import { ipcRendererMock as ipc, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitNotify } from '@/utils/notification'
import { MenuCodec } from '../MenuCodec'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({ CopyComponents: () => null }))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ content }: { content: React.ReactNode }) => content,
}))
vi.mock('@yakit-libs/yakit-ui-icons/outline', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  SwitchHorizontalOutlined: () => <span data-testid="exchange-btn" />,
}))

const select = (name: string) => fireEvent.click(screen.getByText(`Layout.MenuCodec.${name}`))
const input = (value: string) => fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value } })
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

describe('快捷 Codec', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetIpcMocks()
    vi.mocked(yakitNotify).mockClear()
    ipc.invoke.mockResolvedValue({ Result: '转换结果' })
    render(<MenuCodec />)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('未选择时输入不触发转换或提示', async () => {
    input('你好')
    await advance(1000)
    expect(ipc.invoke).not.toHaveBeenCalled()
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it.each([
    ['base64', 'Codec', { Type: 'base64' }],
    ['MD5', 'NewCodec', { WorkFlow: [{ CodecType: 'MD5', Params: [] }] }],
    ['SHA256', 'NewCodec', { WorkFlow: [{ CodecType: 'SHA2', Params: [{ Key: 'size', Value: 'SHA-256' }] }] }],
    ['urlunescape', 'Codec', { Type: 'urlunescape' }],
    ['fuzztag', 'NewCodec', { WorkFlow: [{ CodecType: 'Fuzz' }] }],
  ] as const)('先选 %s，连续输入后只转换最后的内容', async (name, channel, params) => {
    select(name)
    expect(yakitNotify).not.toHaveBeenCalled()
    input('你好')
    await advance(300)
    input('你好123')
    await advance(499)
    expect(ipc.invoke).not.toHaveBeenCalled()
    await advance(1)
    expect(ipc.invoke).toHaveBeenCalledTimes(1)
    expect(ipc.invoke.mock.calls[0]).toMatchObject([channel, { ...params, Text: '你好123' }])
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('转换结果')
  })

  it('切换选项立即执行，取消待执行的转换并忽略迟到的旧结果', async () => {
    const pending = Promise.withResolvers<{ Result: string }>()
    ipc.invoke.mockReturnValueOnce(pending.promise)
    input('a')
    select('fuzztag')
    input('abc')
    select('base64')
    expect(ipc.invoke).toHaveBeenLastCalledWith('Codec', expect.objectContaining({ Type: 'base64', Text: 'abc' }))
    await advance(500)
    await act(async () => pending.resolve({ Result: '旧结果' }))
    expect(ipc.invoke).toHaveBeenCalledTimes(2)
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('转换结果')
  })

  it('清空输入取消自动转换，再输入仍沿用原选项', async () => {
    select('base64')
    input('a')
    input('')
    await advance(500)
    expect(ipc.invoke).not.toHaveBeenCalled()
    input('b')
    await advance(500)
    expect(ipc.invoke).toHaveBeenCalledWith('Codec', expect.objectContaining({ Type: 'base64', Text: 'b' }))
    input('')
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('')
  })

  it('手动编辑右侧时取消待执行的转换', async () => {
    select('base64')
    input('abc')
    const output = screen.getAllByRole('textbox')[1]
    fireEvent.change(output, { target: { value: '手动编辑' } })
    await advance(500)
    expect(ipc.invoke).not.toHaveBeenCalled()
    expect(output).toHaveValue('手动编辑')
  })

  it('交换输入输出会取消待执行的转换', async () => {
    select('base64')
    input('待转换')
    fireEvent.click(screen.getByTestId('exchange-btn'))
    expect(screen.getAllByRole('textbox')[0]).toHaveValue('')
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('待转换')
    await advance(500)
    expect(ipc.invoke).not.toHaveBeenCalled()
  })

  it('交换输入输出会取消在途转换并忽略迟到结果', async () => {
    const pending = Promise.withResolvers<{ Result: string }>()
    ipc.invoke.mockReturnValueOnce(pending.promise)
    input('原始问题')
    select('base64')
    expect(ipc.invoke).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('exchange-btn'))
    expect(screen.getAllByRole('textbox')[0]).toHaveValue('')
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('原始问题')
    await act(async () => pending.resolve({ Result: '迟到结果' }))
    expect(screen.getAllByRole('textbox')[0]).toHaveValue('')
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('原始问题')
    expect(ipc.invoke).toHaveBeenCalledTimes(1)
  })

  it('转换失败时提示错误且保留已有结果', async () => {
    select('base64')
    input('a')
    await advance(500)
    const output = screen.getAllByRole('textbox')[1]
    expect(output).toHaveValue('转换结果')

    ipc.invoke.mockRejectedValueOnce(new Error('codec failed'))
    input('b')
    await advance(500)

    expect(yakitNotify).toHaveBeenCalledWith('error', 'Error: codec failed')
    expect(output).toHaveValue('转换结果')
  })
})
