import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n/i18n'

const { invoke, notify, updateWorkspace, openDialog } = vi.hoisted(() => {
  const invoke = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'fetch-file-is-dir-by-path') return true
    if (channel === 'fetch-path-contains-relation') {
      const { pathA, pathB } = payload as { pathA?: string; pathB?: string }
      return pathA === pathB ? 0 : 3
    }
    return undefined
  })
  Object.defineProperty(window, 'require', {
    configurable: true,
    value: () => ({ ipcRenderer: { invoke } }),
  })
  return {
    invoke,
    notify: vi.fn(),
    updateWorkspace: vi.fn().mockResolvedValue(undefined),
    openDialog: vi.fn(),
  }
})

vi.mock('@/utils/notification', () => ({ yakitNotify: notify }))
vi.mock('@/pages/ai-agent/grpc', () => ({ grpcUpdateAIWorkSpace: updateWorkspace }))
vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: openDialog }))

import { setCurrentWorkspace } from '../currentWorkspace'
import {
  addPathsToCurrentWorkspace,
  addToCurrentWorkspace,
  removeFromCurrentWorkspace,
  resetWorkspaceWriteQueue,
} from '../workspaceSelection'

const t = i18n.getFixedT(null, 'aiAgent')

describe('workspaceSelection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetWorkspaceWriteQueue()
    setCurrentWorkspace(undefined)
    updateWorkspace.mockResolvedValue(undefined)
  })

  it('没有当前工作空间时不写入', async () => {
    await addPathsToCurrentWorkspace([{ path: '/tmp/a', isFolder: true }])
    expect(notify).toHaveBeenCalledWith('info', t('AIWorkspace.selectFirst'))
    expect(updateWorkspace).not.toHaveBeenCalled()
  })

  it('新增路径会合并后整表写回，重复路径不重复添加', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a'] })
    await addPathsToCurrentWorkspace([
      { path: '/tmp/b', isFolder: true },
      { path: '/tmp/a', isFolder: true },
    ])
    expect(updateWorkspace).toHaveBeenCalledTimes(1)
    expect(updateWorkspace).toHaveBeenCalledWith({
      Id: 11,
      Name: '项目',
      Directories: ['/tmp/a', '/tmp/b'],
    })
  })

  it('最后一个目录可移除，保留工作区归属', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a'] })
    await removeFromCurrentWorkspace('/tmp/a')
    expect(updateWorkspace).toHaveBeenCalledWith({ Id: 11, Name: '项目', Directories: [] })
  })

  it('移除引用不依赖磁盘目录是否仍存在', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a', '/tmp/file'] })
    await removeFromCurrentWorkspace('/tmp/file')
    expect(updateWorkspace).toHaveBeenCalledWith({ Id: 11, Name: '项目', Directories: ['/tmp/a'] })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('追加父目录仍保留子目录和原主目录顺序', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/repo/app'] })
    await addPathsToCurrentWorkspace([{ path: '/repo', isFolder: true }])
    expect(updateWorkspace).toHaveBeenCalledWith({ Id: 11, Name: '项目', Directories: ['/repo/app', '/repo'] })
  })

  it('并发新增路径会排队，后一次基于最新目录写回', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a'] })
    await Promise.all([
      addPathsToCurrentWorkspace([{ path: '/tmp/b', isFolder: true }]),
      addPathsToCurrentWorkspace([{ path: '/tmp/c', isFolder: true }]),
    ])
    expect(updateWorkspace).toHaveBeenCalledTimes(2)
    expect(updateWorkspace.mock.calls[1][0].Directories).toEqual(['/tmp/a', '/tmp/b', '/tmp/c'])
  })

  it('写入失败时提示错误', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a'] })
    updateWorkspace.mockRejectedValueOnce(new Error('offline'))
    await addPathsToCurrentWorkspace([{ path: '/tmp/b', isFolder: true }])
    expect(notify).toHaveBeenCalledWith('error', t('AIWorkspace.updateFailed', { error: 'Error: offline' }))
  })

  it('多个文件夹时移除其中一个并写回', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a', '/tmp/b'] })
    await removeFromCurrentWorkspace('/tmp/a')
    expect(updateWorkspace).toHaveBeenCalledWith({
      Id: 11,
      Name: '项目',
      Directories: ['/tmp/b'],
    })
  })

  it('选择文件对话框使用已有文案', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a'] })
    openDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    await addToCurrentWorkspace(true)
    expect(openDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: t('AIWorkspace.selectFolder'),
        buttonLabel: t('AIWorkspace.selectFolder'),
      }),
    )
  })
})
