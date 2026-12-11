import type { AIBrowserInstance } from '@/pages/ai-agent/browserInstances/browserInstanceStore'
import type { AIAgentGrpcApi } from '../../hooks/grpcApi'

export type SessionBrowserInspectSnapshot = {
  attached_resources?: AIAgentGrpcApi.SessionSnapshotAttachedResources
  background_processes?: AIAgentGrpcApi.SessionSnapshot['background_processes']
}

const fallbackInstance = (id: string, name?: string): AIBrowserInstance => ({
  id,
  installationId: '',
  name: name || id,
  client: '',
  clientVersion: '',
  origin: '',
  createdAt: 0,
  lastSeenAt: 0,
  online: false,
  running: false,
})

/** 已加载资源里的浏览器：用户挂载优先，再补 Agent 自启进程，按 device / process id 去重 */
export const pickSessionBrowserInstances = (
  snapshot?: SessionBrowserInspectSnapshot,
  liveInstances: AIBrowserInstance[] = [],
): AIBrowserInstance[] => {
  const liveById = new Map(liveInstances.map((instance) => [instance.id, instance]))
  const seen = new Set<string>()
  const rows: AIBrowserInstance[] = []
  const push = (id: string, name?: string) => {
    if (!id || seen.has(id)) return
    seen.add(id)
    rows.push(liveById.get(id) ?? fallbackInstance(id, name))
  }
  for (const item of snapshot?.attached_resources?.browsers ?? []) {
    push(item.device_id, item.name || item.browser_ref)
  }
  for (const item of snapshot?.background_processes ?? []) {
    if (item.type !== 'browser') continue
    push(item.process_id, item.process_name)
  }
  return rows
}
