import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import { YakitRoute } from '@/enums/yakitRoute'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { AIAgentSettingDefault } from '../../defaultConstant'
import { openCodingProject, openCodingWorktrees } from '../navigation'

const mocks = vi.hoisted(() => ({ ensure: vi.fn(), update: vi.fn(), openChat: vi.fn() }))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: { ensureSession: mocks.ensure, updateSessionConfig: mocks.update },
}))
vi.mock('../../historyChat/HistoryChat', () => ({ openAIAgentChatTab: mocks.openChat }))
vi.mock('../experimentalCodingStore', () => ({ isExperimentalCodingEnabled: () => true }))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(), setRemoteValue: vi.fn() }))
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getRemoteValue).mockReset().mockResolvedValue('')
})

const workspace = {
  ID: 'workspace',
  Name: 'App',
  RootPath: '/front',
  RootPaths: ['/front', '/back'],
  IsGit: true,
}

describe('coding navigation', () => {
  it('opens the standalone page through the parameterless menu dispatcher', () => {
    const open = vi.fn()
    emiter.on('menuOpenPage', open)
    try {
      openCodingWorktrees()
      expect(open).toHaveBeenCalledWith(JSON.stringify({ route: YakitRoute.AI_Worktrees }))
    } finally {
      emiter.off('menuOpenPage', open)
    }
  })

  it('carries the workspace binding in the draft route without creating a worktree', async () => {
    await openCodingProject(workspace)
    const draft = mocks.openChat.mock.calls[0][0]
    expect(draft.isDraftSession).toBe(true)
    expect(draft.StartParams).toMatchObject({
      AgentMode: 'coding',
      CodingWorkspaceID: 'workspace',
      CodingWorkingDirectory: '/front',
      CodingWorkspaceRoots: ['/front', '/back'],
      CodingCreateWorktree: false,
      CodingWorktreeID: '',
    })
    expect(mocks.ensure).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it.each(['yolo', 'ai', 'manual'])(
    'inherits saved %s preferences while resetting session-only settings',
    async (policy) => {
      vi.mocked(getRemoteValue).mockResolvedValue(
        JSON.stringify({
          ReviewPolicy: policy,
          AIReviewRiskControlScore: 0.8,
          DisableMemoryTriage: true,
          RuntimeContextSizeLimit: 300,
          EnablePlan: true,
          SyncPerceptionTrigger: true,
          SingleModelMode: true,
          Strategy: { EnableMultiAgent: true, EnableGoalMode: true, MaxSubAgents: 4 },
          AgentMode: 'security',
          CodingWorkspaceID: 'old-project',
          CodingWorkingDirectory: '/old-checkout',
          CodingWorkspaceRoots: ['/old-checkout'],
          CodingSourceRoots: ['/old-source'],
          CodingWorktreeID: 'old-worktree',
          CodingCreateWorktree: true,
          CodingWorktreeBaseRef: 'old-branch',
        }),
      )

      await openCodingProject(workspace)

      expect(getRemoteValue).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
      expect(mocks.openChat.mock.calls[0][0].StartParams).toMatchObject({
        ReviewPolicy: policy,
        AIReviewRiskControlScore: 0.8,
        DisableMemoryTriage: true,
        EnablePlan: false,
        SyncPerceptionTrigger: false,
        SingleModelMode: false,
        Strategy: { EnableMultiAgent: false, EnableGoalMode: false, MaxSubAgents: 4 },
        AgentMode: 'coding',
        CodingWorkspaceID: workspace.ID,
        CodingWorkingDirectory: '/front',
        CodingWorkspaceRoots: ['/front', '/back'],
        CodingSourceRoots: ['/front', '/back'],
        CodingWorktreeID: '',
        CodingCreateWorktree: false,
        CodingWorktreeBaseRef: '',
      })
      expect(mocks.openChat.mock.calls[0][0].StartParams).not.toHaveProperty('RuntimeContextSizeLimit')
      expect(setRemoteValue).not.toHaveBeenCalled()
    },
  )

  it.each(['empty', 'invalid', 'error'])('uses default preferences when the cache is %s', async (state) => {
    if (state === 'invalid') vi.mocked(getRemoteValue).mockResolvedValue('invalid-json')
    if (state === 'error') vi.mocked(getRemoteValue).mockRejectedValue(new Error('read failed'))

    await openCodingProject(workspace)

    expect(mocks.openChat).toHaveBeenCalledOnce()
    expect(mocks.openChat.mock.calls[0][0].StartParams).toMatchObject({
      ReviewPolicy: AIAgentSettingDefault.ReviewPolicy,
      AgentMode: 'coding',
      CodingWorkspaceID: workspace.ID,
    })
  })

  it('inherits YOLO when opening an existing worktree and preserves the selected checkout', async () => {
    vi.mocked(getRemoteValue).mockResolvedValue(JSON.stringify({ ReviewPolicy: 'yolo' }))

    await openCodingProject(workspace, {
      ID: 'checkout',
      WorkspaceID: workspace.ID,
      OwnerSessionID: 'previous-session',
      Path: '/trees/front',
      WorkingDirectory: '/trees/front/app',
      SourceDirectory: '/front/app',
      RepositoryRoot: '/front',
      GitCommonDir: '/front/.git',
      BaseRef: 'origin/main',
      BaseCommit: 'abc123',
      State: 'ready',
      LastError: '',
      SessionIDs: ['previous-session'],
      Head: 'abc123',
      Branch: '',
      Detached: true,
      Locked: false,
      Prunable: false,
      Bare: false,
    })

    expect(mocks.openChat.mock.calls[0][0].StartParams).toMatchObject({
      ReviewPolicy: 'yolo',
      AgentMode: 'coding',
      CodingWorkspaceID: workspace.ID,
      CodingWorktreeID: 'checkout',
      CodingWorkingDirectory: '/trees/front/app',
      CodingSourceRoots: ['/front/app', '/back'],
      CodingWorkspaceRoots: ['/trees/front/app', '/back'],
      CodingCreateWorktree: false,
    })
  })
})
