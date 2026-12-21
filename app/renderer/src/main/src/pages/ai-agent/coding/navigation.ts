import emiter from '@/utils/eventBus/eventBus'
import { YakitRoute } from '@/enums/yakitRoute'
import { AIAgentSettingDefault, createWelcomeChat } from '../defaultConstant'
import { openAIAgentChatTab } from '../historyChat/HistoryChat'
import { applyAIAgentChatSettingSessionDefaults, loadAIAgentChatSetting } from '../utils/aiAgentChatSettingCache'
import cloneDeep from 'lodash/cloneDeep'
import { alignCurrentWorkspace } from '../aiWorkspace/alignCurrentWorkspace'
import { selectCodingWorkspace } from './binding'
import { isExperimentalCodingEnabled } from './experimentalCodingStore'
import type { CodingWorkspace, CodingWorktree } from './api'

export const openCodingWorktrees = () => {
  emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_Worktrees }))
}

export const openCodingProject = async (workspace: CodingWorkspace, worktree?: CodingWorktree) => {
  if (!isExperimentalCodingEnabled()) return
  const cached = await loadAIAgentChatSetting()
  if (!isExperimentalCodingEnabled()) return
  const setting = applyAIAgentChatSettingSessionDefaults(
    cached.status === 'success' ? cached.setting : cloneDeep(AIAgentSettingDefault),
  )
  const draft = {
    ...createWelcomeChat(),
    StartParams: {
      ...setting,
      ...selectCodingWorkspace(workspace, worktree),
    },
  }
  alignCurrentWorkspace(workspace.ID)
  openAIAgentChatTab(draft)
}
