import type { AIAgentGrpcApi } from '../../hooks/grpcApi'
import { AIChatQSDataTypeEnum, type AIChatQSData } from '../../hooks/aiRender'
import type { AIRightPanelPaneKey } from '../type'

export type ResourceInspectPaneKey = 'tool-calls' | 'knowledge-bases' | 'mention-files'

export type ResourceInspectRow = {
  key: string
  name: string
  description?: string
  extra?: string | number
  status?: string
  startAt?: number
}

export type ToolCallInspectFilter = 'success' | 'failed'

export const isFailedToolCallStatus = (status?: string) => status === 'failed' || status === 'user_cancelled'

export const filterToolCallInspectRows = (rows: ResourceInspectRow[], filter: ToolCallInspectFilter) =>
  rows.filter((row) => (filter === 'failed' ? isFailedToolCallStatus(row.status) : !isFailedToolCallStatus(row.status)))

export const pickToolCallInspectRows = (contents?: Iterable<AIChatQSData>): ResourceInspectRow[] => {
  const rows: ResourceInspectRow[] = []
  if (!contents) return rows
  for (const item of contents) {
    if (item.type !== AIChatQSDataTypeEnum.TOOL_RESULT) continue
    const data = item.data
    const verbose = data.verboseName?.Zh || data.verboseName?.En
    rows.push({
      key: item.id,
      name: verbose || data.toolName,
      description: data.toolDescription || data.tool.summary || data.tool.execError,
      status: data.tool.status,
      startAt: data.startTimeMS || data.startTime,
    })
  }
  rows.sort((a, b) => (a.startAt ?? 0) - (b.startAt ?? 0))
  return rows
}

export const pickSnapshotResourceData = (
  pane: ResourceInspectPaneKey,
  snapshot?: AIAgentGrpcApi.SessionSnapshot,
): ResourceInspectRow[] => {
  const execution = snapshot?.execution
  const attached = snapshot?.attached_resources
  if (pane === 'tool-calls') return []
  if (pane === 'knowledge-bases') {
    const rows = (attached?.knowledge_bases ?? []).map((item, index) => ({
      key: item.name || `kb-${index}`,
      name: item.name || item.selection || '—',
      description: item.note,
      extra: item.selection,
    }))
    const perception = snapshot?.perception?.knowledge
    if (perception?.query || perception?.content) {
      rows.push({
        key: 'perception-knowledge',
        name: perception.query || '—',
        description: perception.content,
        extra: (perception.knowledge_bases ?? []).join(', '),
      })
    }
    return rows
  }
  const files = (attached?.files ?? []).map((item) => ({
    key: `file:${item.path}`,
    name: item.path,
    description: item.kind,
    extra: item.size,
  }))
  const seen = new Set(files.map((item) => item.name))
  const operations = (execution?.file_operations ?? [])
    .filter((item) => !seen.has(item.path))
    .map((item) => ({
      key: `op:${item.path}`,
      name: item.path,
      description: item.last_action,
      extra: item.read_count || item.write_count ? `${item.read_count ?? 0}/${item.write_count ?? 0}` : undefined,
    }))
  return [...files, ...operations]
}

export const isResourceInspectPane = (pane: AIRightPanelPaneKey): pane is ResourceInspectPaneKey =>
  pane === 'tool-calls' || pane === 'knowledge-bases' || pane === 'mention-files'
