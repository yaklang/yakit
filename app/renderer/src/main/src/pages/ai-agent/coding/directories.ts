import type { AIStartParams } from '@/pages/ai-re-act/hooks/grpcApi'
import { getPathBaseName } from '@/utils/str'

export interface CodingDirectory {
  path: string
  name: string
  kind?: 'worktree' | 'source'
}

// Browsing may include the original checkout. Never use this list for tool
// permissions, session startup or the project indices used by code review.
export function codingDirectories(setting: AIStartParams): CodingDirectory[] {
  const { CodingSourceRoots: sources = [], CodingWorkspaceRoots: roots = [] } = setting
  const primary = roots[0] || setting.CodingWorkingDirectory
  const worktree = setting.CodingWorktreeID && primary && primary !== sources[0] ? primary : undefined
  const result: CodingDirectory[] = []
  const add = (path: string, kind?: CodingDirectory['kind'], alias = path) => {
    if (!path || result.some((item) => item.path === path)) return
    result.push({ path, kind, name: getPathBaseName(alias.replace(/[\\/]+$/, '') || alias) })
  }
  if (worktree) add(worktree, 'worktree', sources[0] || worktree)
  if (primary) add(primary)
  if (worktree && sources[0]) add(sources[0], 'source')
  for (const path of [...roots, ...sources]) add(path)
  return result
}
