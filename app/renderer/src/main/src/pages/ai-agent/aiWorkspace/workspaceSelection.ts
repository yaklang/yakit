import { useEffect, useState } from 'react'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { yakitNotify } from '@/utils/notification'
import i18n from '@/i18n/i18n'
import { grpcUpdateAIWorkSpace } from '@/pages/ai-agent/grpc'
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

export const appendWorkspaceDirectories = (directories: string[], incoming: string[]) => [
  ...new Set([...directories, ...incoming]),
]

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
  if (!current || current.id === '0') {
    yakitNotify('info', t('AIWorkspace.selectFirst'))
    return
  }
  await enqueueWorkspaceWrite(current.id, async () => {
    const latest = getCurrentWorkspace()
    if (!latest || latest.id !== current.id) return
    const directories = appendWorkspaceDirectories(
      latest.directories,
      incoming.map((item) => item.path),
    )
    await writeDirectories(latest.id, directories)
  })
}

export const addToCurrentWorkspace = async (isFolder: boolean) => {
  const current = getCurrentWorkspace()
  if (!current || current.id === '0') {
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

export const removeFromCurrentWorkspace = async (path: string) => {
  const current = getCurrentWorkspace()
  if (!current || !current.directories.includes(path)) return
  await enqueueWorkspaceWrite(current.id, async () => {
    const latest = getCurrentWorkspace()
    if (!latest || latest.id !== current.id || !latest.directories.includes(path)) return
    await writeDirectories(
      latest.id,
      latest.directories.filter((item) => item !== path),
    )
  })
}

export const useWorkspaceDirectories = (snapshot?: string[]) => {
  const current = useCurrentWorkspace()
  const directories = snapshot ?? current?.directories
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
