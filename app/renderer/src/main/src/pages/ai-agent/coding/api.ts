import { UNBOUND_WORKSPACE_ID } from '../aiWorkspace/defaultWorkspace'
import { toCodingWorkspace } from './binding'
import type { AISession } from '../type/aiChat'

export interface CodingWorkspace {
  ID: string
  Name: string
  RootPath: string
  RootPaths: string[]
}
export interface CodingWorktree {
  ID: string
  WorkspaceID: string
  OwnerSessionID: string
  Path: string
  WorkingDirectory: string
  SourceDirectory: string
  RepositoryRoot: string
  GitCommonDir: string
  BaseRef: string
  BaseCommit: string
  State: 'creating' | 'ready' | 'failed' | 'deleting' | 'unavailable'
  LastError: string
  SessionIDs: string[]
  Head: string
  Branch: string
  Detached: boolean
  Locked: boolean
  ChangeState?: 'clean' | 'dirty' | ''
  Prunable: boolean
  Bare: boolean
}
export interface CodingSession {
  SessionDeletedAt?: number | string
  SessionTitle?: string
  SessionID: string
  WorkspaceID: string
  WorktreeID: string
  WorkingDirectory: string
  SourceRoots: string[]
  WorkspaceRoots: string[]
}
const { ipcRenderer } = window.require('electron')
export const queryCodingWorkspaces = async () => {
  const { queryWorkspaceItems } = await import('../aiWorkspace/loadWorkspaceCatalog')
  const items = await queryWorkspaceItems()
  return { Data: items.filter((item) => item.id !== UNBOUND_WORKSPACE_ID).map(toCodingWorkspace) }
}

export const listCodingWorktrees = (WorkspaceID: string): Promise<{ Data: CodingWorktree[] }> =>
  ipcRenderer.invoke('ListAICodingWorktrees', { WorkspaceID })
export const getCodingWorktree = (tree: CodingWorktree): Promise<CodingWorktree> =>
  ipcRenderer.invoke('GetAICodingWorktree', { WorkspaceID: tree.WorkspaceID, WorktreeID: tree.ID })
export const deleteCodingWorktree = (tree: CodingWorktree): Promise<void> =>
  ipcRenderer.invoke('DeleteAICodingWorktree', {
    WorkspaceID: tree.WorkspaceID,
    WorktreeID: tree.ID,
    DiscardChanges: tree.ChangeState === 'dirty',
  })
export const listCodingSessions = (WorkspaceID: string): Promise<{ Data: CodingSession[] }> =>
  ipcRenderer.invoke('ListAICodingSessions', { WorkspaceID })
export const queryCodingSessionDetails = (sessionIDs: string[]): Promise<{ Data: AISession[] }> =>
  ipcRenderer.invoke('QueryAISession', {
    Pagination: { Page: 1, Limit: sessionIDs.length, OrderBy: 'last_used_at', Order: 'desc' },
    Filter: { SessionID: sessionIDs },
  })

export interface CodingBranch {
  Name: string
  Ref: string
  Commit: string
  Remote: boolean
}
export interface CodingBranches {
  Data: CodingBranch[]
  CurrentBranch: string
  CurrentCommit: string
  DefaultRef: string
  HasLocalChanges: boolean
}
export const listCodingBranches = (WorkspaceID: string): Promise<CodingBranches> =>
  ipcRenderer.invoke('ListAICodingBranches', { WorkspaceID })

export const openCodingDirectory = async (path: string): Promise<void> => {
  const error = await ipcRenderer.invoke('shell-open-abs-file', path)
  if (error) throw new Error(error)
}
