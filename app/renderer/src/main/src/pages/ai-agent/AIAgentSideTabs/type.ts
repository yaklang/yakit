import type { AIAgentTabListEnum } from '../defaultConstant'

export interface AIAgentSideTabsProps {
  active?: AIAgentTabListEnum
  onChange: (active: AIAgentTabListEnum | undefined) => void
}
