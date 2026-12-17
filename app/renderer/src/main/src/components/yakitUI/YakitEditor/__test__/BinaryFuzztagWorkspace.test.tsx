import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import zh from '@/locales/zh/yakitUi.json'
import { BinaryFuzztagWorkspace } from '../BinaryFuzztagWorkspace'
import type { BinaryFuzztagEntry } from '../binaryFuzztag'

const testI18n = createInstance()

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({ totalCount, itemContent }: { totalCount: number; itemContent: (row: number) => ReactNode }) => (
    <div>
      {Array.from({ length: totalCount }, (_, row) => (
        <div key={row}>{itemContent(row)}</div>
      ))}
    </div>
  ),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: testI18n.t.bind(testI18n) }) }))
vi.mock('@/hook/useResultEmpty/SearchEmpty', () => ({ useEmptyImage: () => '' }))
vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/utils/openWebsite', () => ({ saveABSFileToOpen: vi.fn() }))
vi.mock('@/utils/notification', () => ({ failed: vi.fn() }))

const entry: BinaryFuzztagEntry = {
  id: 'example',
  kind: 'hex',
  tagName: 'hexd',
  editable: true,
  originalTagText: '{{hexd(00000040)}}',
  innerContent: '00000040',
  byteLength: 4,
  previewHex: '00000040',
}

const openHex = (readOnly = false, initialData = Uint8Array.of(0, 0, 0, 64), tag = entry) => {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  const onCancel = vi.fn()
  render(
    <BinaryFuzztagWorkspace
      entry={tag}
      initialData={initialData}
      readOnly={readOnly}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />,
  )
  return { onSubmit, onCancel, grid: screen.getByLabelText('HEX 字节网格') }
}

afterEach(cleanup)

beforeEach(async () => {
  await testI18n.init({
    lng: 'zh',
    fallbackLng: false,
    defaultNS: 'yakitUi',
    resources: { zh: { yakitUi: zh } },
    interpolation: { escapeValue: false },
  })
})

describe('Web Fuzzer 完整 HEX 编辑器', () => {
  it('默认选中前 4 字节并显示大小端数值，覆写后可撤销和重做', async () => {
    const { grid, onSubmit } = openHex()
    expect(screen.getByText('0x0..0x3')).toBeInTheDocument()
    expect(screen.getByText('4 B')).toBeInTheDocument()
    expect(screen.getByText('1073741824')).toBeInTheDocument()
    expect(screen.getByText('64')).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: '4' })
    fireEvent.keyDown(grid, { key: '1' })
    expect(screen.getByText('头部 0x41000040')).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: 'z', ctrlKey: true })
    expect(screen.getByText('头部 0x00000040')).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: 'y', ctrlKey: true })
    fireEvent.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(Uint8Array.of(65, 0, 0, 64), 'hex'))
  })

  it.each([Uint8Array.of(), Uint8Array.of(65)])('HEX 只输入一位时禁止提交，退格可取消草稿 %s', (bytes) => {
    const { grid } = openHex(false, bytes)
    const submit = screen.getByRole('button', { name: '提交' })
    fireEvent.keyDown(grid, { key: 'f' })
    expect(submit).toBeDisabled()
    fireEvent.keyDown(grid, { key: 'Backspace' })
    expect(submit).toBeEnabled()
    expect(screen.getByText('字节数 ' + bytes.length)).toBeInTheDocument()
  })

  it('在原始编码视图保留非法草稿，修正后再提交', async () => {
    const { onSubmit } = openHex()
    fireEvent.click(screen.getByText('HEX编码串'))
    const source = screen.getByRole('textbox', { name: 'HEX编码串' })
    expect(source).toHaveValue('00000040')
    fireEvent.change(source, { target: { value: '4' } })
    expect(source).toHaveValue('4')
    expect(screen.getByRole('alert')).toHaveTextContent('编码格式无效')
    expect(screen.getByRole('button', { name: '提交' })).toBeDisabled()
    fireEvent.change(source, { target: { value: '0x41 0x00' } })
    fireEvent.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(Uint8Array.of(65, 0), 'hex'))
  })

  it('Base64 标签显示 BASE 编码串和标准格式提示', () => {
    openHex(true, Uint8Array.of(65, 255), { ...entry, kind: 'base64', tagName: 'base64d' })
    fireEvent.click(screen.getByText('BASE编码串'))
    expect(screen.getByRole('textbox', { name: 'BASE编码串' })).toHaveValue('Qf8=')
    expect(screen.getByText(/标准 Base64/)).toBeVisible()
  })

  it('unquote 视图显示 unquote编码串', () => {
    openHex(true, Uint8Array.of(65), { ...entry, kind: 'unquote', tagName: 'unquote' })
    fireEvent.click(screen.getByText('unquote编码串'))
    expect(screen.getByRole('textbox', { name: 'unquote编码串' })).toHaveValue('"A"')
  })

  it('工具栏上的按键不会改写网格选区', () => {
    openHex()
    const batch = screen.getByRole('button', { name: /批量插入/ })
    batch.focus()
    fireEvent.keyDown(batch, { key: 'Delete' })
    fireEvent.keyDown(batch, { key: '4' })
    fireEvent.keyDown(batch, { key: '1' })
    expect(screen.getByText('头部 0x00000040')).toBeInTheDocument()
  })

  it('定长替换补零，清空后展示空态且支持键盘直接录入或快捷插入', () => {
    const { grid } = openHex()
    fireEvent.click(screen.getByRole('button', { name: /批量插入/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '批量编辑数据' }), { target: { value: '41' } })
    fireEvent.click(screen.getByRole('button', { name: '定长替换' }))
    expect(screen.getByText('头部 0x41000000')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '批量编辑数据' })).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: 'Delete' })
    expect(screen.getByText('字节数 0')).toBeInTheDocument()
    expect(screen.getByText('当前二进制内容为空（0 Bytes）')).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: '4' })
    fireEvent.keyDown(grid, { key: '1' })
    expect(screen.getByText('头部 0x41')).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: 'Backspace' })
    expect(screen.getByText('字节数 0')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+ 载入示例二进制头' }))
    expect(screen.getByText('ZIP')).toBeInTheDocument()
  })

  it('非 UTF-8 数据禁用无损文本视图，并识别 Java 序列化魔数', () => {
    openHex(false, Uint8Array.of(0xac, 0xed, 0x00, 0x05))
    expect(screen.getByText('Java Ser')).toBeInTheDocument()
    const textTab = screen.getByText('无损文本 (\\xNN)')
    expect(textTab.closest('label')?.querySelector('input')).toBeDisabled()
    fireEvent.click(textTab)
    expect(screen.queryByRole('textbox', { name: '无损文本' })).not.toBeInTheDocument()
  })

  it('只读时显示只读标签且仍可即时查找与切换视图，编辑按键不修改数据', () => {
    const { grid } = openHex(true)
    expect(screen.getAllByText('只读查看').length).toBeGreaterThanOrEqual(1)
    const search = screen.getByRole('textbox', { name: '查找 HEX 或 ASCII' })
    fireEvent.change(search, { target: { value: '0040' } })
    expect(screen.getByText('1 处')).toBeInTheDocument()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(screen.getByText('0x2..0x3')).toBeInTheDocument()
    fireEvent.keyDown(grid, { key: 'Delete' })
    expect(screen.getByText('字节数 4')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提交' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '取消' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('无损文本 (\\xNN)'))
    expect(screen.getByRole('textbox', { name: '无损文本' })).toHaveAttribute('readonly')
  })
})
