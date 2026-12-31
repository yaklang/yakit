import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemInfo } from '@/constants/hardware'

const mocks = vi.hoisted(() => {
  const invoke = vi.fn()
  window.require = (() => ({
    ipcRenderer: { invoke, on: vi.fn(), removeAllListeners: vi.fn() },
  })) as unknown as typeof window.require
  return {
    invoke,
    openFileDialog: vi.fn(),
    yakitFailed: vi.fn(),
    showByRightContext: vi.fn(),
  }
})

vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: mocks.openFileDialog }))
vi.mock('@/utils/notification', () => ({ failed: vi.fn(), info: vi.fn(), yakitFailed: mocks.yakitFailed }))
vi.mock('@/components/yakitUI/YakitMenu/showByRightContext', () => ({
  showByRightContext: mocks.showByRightContext,
}))
vi.mock('@/utils/kv', () => ({ setRemoteValue: vi.fn() }))
vi.mock('@/utils/randomUtil', () => ({ randomString: () => 'token' }))
vi.mock('@/utils/openWebsite', () => ({ openExternalWebsite: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', async () => {
  const { createInstance } = await import('i18next')
  const { default: cve } = await import('@/locales/zh/cve.json')
  const i18n = createInstance()
  await i18n.init({ lng: 'zh', resources: { zh: { cve } }, defaultNS: 'cve' })
  return { useI18nNamespaces: () => ({ t: i18n.t, i18n }) }
})
vi.mock('antd', () => ({ Divider: () => <span />, Progress: () => <span /> }))
vi.mock('ahooks', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    useDebounceEffect: () => {},
    useDebounceFn: (fn: (...args: any[]) => any) => ({ run: fn }),
  }
})
vi.mock('@/pages/cve/CVEViewer', () => ({
  defQueryCVERequest: {
    AccessVector: '',
    AccessComplexity: '',
    CWE: '',
    Year: '',
    Severity: '',
    Product: '',
    Keywords: '',
  },
}))
vi.mock('@/pages/cve/CVEInspect', () => ({ CVEInspect: () => null }))
vi.mock('@/components/ResizeBox', () => ({ ResizeBox: ({ firstNode }: any) => <div>{firstNode}</div> }))
vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({ TableVirtualResize: () => <div /> }))
vi.mock('@/components/YakitCombinationSearch/YakitCombinationSearch', () => ({ YakitCombinationSearch: () => null }))
vi.mock('@/components/yakitUI/YakitAutoComplete/YakitAutoComplete', () => ({
  YakitAutoComplete: () => null,
  defYakitAutoCompleteRef: {},
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({ YakitTag: ({ children }: any) => <span>{children}</span> }))
vi.mock('@/components/yakitUI/YakitSwitch/YakitSwitch', () => ({ YakitSwitch: () => null }))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({ YakitEmpty: ({ title }: any) => <div>{title}</div> }))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children, onClick, loading, disabled }: any) => (
    <button type="button" onClick={onClick} disabled={!!disabled || !!loading}>
      {children}
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({
  YakitHint: ({
    visible,
    title,
    content,
    okButtonText,
    cancelButtonText,
    okButtonProps,
    cancelButtonProps,
    onOk,
    onCancel,
  }: any) => {
    if (!visible) return null
    const loading = !!okButtonProps?.loading
    const hideCancel = cancelButtonProps?.style?.display === 'none'
    return (
      <div role="dialog" aria-label={title}>
        <div>{title}</div>
        {content}
        <button type="button" onClick={onCancel} disabled={hideCancel}>
          {cancelButtonText || '取消'}
        </button>
        <button type="button" onClick={onOk} disabled={loading || hideCancel}>
          {okButtonText || '确定'}
        </button>
      </div>
    )
  },
}))

import { CVETable } from '../CVETable'

const filter = {
  AccessVector: '',
  AccessComplexity: '',
  CWE: '',
  Year: '',
  Severity: '',
  Product: '',
  Keywords: '',
}

const renderTable = (available = false) =>
  render(<CVETable available={available} filter={filter} advancedQuery={true} setAdvancedQuery={vi.fn()} />)

const setImportImpl = (impl: (...args: any[]) => Promise<unknown> = () => Promise.resolve(undefined)) => {
  mocks.invoke.mockImplementation((channel: string, ...args: any[]) => {
    if (channel === 'QueryCVE') return new Promise(() => {})
    if (channel === 'ImportCVEDatabase') return impl(...args)
    return Promise.resolve(undefined)
  })
}

const pickOfflineFile = async (filePath: string) => {
  mocks.openFileDialog.mockResolvedValueOnce({ canceled: false, filePaths: [filePath] })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '离线更新' }))
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  mocks.openFileDialog.mockReset()
  mocks.yakitFailed.mockReset()
  mocks.showByRightContext.mockReset()
  setImportImpl()
  SystemInfo.mode = 'local'
})

afterEach(() => {
  cleanup()
  SystemInfo.mode = undefined
  mocks.invoke.mockReset()
})

describe('CVETable 离线更新', () => {
  it('blocks offline update in remote mode', async () => {
    SystemInfo.mode = 'remote'
    renderTable()
    fireEvent.click(screen.getByRole('button', { name: '离线更新' }))
    await waitFor(() =>
      expect(mocks.yakitFailed).toHaveBeenCalledWith('远程模式下不支持离线更新，请在引擎所在机器上操作'),
    )
    expect(mocks.openFileDialog).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not show hint when file dialog is canceled', async () => {
    renderTable()
    mocks.openFileDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '离线更新' }))
    })
    expect(mocks.openFileDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: ['openFile'],
        filters: [{ name: 'CVE 数据库', extensions: ['gzip', 'gz'] }],
      }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reports a file picker failure without starting an import', async () => {
    renderTable()
    mocks.openFileDialog.mockRejectedValueOnce(new Error('picker failed'))
    fireEvent.click(screen.getByRole('button', { name: '离线更新' }))
    await waitFor(() => expect(mocks.yakitFailed).toHaveBeenCalledWith('选择文件失败：Error: picker failed'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mocks.invoke).not.toHaveBeenCalledWith('ImportCVEDatabase', expect.anything())
  })

  it('shows selected file and closes hint on cancel', async () => {
    renderTable()
    const filePath = 'C:\\downloads\\default-cve.db.gzip'
    await pickOfflineFile(filePath)
    expect(await screen.findByText(filePath)).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'CVE 数据库离线更新' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('imports selected file and hides cancel while loading', async () => {
    let resolveImport: (() => void) | undefined
    setImportImpl(
      () =>
        new Promise<void>((resolve) => {
          resolveImport = resolve
        }),
    )
    renderTable()
    const filePath = 'C:\\downloads\\default-cve.db.gzip'
    await pickOfflineFile(filePath)
    await screen.findByText(filePath)
    fireEvent.click(screen.getByRole('button', { name: '导入并重启' }))
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('ImportCVEDatabase', filePath))
    expect(screen.getByRole('button', { name: '导入并重启' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '取消' })).toBeDisabled()
    await act(async () => {
      resolveImport?.()
    })
  })

  it('reports import error, closes hint and resets loading', async () => {
    setImportImpl(() => Promise.reject(new Error('bad database')))
    renderTable()
    const filePath = 'C:\\downloads\\default-cve.db.gzip'
    await pickOfflineFile(filePath)
    await screen.findByText(filePath)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '导入并重启' }))
    })
    expect(mocks.invoke).toHaveBeenCalledWith('ImportCVEDatabase', filePath)
    expect(mocks.yakitFailed).toHaveBeenCalledWith(expect.stringContaining('离线更新 CVE 数据库失败'))
    expect(mocks.yakitFailed.mock.calls[0][0]).toContain('bad database')
    expect(screen.queryByRole('dialog')).toBeNull()

    await pickOfflineFile(filePath)
    expect(await screen.findByRole('button', { name: '导入并重启' })).toBeEnabled()
  })

  it('exposes offline update in the database update menu when available', async () => {
    renderTable(true)
    fireEvent.click(screen.getByRole('button', { name: '数据库更新' }))
    expect(mocks.showByRightContext).toHaveBeenCalledTimes(1)
    const options = mocks.showByRightContext.mock.calls[0][0]
    expect(options.data[2].label).toBe('离线更新')
    expect(options.data.map((item: any) => item.key)).toEqual([
      'update-latest-data',
      'update-full-data',
      'update-offline',
    ])
    const filePath = 'C:\\downloads\\default-cve.db.gzip'
    mocks.openFileDialog.mockResolvedValueOnce({ canceled: false, filePaths: [filePath] })
    await act(async () => {
      options.onClick({ key: 'update-offline' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(await screen.findByText(filePath)).toBeInTheDocument()
    expect(mocks.openFileDialog).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining('default-cve.db.gzip') }),
    )
  })
})
