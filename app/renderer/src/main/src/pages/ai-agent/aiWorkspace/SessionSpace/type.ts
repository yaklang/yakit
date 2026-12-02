import type { AISession } from '../../type/aiChat'

export type SessionScope = 'space' | 'all'
export type SessionStatusFilter = 'all' | 'active' | 'idle'
export type SessionItemKind = 'running' | 'review' | 'error' | 'idle'

export type SessionSpaceView = AISession & {
  kind?: SessionItemKind
  subtitle?: string
}
