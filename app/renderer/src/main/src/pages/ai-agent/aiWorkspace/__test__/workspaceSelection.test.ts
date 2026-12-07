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

  it('只剩一个文件夹时不能移除', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a'] })
    await removeFromCurrentWorkspace('/tmp/a')
    expect(notify).toHaveBeenCalledWith('info', t('AIWorkspace.keepOneFolder'))
    expect(updateWorkspace).not.toHaveBeenCalled()
  })

  it('无法确认路径类型时不拦截也不删除', async () => {
    setCurrentWorkspace({ id: '11', name: '项目', directories: ['/tmp/a', '/tmp/file'] })
    invoke.mockRejectedValueOnce(new Error('ipc'))
    await removeFromCurrentWorkspace('/tmp/file')
    expect(updateWorkspace).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('error', t('AIWorkspace.checkDirectoryFailed'))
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
