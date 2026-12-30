import type { CloudRuleConfig, MITMContentReplacerRule } from '../MITMRuleType'

export interface MITMRuleExportProps {
  cloudRules?: MITMContentReplacerRule[]
  visible: boolean
  setVisible: (b: boolean) => void
}

export interface MITMRuleImportProps {
  disabled?: boolean
  cloud?: CloudRuleConfig
  visible: boolean
  setVisible: (b: boolean) => void
  onOk?: () => void
  isUseDefRules?: boolean
}
