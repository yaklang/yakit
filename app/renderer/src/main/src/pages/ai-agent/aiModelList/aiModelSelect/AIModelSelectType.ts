import type { ReactNode } from 'react'
import type { ModalProps } from 'antd'
import type { AIModelConfig } from '../utils'

export interface AIModelSelectProps {
  onOpenModelSettings?: () => void
  isOpen?: boolean
  iconOnly?: boolean
  className?: string
  mountContainer?: ModalProps['getContainer']
}

export interface ModelNameOptionLabelProps {
  name: string
  id?: string
  model?: AIModelConfig
  descriptionId?: string
}

export interface AIModelEditContentItemProps {
  options: {
    model?: AIModelConfig
    value: string
  }[]
  value: string
  onChange: (v: string) => void
  listClassName?: string
  emptyTips?: ReactNode
}
