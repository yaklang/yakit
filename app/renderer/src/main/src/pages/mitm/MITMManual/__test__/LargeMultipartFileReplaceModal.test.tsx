import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitNotify } from '@/utils/notification'
import { LargeRequestFileReplaceModal } from '../LargeMultipartFileReplaceModal'
import type { LargeRequestReplacementMarker } from '../largeMultipartReplacement'

const invoke = vi.hoisted(() => vi.fn())
const openDialog = vi.hoisted(() => vi.fn())

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}))
vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: openDialog }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, options?: { path?: string; size?: string }) => {
      if (key === 'MITMManual.selected_replacement_file' && options) {
        return `已选文件：${options.path} (${options.size})`
      }
      if (key === 'MITMManual.selected_replacement_file_path' && options) return `已选文件：${options.path}`
      if (key === 'MITMManual.click_to_select_local_file') return '点击选择本地文件'
      if (key === 'MITMManual.confirm_replace') return '确认替换'
      return key
    },
  }),
}))

const marker: LargeRequestReplacementMarker = {
  kind: 'multipart',
  partIndex: 0,
  filename: 'old.exe',
  lineNumber: 1,
  lineLength: 4,
}

const renderModal = (onComplete = vi.fn()) => {
  render(<LargeRequestFileReplaceModal marker={marker} mode="fuzzer" onCancel={vi.fn()} onComplete={onComplete} />)
  return onComplete
}

describe('LargeRequestFileReplaceModal', () => {
  beforeEach(() => {
    invoke.mockReset()
    openDialog.mockReset()
    window.require = (() => ({ ipcRenderer: { invoke } })) as never
  })

  it('文件选择失败时提示错误，仍可重新选择', async () => {
    openDialog.mockRejectedValueOnce(new Error('dialog error'))
    renderModal()
    fireEvent.click(screen.getByText('点击选择本地文件'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'dialog error'))
    expect(screen.getByText('点击选择本地文件')).toBeInTheDocument()
  })

  it('上传失败时提示错误，不提交替换', async () => {
    openDialog.mockResolvedValue({ filePaths: ['test.bin'] })
    invoke.mockResolvedValueOnce({ size: 5 }).mockRejectedValueOnce(new Error('upload error'))
    const onComplete = renderModal()
    fireEvent.click(screen.getByText('点击选择本地文件'))
    await screen.findByText(/已选文件：test.bin/)
    fireEvent.click(screen.getByText('确认替换'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'upload error'))
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('选择文件后展示路径和大小', async () => {
    openDialog.mockResolvedValue({ filePaths: ['C:\\temp\\payload.bin'] })
    invoke.mockResolvedValue({ size: 512 * 1024 })
    renderModal()

    fireEvent.click(screen.getByText('点击选择本地文件'))
    expect(await screen.findByText('已选文件：C:\\temp\\payload.bin (512.0KB)')).toBeInTheDocument()
  })

  it('后一次选择返回前，丢弃先发出的文件大小', async () => {
    let resolveFirst: (value: { size: number }) => void = () => {}
    let resolveSecond: (value: { size: number }) => void = () => {}
    openDialog
      .mockResolvedValueOnce({ filePaths: ['C:\\temp\\first.bin'] })
      .mockResolvedValueOnce({ filePaths: ['C:\\temp\\second.bin'] })
    invoke
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )
    renderModal()

    fireEvent.click(screen.getByText('点击选择本地文件'))
    await screen.findByText('已选文件：C:\\temp\\first.bin')
    fireEvent.click(screen.getByText('已选文件：C:\\temp\\first.bin'))
    await screen.findByText('已选文件：C:\\temp\\second.bin')

    resolveSecond({ size: 2048 })
    expect(await screen.findByText('已选文件：C:\\temp\\second.bin (2.0KB)')).toBeInTheDocument()
    resolveFirst({ size: 100 })
    await waitFor(() => {
      expect(screen.queryByText('已选文件：C:\\temp\\second.bin (100B)')).not.toBeInTheDocument()
      expect(screen.getByText('已选文件：C:\\temp\\second.bin (2.0KB)')).toBeInTheDocument()
    })
  })

  it('拖拽带本地路径的文件后展示大小并按该路径确认替换', async () => {
    invoke.mockImplementation((channel: string) => {
      if (channel === 'UploadToTemporaryFile') {
        return Promise.resolve({ FileName: 'C:\\engine\\temp\\fuzztag-upload-2', Size: 2048 })
      }
      return Promise.resolve({})
    })
    const onComplete = renderModal()
    const file = new File([new Uint8Array(2048)], 'dropped.bin')
    Object.defineProperty(file, 'path', { value: 'C:\\temp\\dropped.bin' })
    const dropTarget = screen.getByText('点击选择本地文件').closest('[role="button"]')!

    fireEvent.drop(dropTarget, { dataTransfer: { files: [file] } })
    expect(await screen.findByText('已选文件：C:\\temp\\dropped.bin (2.0KB)')).toBeInTheDocument()
    expect(openDialog).not.toHaveBeenCalled()
    expect(invoke).not.toHaveBeenCalledWith('fetch-file-info-by-path', expect.anything())

    fireEvent.click(screen.getByText('确认替换'))
    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith({
        Filename: 'C:\\engine\\temp\\fuzztag-upload-2',
        Size: 2048,
        DisplayName: 'dropped.bin',
      }),
    )
    expect(invoke).toHaveBeenCalledWith('UploadToTemporaryFile', { FilePath: 'C:\\temp\\dropped.bin' })
  })

  it('拖拽没有本地路径的文件时忽略，不改变当前选择', () => {
    renderModal()
    const dropTarget = screen.getByText('点击选择本地文件').closest('[role="button"]')!

    fireEvent.drop(dropTarget, { dataTransfer: { files: [new File(['x'], 'x.bin')] } })
    expect(screen.getByText('点击选择本地文件')).toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('确认替换时带上本地文件名', async () => {
    openDialog.mockResolvedValue({ filePaths: ['C:\\temp\\payload.bin'] })
    invoke.mockImplementation((channel: string) => {
      if (channel === 'fetch-file-info-by-path') return Promise.resolve({ size: 1024 })
      if (channel === 'UploadToTemporaryFile') {
        return Promise.resolve({ FileName: 'C:\\engine\\temp\\fuzztag-upload-1', Size: 1024 })
      }
      return Promise.resolve({})
    })
    const onComplete = renderModal()

    fireEvent.click(screen.getByText('点击选择本地文件'))
    await screen.findByText('已选文件：C:\\temp\\payload.bin (1.0KB)')
    fireEvent.click(screen.getByText('确认替换'))

    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith({
        Filename: 'C:\\engine\\temp\\fuzztag-upload-1',
        Size: 1024,
        DisplayName: 'payload.bin',
      }),
    )
  })
})
