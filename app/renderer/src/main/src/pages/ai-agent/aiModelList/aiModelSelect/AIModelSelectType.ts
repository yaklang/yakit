import type { ReactNode } from 'react'
import type { ModalProps } from 'antd'
import type { ListAiModelItem } from '../utils'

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
  model?: ListAiModelItem
  descriptionId?: string
}

export interface AIModelEditContentItemProps {
  options: {
    model?: ListAiModelItem
    value: string
  }[]
  value: string
  onChange: (v: string) => void
  listClassName?: string
  emptyTips?: ReactNode
}
