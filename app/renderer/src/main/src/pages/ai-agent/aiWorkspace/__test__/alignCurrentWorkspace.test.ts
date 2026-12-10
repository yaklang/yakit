import { beforeEach, describe, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import { alignCurrentWorkspace } from '../alignCurrentWorkspace'
import { getCurrentWorkspace, setCurrentWorkspace, setWorkspaceNames } from '../currentWorkspace'
import { publishWorkspaceCatalog } from '../loadWorkspaceCatalog'
import { openAIAgentChatTab } from '../../historyChat/HistoryChat'
import type { AISession } from '../../type/aiChat'

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(async () => '1'),
  setRemoteValue: vi.fn(),
}))

const catalog = [
  { id: '1', name: 'default', directories: ['/a'], folderCount: 1 },
  { id: '2', name: 'space-b', directories: ['/b'], folderCount: 1 },
]

beforeEach(() => {
  setWorkspaceNames([])
  setCurrentWorkspace(undefined)
  alignCurrentWorkspace(undefined)
  setCurrentWorkspace(undefined)
})

describe('alignCurrentWorkspace', () => {
  it('目录未到时先挂起，发布名单后切到会话所属空间', async () => {
    alignCurrentWorkspace(2)
    expect(getCurrentWorkspace()).toBeUndefined()
    await publishWorkspaceCatalog(catalog)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/b'] })
  })

  it('已有名单时直接切换', () => {
    setWorkspaceNames(catalog)
    setCurrentWorkspace({ id: '1', name: 'default', directories: ['/a'] })
    alignCurrentWorkspace(2)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/b'] })
  })

  it('打开未绑定会话清除先前的工作区目录，即使名单尚未加载', () => {
    setCurrentWorkspace({ id: '2', name: 'space-b', directories: ['/b'] })
    alignCurrentWorkspace(undefined)
    expect(getCurrentWorkspace()).toMatchObject({ id: '0', directories: [] })
  })

  it('本地清空目录后切走再切回，不恢复目录缓存中的旧路径', () => {
    setWorkspaceNames(catalog)
    setCurrentWorkspace({ id: '2', name: 'space-b', directories: [] })
    alignCurrentWorkspace(1)
    alignCurrentWorkspace(2)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: [] })
  })

  it('打开已有会话会同步工作空间，草稿不会', () => {
    setWorkspaceNames(catalog)
    setCurrentWorkspace({ id: '1', name: 'default', directories: ['/a'] })
    const emit = vi.spyOn(emiter, 'emit')
    openAIAgentChatTab({ SessionID: 'chat-b', WorkSpaceId: 2 } as AISession)
    expect(getCurrentWorkspace()?.id).toBe('2')
    expect(emit).toHaveBeenCalledWith('openPage', expect.any(String))
    setCurrentWorkspace({ id: '1', name: 'default', directories: ['/a'] })
    openAIAgentChatTab({ SessionID: 'draft', isDraftSession: true, WorkSpaceId: 2 } as AISession)
    expect(getCurrentWorkspace()?.id).toBe('1')
    emit.mockRestore()
  })
})
