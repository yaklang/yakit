import { useEffect, useState } from 'react'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { yakitNotify } from '@/utils/notification'
import i18n from '@/i18n/i18n'
import { grpcUpdateAIWorkSpace } from '@/pages/ai-agent/grpc'
import { mergeOnePath, onFileNotify } from '../components/aiFileSystemList/utils'
import type { HistoryItem } from '../components/aiFileSystemList/type'
import { getCurrentWorkspace, setCurrentWorkspace, useCurrentWorkspace } from './currentWorkspace'

export {
  getCurrentWorkspace,
  setCurrentWorkspace,
  setWorkspaceNames,
  subscribeCurrentWorkspace,
  useCurrentWorkspace,
  useWorkspaceNames,
} from './currentWorkspace'
export type { CurrentWorkspace } from './currentWorkspace'

const t = i18n.getFixedT(null, 'aiAgent')

const sameDirectories = (prev: string[], next: string[]) =>
  prev.length === next.length && prev.every((path, index) => path === next[index])

const mergeDirectories = async (directories: string[], incoming: HistoryItem[]) => {
  let current = directories.map((path) => ({ path, isFolder: true }))
  for (const item of incoming) {
    await onFileNotify({
      uniquePaths: current,
      incoming: item,
      label: item.isFolder ? t('AIWorkspace.directory') : t('AIWorkspace.file'),
      path: item.path,
    })
    current = await mergeOnePath(current, item)
  }
  return current.map((item) => item.path)
}

const workspaceWriteQueues = new Map<string, Promise<void>>()

export const resetWorkspaceWriteQueue = () => {
  workspaceWriteQueues.clear()
}

const enqueueWorkspaceWrite = async (workspaceId: string, task: () => Promise<void>) => {
  const previous = workspaceWriteQueues.get(workspaceId) ?? Promise.resolve()
  const next = previous.then(task, task)
  workspaceWriteQueues.set(
    workspaceId,
    next.then(
      () => undefined,
      () => undefined,
    ),
  )
  try {
    await next
  } catch (error) {
    yakitNotify('error', t('AIWorkspace.updateFailed', { error: String(error) }))
  }
}

const writeDirectories = async (workspaceId: string, directories: string[]) => {
  const latest = getCurrentWorkspace()
  if (!latest || latest.id !== workspaceId) return
  if (sameDirectories(latest.directories, directories)) return
  await grpcUpdateAIWorkSpace({ Id: Number(latest.id), Name: latest.name, Directories: directories })
  const fresh = getCurrentWorkspace()
  if (fresh?.id === workspaceId) setCurrentWorkspace({ ...fresh, directories })
}

export const addPathsToCurrentWorkspace = async (incoming: HistoryItem[]) => {
  if (!incoming.length) return
  const current = getCurrentWorkspace()
  if (!current) {
    yakitNotify('info', t('AIWorkspace.selectFirst'))
    return
  }
  await enqueueWorkspaceWrite(current.id, async () => {
    const latest = getCurrentWorkspace()
    if (!latest || latest.id !== current.id) return
    const directories = await mergeDirectories(latest.directories, incoming)
    await writeDirectories(latest.id, directories)
  })
}

export const addToCurrentWorkspace = async (isFolder: boolean) => {
  const current = getCurrentWorkspace()
  if (!current) {
    yakitNotify('info', t('AIWorkspace.selectFirst'))
    return
  }
  const { canceled, filePaths } = await handleOpenFileSystemDialog({
    title: isFolder ? t('AIWorkspace.selectFolder') : t('AIWorkspace.selectFile'),
    buttonLabel: isFolder ? t('AIWorkspace.selectFolder') : t('AIWorkspace.selectFile'),
    properties: [isFolder ? 'openDirectory' : 'openFile', 'multiSelections'],
  })
  if (canceled || !filePaths.length) return
  await addPathsToCurrentWorkspace(filePaths.map((path) => ({ path, isFolder })))
}

const isDirectoryPath = async (path: string): Promise<boolean | undefined> => {
  try {
    const { ipcRenderer } = window.require('electron')
    return Boolean(await ipcRenderer.invoke('fetch-file-is-dir-by-path', path))
  } catch {
    return undefined
  }
}

export const removeFromCurrentWorkspace = async (path: string) => {
  const current = getCurrentWorkspace()
  if (!current || !current.directories.includes(path)) return
  await enqueueWorkspaceWrite(current.id, async () => {
    const latest = getCurrentWorkspace()
    if (!latest || latest.id !== current.id || !latest.directories.includes(path)) return
    const targetIsDirectory = await isDirectoryPath(path)
    if (targetIsDirectory === undefined) {
      yakitNotify('error', t('AIWorkspace.checkDirectoryFailed'))
      return
    }
    if (targetIsDirectory) {
      const folderFlags = await Promise.all(latest.directories.map((item) => isDirectoryPath(item)))
      if (folderFlags.some((flag) => flag === undefined)) {
        yakitNotify('error', t('AIWorkspace.checkDirectoryFailed'))
        return
      }
      const folderCount = folderFlags.filter(Boolean).length
      if (folderCount <= 1) {
        yakitNotify('info', t('AIWorkspace.keepOneFolder'))
        return
      }
    }
    await writeDirectories(
      latest.id,
      latest.directories.filter((item) => item !== path),
    )
  })
}

export const useWorkspaceDirectories = () => {
  const current = useCurrentWorkspace()
  const directories = current?.directories
  const [items, setItems] = useState<HistoryItem[]>([])

  useEffect(() => {
    const paths = directories ?? []
    if (!paths.length) {
      setItems([])
      return
    }
    let cancelled = false
    const run = async () => {
      const next: HistoryItem[] = []
      for (const path of paths) {
        let isFolder = true
        try {
          const { ipcRenderer } = window.require('electron')
          isFolder = Boolean(await ipcRenderer.invoke('fetch-file-is-dir-by-path', path))
        } catch {}
        next.push({ path, isFolder })
      }
      if (!cancelled) setItems(next)
    }
    run()
    return () => {
      cancelled = true
    }
  }, [directories])

  return items
}
