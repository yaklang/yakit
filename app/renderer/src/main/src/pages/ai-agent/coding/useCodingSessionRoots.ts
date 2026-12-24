import useAIAgentStore from '../useContext/useStore'
import { isChatSession } from '../utils/isChatSession'
import { isCodingAgent } from '../agentMode'

export const useCodingSessionRoots = () => {
  const { setting, activeChat, pendingChat } = useAIAgentStore()
  if (!isCodingAgent(setting) || (!isChatSession(activeChat) && !pendingChat)) return undefined
  return setting.CodingWorkspaceRoots
}
