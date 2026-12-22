import { createContext, useEffect, useMemo, useState } from 'react'
import { ArrowUpRightOutlined, FolderOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import type { YakitMenuItemProps } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'
import type { AIStartParams } from '@/pages/ai-re-act/hooks/grpcApi'
import { isCodingAgent } from '../agentMode'
import type { AISession } from '../type/aiChat'
import { isChatSession } from '../utils/isChatSession'
import { listCodingSessions } from './api'
import { codingSessionBinding } from './binding'
import { codingDirectories, type CodingDirectory } from './directories'

interface OpenTarget {
  id: string
  name: string
  icon?: string
}
type Directory = CodingDirectory & { tag?: string }

const { ipcRenderer } = window.require('electron')

export function useDirectoryMenu(setting: AIStartParams | undefined, enabled: boolean) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [targets, setTargets] = useState<OpenTarget[]>([])
  useEffect(() => {
    if (!enabled) return
    let disposed = false
    Promise.resolve(ipcRenderer.invoke('list-coding-directory-targets'))
      .then((items: OpenTarget[]) => {
        if (!disposed) setTargets(items || [])
      })
      .catch(() => {
        if (!disposed) setTargets([])
      })
    return () => {
      disposed = true
    }
  }, [enabled])
  const directories = useMemo(() => setting && codingDirectories(setting), [setting])
  const paths = useMemo(() => directories?.map((item) => item.path), [directories])
  const entries = directories?.map(
    (entry): Directory => ({
      ...entry,
      tag: entry.kind ? t('CodingAgent.directory.' + entry.kind) : undefined,
    }),
  )
  const find = (path: string) => entries?.find((item) => item.path === path)
  const label = (entry: Directory) => (entry.tag ? entry.name + ' · ' + entry.tag : entry.name)
  const applications = (index: number) =>
    targets.map(({ id, name, icon }) => ({
      key: 'open-directory:' + index + ':' + id,
      label: name,
      itemIcon: icon ? <img src={icon} width={16} height={16} alt="" /> : <ArrowUpRightOutlined size={16} />,
    }))
  const item = (path?: string): YakitMenuItemProps | undefined => {
    if (!enabled || !targets.length || (!path && !entries?.length)) return
    return {
      key: 'open-directory',
      label: t('CodingAgent.directory.openWith'),
      itemIcon: <ArrowUpRightOutlined size={16} />,
      children: path
        ? applications(0)
        : entries!.map((entry, index) => ({
            key: 'folder:' + index,
            label: <span title={entry.path}>{label(entry)}</span>,
            itemIcon: <FolderOutlined size={16} />,
            children: applications(index),
          })),
    }
  }
  const open = (key: string, path?: string) => {
    if (!key.startsWith('open-directory:')) return false
    const [, index, id] = key.split(':')
    const directory = path || entries?.[Number(index)]?.path
    if (directory)
      void ipcRenderer.invoke('open-coding-directory', id, directory).catch((error: unknown) => {
        yakitNotify('error', t('CodingAgent.directory.openFailed') + ' ' + String(error))
      })
    return true
  }
  const pathLabel = (path: string) => {
    const directory = find(path)
    return directory && label(directory)
  }
  return { item, open, paths, find, pathLabel }
}

export const CodingDirectoryContext = createContext<ReturnType<typeof useDirectoryMenu> | undefined>(undefined)

export function useSessionDirectoryMenu(source?: AISession) {
  const session = isChatSession(source) && isCodingAgent(source.StartParams) ? source : undefined
  const params = session?.StartParams
  const [resolved, setResolved] = useState<{ id: string; setting: AIStartParams }>()
  const workspaceID = params?.CodingWorkspaceID || String(session?.WorkSpaceId || '')
  const id = session?.SessionID
  // Newly listed chats may still carry the original start request, before the
  // engine resolved its checkout. Never substitute the currently focused tab.
  const needsBinding =
    !!id &&
    !!workspaceID &&
    (!params?.CodingWorkspaceRoots?.length || (params.CodingCreateWorktree && !params.CodingWorktreeID))
  useEffect(() => {
    if (!needsBinding || !id) return
    let disposed = false
    listCodingSessions(workspaceID)
      .then(({ Data }) => {
        const binding = Data?.find((item) => item.SessionID === id)
        if (binding && !disposed) setResolved({ id, setting: codingSessionBinding(binding) })
      })
      .catch(() => {})
    return () => {
      disposed = true
    }
  }, [id, workspaceID, needsBinding])
  return useDirectoryMenu(needsBinding && resolved?.id === id ? resolved?.setting : params, !!session)
}
