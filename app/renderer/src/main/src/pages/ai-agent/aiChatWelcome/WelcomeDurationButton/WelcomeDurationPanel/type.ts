import type { Ref } from 'react'

export interface WelcomeDurationPanelProps {
  label: string
  onClose: () => void
  ref?: Ref<() => void>
}
