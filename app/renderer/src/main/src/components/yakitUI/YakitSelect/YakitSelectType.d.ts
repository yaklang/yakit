import type { SelectProps } from '@yakit-libs/yakit-ui'
import type { CSSProperties } from 'react'
import type { DefaultOptionType, OptionProps } from '@rc-component/select'
import type { YakitSizeType } from '../YakitInputNumber/YakitInputNumberType'
import type { YakitOptionTypeProps } from '../utils'

export type YakitDefaultOptionType = DefaultOptionType
export type YakitSelectOptionProps = OptionProps

export interface YakitSelectProps<
  ValueType = any,
  OptionType extends YakitDefaultOptionType = YakitDefaultOptionType,
> extends Omit<SelectProps<ValueType, OptionType>, 'size'> {
  /** Tab 移动焦点并保留已选项，表单内的 tags 模式默认开启。 */
  tabMovesFocus?: boolean
  wrapperClassName?: string
  wrapperStyle?: CSSProperties
  size?: YakitSizeType
  cacheHistoryDataKey?: string
  cacheHistoryListLength?: number
  defaultOptions?: YakitOptionTypeProps[]
  isCacheDefaultValue?: boolean
}

export interface YakitSelectCacheDataHistoryProps {
  options: YakitOptionTypeProps[]
  defaultValue: string[]
}

export interface YakitBaseSelectRef {
  onSetRemoteValues: (value: string[]) => void
  onGetRemoteValues: () => YakitSelectCacheDataHistoryProps | void
}
