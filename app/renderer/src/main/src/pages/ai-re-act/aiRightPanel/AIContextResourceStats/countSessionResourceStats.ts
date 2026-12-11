import { AISkillLoadStateEnum, type AIAgentGrpcApi } from '../../hooks/grpcApi'

export type SessionResourceStatsSnapshot = {
  execution?: Partial<AIAgentGrpcApi.SessionSnapshot['execution']>
  capabilities?: AIAgentGrpcApi.CapabilityInventoryItem[]
  background_processes?: AIAgentGrpcApi.SessionSnapshot['background_processes']
  attached_resources?: AIAgentGrpcApi.SessionSnapshotAttachedResources
}

export type SessionResourceStats = {
  toolCallTotal: number
  toolCallSuccess: number
  toolCallFailed: number
  skills: number
  knowledgeBases: number
  files: number
  browsers: number
}

const isLoadedSkill = (item: AIAgentGrpcApi.CapabilityInventoryItem) => {
  if (item.type !== 'skill') return false
  const fromData = item.data?.skill_load_state
  if (typeof fromData === 'string' && fromData) return fromData === AISkillLoadStateEnum.Loaded
  return item.stage === AISkillLoadStateEnum.Loaded
}

export const countSessionResourceStats = (
  snapshot?: SessionResourceStatsSnapshot,
  loadedSkillTotal?: number,
): SessionResourceStats => {
  const execution = snapshot?.execution
  const attachedBrowsers = snapshot?.attached_resources?.browsers?.length ?? 0
  const processBrowsers = snapshot?.background_processes?.filter((item) => item.type === 'browser').length ?? 0
  return {
    toolCallTotal: execution?.tool_call_total ?? 0,
    toolCallSuccess: execution?.tool_call_success ?? 0,
    toolCallFailed: execution?.tool_call_failed ?? 0,
    skills: loadedSkillTotal ?? snapshot?.capabilities?.filter(isLoadedSkill).length ?? 0,
    knowledgeBases: snapshot?.attached_resources?.knowledge_bases?.length ?? 0,
    files: snapshot?.attached_resources?.files?.length ?? 0,
    browsers: attachedBrowsers + processBrowsers,
  }
}

export const hasSessionResourceStats = (stats: SessionResourceStats) =>
  stats.toolCallTotal > 0 || stats.skills > 0 || stats.knowledgeBases > 0 || stats.files > 0 || stats.browsers > 0
