import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  openDialog: vi.fn(),
  fetchFileInfoByPath: vi.fn(),
  fetchFileContent: vi.fn(),
  failed: vi.fn(),
  yakitNotify: vi.fn(),
}))

vi.mock('@/utils/fileSystemDialog', () => ({
  handleOpenFileSystemDialog: mocks.openDialog,
}))

vi.mock('@/services/electronBridge', () => ({
  yakitFileSystem: {
    fetchFileInfoByPath: mocks.fetchFileInfoByPath,
    fetchFileContent: mocks.fetchFileContent,
  },
}))

vi.mock('@/utils/notification', () => ({
  failed: mocks.failed,
  yakitNotify: mocks.yakitNotify,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh' },
  }),
}))

import { YakitDragger, YakitDraggerContent } from '../YakitForm'

const selectFile = () => {
  const trigger = screen.getByText((content) => content.includes('YakitDraggerContent.click_here'), {
    selector: 'span',
  })
  fireEvent.click(trigger)
}

describe('YakitDraggerContent file bridge', () => {
  beforeEach(() => {
    mocks.openDialog.mockReset().mockResolvedValue({ filePaths: ['C:\\test.txt'] })
    mocks.fetchFileInfoByPath.mockReset().mockResolvedValue({ size: 1024 })
    mocks.fetchFileContent.mockReset().mockResolvedValue('file-content')
    mocks.failed.mockReset()
    mocks.yakitNotify.mockReset()
  })

  it('读取文件信息后按路径读取内容并回传', async () => {
    const onChange = vi.fn()
    render(<YakitDraggerContent value="" onChange={onChange} />)

    selectFile()

    await waitFor(() => expect(mocks.fetchFileInfoByPath).toHaveBeenCalledWith('C:\\test.txt'))
    await waitFor(() => expect(mocks.fetchFileContent).toHaveBeenCalledWith('C:\\test.txt'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('file-content'))
  })

  it('文件内容读取失败时提示错误且不回传内容', async () => {
    const onChange = vi.fn()
    mocks.fetchFileContent.mockRejectedValue(new Error('read failed'))
    render(<YakitDraggerContent value="" onChange={onChange} />)

    selectFile()

    await waitFor(() =>
      expect(mocks.failed).toHaveBeenCalledWith(expect.stringContaining('YakitDraggerContent.data_fetch_failed')),
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('文件信息读取失败时提示错误且不继续读取内容', async () => {
    const onChange = vi.fn()
    mocks.fetchFileInfoByPath.mockRejectedValue(new Error('stat failed'))
    render(<YakitDraggerContent value="" onChange={onChange} />)

    selectFile()

    await waitFor(() =>
      expect(mocks.yakitNotify).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('YakitDraggerContent.file_read_error'),
      ),
    )
    expect(mocks.fetchFileContent).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('YakitDragger file bridge', () => {
  beforeEach(() => {
    mocks.fetchFileContent.mockReset().mockResolvedValue('file-content')
    mocks.failed.mockReset()
  })

  const enterPath = (path: string) => {
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: path } })
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' })
  }

  it.each(['file', 'folder', 'all'] as const)('拖入普通文本不拦截事件，也不清空路径（%s）', (selectType) => {
    const onChange = vi.fn()
    const onDrop = vi.fn()
    render(
      <div onDrop={onDrop}>
        <YakitDragger selectType={selectType} value="/tmp/old" onChange={onChange} />
      </div>,
    )
    const input = screen.getByRole('textbox')
    const dataTransfer = { types: ['text/plain'], files: [] }
    expect(fireEvent.dragOver(input, { dataTransfer })).toBe(true)
    expect(fireEvent.drop(input, { dataTransfer })).toBe(true)
    expect(onDrop).toHaveBeenCalledOnce()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('缺少拖拽类型时不拦截事件', () => {
    render(<YakitDragger />)
    const input = screen.getByRole('textbox')
    expect(fireEvent.dragOver(input, { dataTransfer: {} })).toBe(true)
    expect(fireEvent.drop(input)).toBe(true)
  })

  it.each(['file', 'folder', 'all'] as const)('只在启用时允许拖入文件系统路径（%s）', (selectType) => {
    const onChange = vi.fn()
    const { rerender } = render(<YakitDragger selectType={selectType} onChange={onChange} />)
    const input = screen.getByRole('textbox')
    const dataTransfer = { types: ['Files'], files: [{ path: selectType === 'folder' ? '/tmp/dir' : '/tmp/a.txt' }] }
    expect(fireEvent.dragOver(input, { dataTransfer })).toBe(false)

    rerender(<YakitDragger selectType={selectType} onChange={onChange} disabled />)
    expect(fireEvent.dragOver(input, { dataTransfer })).toBe(true)
    fireEvent.drop(input, { dataTransfer })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('受控路径更新后立即回车读取新文件，清空后失焦不回填旧路径', () => {
    const onChange = vi.fn()
    const setContent = vi.fn()
    const field = (value: string) => <YakitDragger value={value} onChange={onChange} setContent={setContent} />
    const { rerender } = render(field('/tmp/a.txt'))
    const input = screen.getByRole('textbox')
    rerender(field('/tmp/b.txt'))
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' })
    expect(mocks.fetchFileContent).toHaveBeenCalledWith('/tmp/b.txt')
    rerender(field(''))
    fireEvent.blur(input)
    expect(input).toHaveValue('')
    expect(onChange.mock.calls).toEqual([['/tmp/b.txt']])
  })

  it('手动输入路径后读取内容并按路径回传', async () => {
    const setContent = vi.fn()
    render(<YakitDragger selectType="file" setContent={setContent} />)

    enterPath('C:\\form.txt')

    await waitFor(() => expect(mocks.fetchFileContent).toHaveBeenCalledWith('C:\\form.txt'))
    await waitFor(() => expect(setContent).toHaveBeenCalledWith('file-content'))
  })

  it('手动输入路径读取失败时提示错误', async () => {
    const setContent = vi.fn()
    mocks.fetchFileContent.mockRejectedValue(new Error('read failed'))
    render(<YakitDragger selectType="file" setContent={setContent} />)

    enterPath('C:\\form.txt')

    await waitFor(() =>
      expect(mocks.failed).toHaveBeenCalledWith(expect.stringContaining('YakitNotification.dataFetchFailed')),
    )
    expect(setContent).toHaveBeenCalledWith('')
  })
})
