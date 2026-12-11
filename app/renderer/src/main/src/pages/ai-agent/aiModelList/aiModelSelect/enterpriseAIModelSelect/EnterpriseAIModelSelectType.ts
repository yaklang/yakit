import type { ReactNode, RefObject } from 'react'
import type { AIModelConfig, ListAiModelItem } from '../../utils'
import { type AIModelTypeEnum } from '../../../defaultConstant'

/** 按连接+模型名记住的识图能力，用于切换模型后立即恢复图标 */
export type AIModelImageCapability = Pick<
  AIModelConfig,
  'SupportsImageInput' | 'SupportsImageToolCalling' | 'ImageTokenEstimator'
>

export interface AIModelItemProps {
  type: AIModelTypeEnum
  item: AIModelConfig
  checked: boolean
  isSelected: boolean
  onEdit: (v: AIModelConfig) => void
  onMouseEnterEdit: (e: React.MouseEvent) => void
  onMouseLeaveEdit: (e: React.MouseEvent) => void
}

export interface AIModelSelectListRef {
  closeEditor: () => void
}

export interface AIModelSelectListProps {
  listRef: RefObject<AIModelSelectListRef | null>
  type: AIModelTypeEnum
  title: ReactNode
  subTitle: ReactNode
  list: AIModelConfig[]
  /** 全部已配置模型，供二级浮层按名称展示识图能力 */
  allModels: AIModelConfig[]
  /** 已记录的连接+模型名识图能力，配置缺少能力字段时回落到这里 */
  imageCapabilities: Map<string, AIModelImageCapability>
  getModelKey: (model: AIModelConfig) => number
  onSelect: (v: AIModelConfig, i: number) => void
  onEdit: (v: AIModelConfig, i: number) => void
  dropdownRef: RefObject<HTMLDivElement>
  triggerRef: RefObject<HTMLDivElement>
  /** 下拉框是否展开 */
  open?: boolean
  /** 触发器宽度变化时关闭一级下拉框 */
  onWidthChange: () => void
}

export interface AIModelEditContentProps {
  item: AIModelConfig
  /** 全部已配置模型，供模型名选项展示识图能力 */
  allModels: AIModelConfig[]
  /** 已记录的连接+模型名识图能力，配置缺少能力字段时回落到这里 */
  imageCapabilities: Map<string, AIModelImageCapability>
  onEdit?: (v: AIModelConfig) => void
  onRefreshModelNameList: (item: AIModelConfig) => void
  modelNameData: ModelNameListRef
}

export interface ModelNameOptionLabelProps {
  name: string
  model?: AIModelImageCapability
}
export interface AIModelEditContentItemProps {
  options: {
    label: ReactNode
    value: string
  }[]
  title: ReactNode
  filed: keyof AIModelConfig['Provider'] | keyof AIModelConfig
  value: string
  onChange: (v: string) => void
  listClassName?: string
  emptyTips?: ReactNode
}

export interface ModelNameListRef {
  loading: boolean
  list: string[]
  /** 模型列表接口返回的当前连接识图能力 */
  capabilities: Map<string, ListAiModelItem>
}
