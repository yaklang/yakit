import { type ManualHijackType, type PackageType } from '@/defaultConstants/mitmV2'
import { type SingleManualHijackInfoMessage } from '../MITMHacker/utils'
import { type TraceInfo } from '../MITMPage'

export interface MITMManualRefProps {
  onBatchDiscardData: () => void
  onBatchSubmitData: () => void
  onBatchHijackingResponse: () => void
  /**全部放行 */
  onSubmitAllData: () => void
}
export interface MITMManualProps {
  ref?: React.ForwardedRef<MITMManualRefProps>
  downstreamProxyStr: string
  /**劫持类型 */
  autoForward: ManualHijackTypeProps
  setAutoForward: (a: ManualHijackTypeProps) => void
  /**切换劫持类型 */
  handleAutoForward: (v: ManualHijackTypeProps) => void
  /**更改表total */
  setManualTableTotal: (v: number) => void
  /**更改表选中数 */
  setManualTableSelectNumber: (v: number) => void
  /**是否只看响应 */
  isOnlyLookResponse: boolean
  /**条件劫持 */
  hijackFilterFlag: boolean
}
export interface ManualHijackInfoRefProps {
  /**提交数据 */
  onSubmitData: (s: SingleManualHijackInfoMessage) => void
  /**劫持响应 */
  onHijackingResponse: (s: SingleManualHijackInfoMessage) => void
}
export type LargeRequestReplacementResult = {
  Filename: string
  Size: number
  DisplayName?: string
}

export interface ManualHijackInfoProps {
  ref?: React.ForwardedRef<ManualHijackInfoRefProps>
  /**当前选中的数据数组下标 */
  index?: number
  /**滚动到数据下标位置 */
  onScrollTo: (i: number) => void
  info: SingleManualHijackInfoMessage
  /**切换劫持类型 */
  handleAutoForward: (v: ManualHijackTypeProps) => void
  /**丢弃数据 */
  onDiscardData: (s: SingleManualHijackInfoMessage) => void
  loading?: boolean
  setLoading: (b: boolean) => void
  /**是否只看响应 */
  isOnlyLookResponse: boolean
  /**当前 TaskID 下已上传的超大请求替换结果（按 replacementKey） */
  largeRequestReplacements: Record<string, LargeRequestReplacementResult>
  /**写入当前 TaskID 的替换结果，切行后仍可回显「已替换为」 */
  onLargeRequestReplacementComplete: (replacementKey: string, result: LargeRequestReplacementResult) => void
  /**清除当前 TaskID 的替换结果（丢弃/放行时） */
  onClearLargeRequestReplacements: () => void
}

export type ManualHijackTypeProps = `${ManualHijackType}`
export type PackageTypeProps = `${PackageType}`
export interface MITMV2ManualEditorProps {
  /**修改的包 */
  modifiedPacket: string
  setModifiedPacket: (s: string) => void
  /**当前请求包的详情 */
  currentPacketInfo: CurrentPacketInfoProps
  /**是否可操作 */
  disabled: boolean
  /**当前操作记录详情 */
  info: SingleManualHijackInfoMessage
  /**丢弃数据 */
  onDiscardData: (s: SingleManualHijackInfoMessage) => void
  /**提交数据 */
  onSubmitData: (s: SingleManualHijackInfoMessage) => void
  /**当前选中的数据数组下标 */
  index?: number
  /**滚动到数据下标位置 */
  onScrollTo?: (i: number) => void
  /**切换劫持类型 */
  handleAutoForward: (v: ManualHijackTypeProps) => void
  /**劫持响应 */
  onHijackingResponse: (s: SingleManualHijackInfoMessage) => void

  type?: PackageTypeProps
  setType?: (v: PackageTypeProps) => void
  /**是否为响应包 */
  isResponse: boolean
  /**是否为只看响应 */
  isOnlyLookResponse?: boolean
  /**当前 TaskID 下已上传的超大请求替换结果（按 replacementKey） */
  largeRequestReplacements?: Record<string, LargeRequestReplacementResult>
  /**写入当前 TaskID 的替换结果 */
  onLargeRequestReplacementComplete?: (replacementKey: string, result: LargeRequestReplacementResult) => void
}

export interface CurrentPacketInfoProps {
  /**当前记录的请求包 */
  requestPacket: string
  /**根据状态设置对应的包 */
  currentPacket: string
  TaskId: string
  isHttp: boolean
  traceInfo: TraceInfo
}

export interface RenderAndHexTypeOptions {
  value: RenderAndHexTypeOptionVal
  label: string
}
export type RenderAndHexTypeOptionVal = 'hex' | 'render'
