import type { SessionRiskLevelCount } from '../riskLevelCount'
import type { AIRightPanelRiskCounts } from '../type'

export interface AIContextOutputProps {
  executionData?: {
    http_flow_count?: number
    risk_level_count?: SessionRiskLevelCount
  }
  onOpenAIFiles?: () => void
}

export type AIContextOutputRiskLevel = keyof AIRightPanelRiskCounts
