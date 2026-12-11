import { type Paging } from '@/utils/yakQueryHTTPFlow'
import { type Risk } from '../schema'
import { type QueryGeneralResponse } from '@/pages/invoker/schema'
import { type ReactNode } from 'react'
import { type TableVirtualResizeProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import { type CodeRangeProps } from '@/pages/yakRunnerAuditCode/RightAuditDetail/RightAuditDetail'
import type { SSARisk } from '@/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTableType'
import type { BatchScope } from '@/components/BatchScopeSelector/batchScope'
// import {SSARisk} from "@/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTableType"
export interface AIRiskSelection {
  ids: string[]
  selectedOnly: boolean
  emptyBase?: boolean
  onChange: (rows: Risk[], checked: boolean) => void
  renderCount: (total: number | undefined) => ReactNode
}
export interface YakitRiskTableProps {
  aiRiskSelection?: AIRiskSelection
  /** 列表加载后选中该 Id 并打开详情；一次性命令，命中或确认当前视图没有该行后应回调清空 */
  focusRiskId?: string
  /** 已按 focusRiskId 选中，或当前列表已返回且没有该行时调用，避免粘性聚焦 */
  onFocusRiskIdConsumed?: () => void
  setRiskLoading: (b: boolean) => void
  /**是否开启高级查询 */
  advancedQuery?: boolean
  setAdvancedQuery?: (b: boolean) => void
  query: QueryRisksRequest
  setQuery: (v: QueryRisksRequest) => void
  renderTitle?: ReactNode
  riskWrapperClassName?: string
  tableVirtualResizeProps?: TableVirtualResizeProps
  yakitRiskDetailsBorder?: boolean
  excludeColumnsKey?: string[]
  /**该字段会影响初次请求数据，建议外界只使用，不设值 */
  allTotal?: number
  setAllTotal?: (b: number) => void
}

export interface QueryRisksRequest {
  Pagination: Paging
  Search: string
  Network: string
  Ports: string
  RiskType: string
  Token: string
  WaitingVerified: boolean
  Severity: string
  FromId: Risk['Id']
  UntilId: Risk['Id']
  Tags: string
  BeforeCreatedAt?: number
  AfterCreatedAt?: number
  /** 全部'' 已读:'true'，未读：'false' */
  IsRead: string
  Title: string
  Ids: Risk['Id'][]

  /**前端展示使用 列表 */
  RiskTypeList?: string[]
  /**前端展示使用 */
  SeverityList?: string[]
  /**前端展示使用 */
  TagList?: string[]
  /**IP段 */
  IPList?: string[]
  /**前端展示使用 */
  CreatedAt?: number[]

  RuntimeId?: string
  RuntimeIds?: string[]
}

export type QueryRisksResponse = QueryGeneralResponse<Risk>

export interface YakitRiskDetailContentProps {
  info: Risk | SSARisk
  isShowCollapse: boolean
  setIsShowCollapse: (v: boolean) => void
  jumpCodeScanPage?: (v: string) => void
  isShowExtra?: boolean
  isScroll?: boolean
}

export interface YakitRiskDetailsProps {
  className?: string
  info: Risk
  isShowTime?: boolean
  shrink?: ConstrainBoolean
  onClickIP?: (info: Risk) => void
  border?: boolean
  isShowExtra?: boolean
  onRetest?: (info: Risk) => void
  onDispose?: (info: Risk) => void
  showType?: 'detail' | 'code' | 'history'
  setShowType?: (v: 'detail' | 'code' | 'history') => void
  boxStyle?: React.CSSProperties
  detailClassName?: string
  /** 风险处置成功后刷新处置日志 */
  disposalRefreshKey?: number
}

export interface YakitRiskSelectTagProps {
  info: Risk
  onClose?: () => void
  onSave: (info: Risk) => void
}

export interface YakitRiskEditFormProps {
  info: Risk
  batchCount?: number
  onClose?: () => void
  onSave: (info: Risk) => void | Promise<unknown>
  batchScope?: {
    total: number
    execute: (info: Risk, scope: BatchScope) => Promise<{ UpdatedCount?: number }>
  }
}

export interface YakitCodeScanRiskDetailsProps {
  className?: string
  info: Risk
  onClickIP?: (info: Risk) => void
  border?: boolean
  isShowExtra?: boolean
}

export interface YakURLDataItemProps {
  index: string | number
  code_range: CodeRangeProps
  source: string
  ResourceName: string
}
