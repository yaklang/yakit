import { type SelectProps } from 'antd'
import type { CSSProperties } from 'react'
import { type OptionProps } from 'rc-select/lib/Option'
import type { YakitSizeType } from '../YakitInputNumber/YakitInputNumberType'
import { type CacheDataHistoryProps, type YakitOptionTypeProps } from '../utils'
import { type BaseOptionType, type DefaultOptionType } from 'antd/lib/select'

/**
 * @description: YakitSelectProps
 * @augments YakitSelectProps 继承antd的 SelectProps 默认属性
 * @param {string} wrapperClassName 装饰div的className
 * @param {CSSProperties} wrapperStyle 装饰div的style
 * @param {string} cacheHistoryDataKey 缓存数据 key值
 * @param {number} cacheHistoryListLength 缓存数据 list长度
 * @param {OptionType} defaultOptions
 * @param {boolean} isCacheDefaultValue false会缓存默认值，但是不会将默认值显示到页面上
 */

export interface YakitSelectProps<
  ValueType = any,
  OptionType extends BaseOptionType | DefaultOptionType | YakitOptionTypeProps = DefaultOptionType,
> extends SelectProps {
  /** Tab moves focus without toggling the active option. Opt in for form fields that require native Tab navigation. */
  tabMovesFocus?: boolean
  wrapperClassName?: string
  wrapperStyle?: CSSProperties
  size?: YakitSizeType
  /**@name 缓存数据 key键 */
  cacheHistoryDataKey?: string
  /**@name 缓存数据  list长度*/
  cacheHistoryListLength?: number
  defaultOptions?: OptionType
  /** false会缓存默认值，但是不会将默认值显示到页面上 */
  isCacheDefaultValue?: boolean
}
export interface YakitSelectOptionProps extends OptionProps {}

export interface YakitSelectCacheDataHistoryProps extends Omit<CacheDataHistoryProps, 'options' | 'defaultValue'> {
  options?: YakitOptionTypeProps[]
  defaultValue: string[]
}

export interface YakitBaseSelectRef {
  onSetRemoteValues: (s: string[]) => void
  onGetRemoteValues: () => void
}

export interface YakitDefaultOptionType extends DefaultOptionType {
  tabLable?: React.ReactNode
}
