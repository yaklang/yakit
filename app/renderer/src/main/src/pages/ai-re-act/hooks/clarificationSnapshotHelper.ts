import cloneDeep from 'lodash/cloneDeep'
import isEqual from 'lodash/isEqual'
import { v4 as uuidv4 } from 'uuid'
import type { QuestionRequest } from '../interactive-ui/types'
import { questionSummaryLines } from '../interactive-ui/utils'
import type { ClarificationCardData, PlanItemDetailsData } from './aiRender'
import { DefaultClarificationCardData, DefaultPlanItemDetailsData } from './defaultConstant'
import type { AIAgentGrpcApi } from './grpcApi'

export function classifyClarificationStatus(
  state?: string,
  resolution?: string,
): AIAgentGrpcApi.ClarificationCanonicalStatus {
  const normalizedState = (state || '').trim()
  const normalizedResolution = (resolution || '').trim()
  switch (normalizedState) {
    case 'submitted':
      return 'submitted'
    case 'skipped':
      return 'skipped'
    case 'cancelled':
      return normalizedResolution === 'resolved' ? 'resolved' : 'cancelled'
    case 'expired':
      return normalizedResolution === 'resolved' ? 'resolved' : 'expired'
    default:
      if (normalizedResolution === 'deferred') return 'deferred'
      if (normalizedResolution === 'resolved') return 'resolved'
      return 'pending'
  }
}

export function computeClarificationStats(
  items: readonly AIAgentGrpcApi.SessionSnapshotClarificationItem[],
): AIAgentGrpcApi.SessionSnapshotClarificationStats {
  const stats: AIAgentGrpcApi.SessionSnapshotClarificationStats = {
    ...DefaultClarificationCardData.stats,
  }
  for (const item of items) {
    stats.total += 1
    const status = classifyClarificationStatus(item.state, item.resolution)
    stats[status] += 1
  }
  return stats
}

export function summarizeQuestionRequest(request: QuestionRequest): { title: string; summary: string } {
  if (request.form) {
    const title = (request.form.title || '').trim()
    return {
      title,
      summary: title,
    }
  }
  const questions = request.questions || []
  const titles = questions.map((q) => (q.title || '').trim()).filter(Boolean)
  const parts = questions
    .map((q) => {
      const title = (q.title || '').trim()
      const prompt = (q.prompt || '').trim()
      if (title && prompt && title !== prompt) return `${title}（${prompt}）`
      return prompt || title
    })
    .filter(Boolean)
  return {
    title: titles.join(' / '),
    summary: parts.join('；'),
  }
}

export function clarificationItemFromQuestionRequest(
  request: QuestionRequest,
  options?: {
    kind?: AIAgentGrpcApi.SessionSnapshotClarificationItem['kind']
    taskIdOverride?: string
    timestamp?: number
    previous?: AIAgentGrpcApi.SessionSnapshotClarificationItem
  },
): AIAgentGrpcApi.SessionSnapshotClarificationItem {
  const { title, summary } = summarizeQuestionRequest(request)
  const kind = options?.kind ?? (request.form ? 'form' : 'choice')
  const mode = request.mode === 'async' ? 'async' : 'blocking'
  const answerLines =
    request.state === 'submitted' ? questionSummaryLines(request, request.answers || [], request.values || {}) : []
  const answer = answerLines.join('\n') || (request.state === 'submitted' ? options?.previous?.answer : undefined)
  const ts = typeof options?.timestamp === 'number' && options.timestamp > 0 ? options.timestamp : undefined

  return {
    id: request.id,
    task_id: (options?.taskIdOverride ?? request.taskId ?? '').trim() || undefined,
    mode,
    kind,
    recipient_kind: request.replyTo?.kind,
    server_name: request.replyTo?.serverName,
    title: title || undefined,
    summary: summary || title,
    state: request.state,
    resolution: request.resolution,
    resolve_reason: request.resolveReason,
    answer: answer || undefined,
    touched: request.touched || undefined,
    created_at: options?.previous?.created_at ?? ts,
    updated_at: ts ?? options?.previous?.updated_at,
  }
}

function isIrreversibleClarificationStatus(status: AIAgentGrpcApi.ClarificationCanonicalStatus): boolean {
  return status === 'submitted' || status === 'skipped' || status === 'cancelled' || status === 'resolved'
}

export function mergeTaskClarifications(
  existing: ClarificationCardData | undefined,
  incoming?: {
    items?: AIAgentGrpcApi.SessionSnapshotClarificationItem[]
    stats?: AIAgentGrpcApi.SessionSnapshotClarificationStats
  } | null,
): ClarificationCardData {
  const incomingItems = Array.isArray(incoming?.items) ? incoming.items : []
  const existingById = new Map((existing?.items || []).map((item) => [item.id, item]))
  const merged: AIAgentGrpcApi.SessionSnapshotClarificationItem[] = incomingItems.map((raw) => {
    const prev = existingById.get(raw.id)
    if (prev) {
      const prevStatus = classifyClarificationStatus(prev.state, prev.resolution)
      const rawStatus = classifyClarificationStatus(raw.state, raw.resolution)
      const staleByTimestamp = Boolean(
        typeof raw.updated_at === 'number' &&
        raw.updated_at > 0 &&
        typeof prev.updated_at === 'number' &&
        prev.updated_at > 0 &&
        raw.updated_at < prev.updated_at,
      )
      const regressesTerminalState =
        isIrreversibleClarificationStatus(prevStatus) && !isIrreversibleClarificationStatus(rawStatus)
      if (staleByTimestamp || regressesTerminalState) {
        return {
          ...raw,
          ...prev,
          mode: (prev.mode || raw.mode) === 'async' ? 'async' : 'blocking',
          kind: prev.kind || raw.kind || 'choice',
          title: prev.title || raw.title,
          summary: prev.summary || raw.summary,
          created_at: prev.created_at || raw.created_at,
          updated_at: prev.updated_at || raw.updated_at,
        }
      }
    }
    return {
      ...raw,
      mode: raw.mode === 'async' ? 'async' : 'blocking',
      kind: raw.kind || prev?.kind || 'choice',
      answer: raw.answer || (raw.state === 'submitted' ? prev?.answer : undefined),
      resolve_reason: raw.resolve_reason || prev?.resolve_reason,
      created_at: raw.created_at || prev?.created_at,
      updated_at: raw.updated_at || prev?.updated_at,
    }
  })

  const incomingIds = new Set(merged.map((item) => item.id))
  for (const prev of existing?.items || []) {
    if (!incomingIds.has(prev.id) && prev.kind === 'handoff') {
      merged.push(prev)
    }
  }

  return {
    items: merged,
    stats: computeClarificationStats(merged),
  }
}

export function applyLiveClarificationItemToDetails(
  target: PlanItemDetailsData,
  taskId: string,
  incoming: AIAgentGrpcApi.SessionSnapshotClarificationItem,
): boolean {
  const currentItems = target.clarifications?.items ? [...target.clarifications.items] : []
  const idx = currentItems.findIndex((entry) => entry.id === incoming.id)
  if (idx >= 0) {
    const prev = currentItems[idx]
    const nextItem: AIAgentGrpcApi.SessionSnapshotClarificationItem = {
      ...prev,
      ...incoming,
      answer: incoming.answer ?? (incoming.state === 'submitted' ? prev.answer : undefined),
      resolution:
        incoming.state === 'submitted' || incoming.state === 'skipped'
          ? undefined
          : (incoming.resolution ?? prev.resolution),
      resolve_reason:
        incoming.state === 'submitted' || incoming.state === 'skipped'
          ? undefined
          : (incoming.resolve_reason ?? prev.resolve_reason),
      created_at: prev.created_at ?? incoming.created_at,
      updated_at: incoming.updated_at ?? prev.updated_at,
    }
    if (isEqual(prev, nextItem)) return false
    currentItems[idx] = nextItem
  } else {
    currentItems.push(incoming)
  }

  target.uuid = uuidv4()
  target.taskId = target.taskId || taskId
  target.clarifications = {
    items: currentItems,
    stats: computeClarificationStats(currentItems),
  }
  return true
}

export function upsertTaskClarificationFromRequest(
  rawData: { taskDetailsMap: Map<string, PlanItemDetailsData> },
  store: { getState: () => { updateStateCount: (key: 'taskDetailsUpdate') => void } },
  request: QuestionRequest,
  options?: {
    kind?: AIAgentGrpcApi.SessionSnapshotClarificationItem['kind']
    taskIdOverride?: string
    timestamp?: number
  },
): void {
  const taskId = (options?.taskIdOverride ?? request.taskId ?? '').trim()
  if (!taskId || !request.id) return

  const target = rawData.taskDetailsMap.get(taskId) || cloneDeep(DefaultPlanItemDetailsData)
  const prev = target.clarifications?.items.find((entry) => entry.id === request.id)
  const item = clarificationItemFromQuestionRequest(request, {
    ...options,
    taskIdOverride: taskId,
    previous: prev,
  })
  if (applyLiveClarificationItemToDetails(target, taskId, item)) {
    rawData.taskDetailsMap.set(taskId, target)
    store.getState().updateStateCount('taskDetailsUpdate')
  }
}
