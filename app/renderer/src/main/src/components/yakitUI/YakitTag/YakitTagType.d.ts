import type { HTMLAttributes } from 'react'
import type { CheckableTagProps, TagProps } from '@yakit-libs/yakit-ui'
import type { YakitSizeType } from '../YakitInputNumber/YakitInputNumberType'

export type YakitTagColor =
  | 'main'
  | 'danger'
  | 'info'
  | 'success'
  | 'green'
  | 'warning'
  | 'serious'
  | 'red'
  | 'yellow'
  | 'purple'
  | 'blue'
  | 'cyan'
  | 'bluePurple'
  | 'white'
  | 'lakeBlue'

export interface YakitTagProps
  extends HTMLAttributes<HTMLSpanElement>, Pick<TagProps, 'icon' | 'closable' | 'closeIcon' | 'onClose'> {
  size?: YakitSizeType
  color?: YakitTagColor
  disable?: boolean
  enableCopy?: boolean
  onAfterCopy?: (e: MouseEvent) => void
  copyText?: string
  iconColor?: string
  /**是否全圆角 */
  fullRadius?: boolean
  /**是否有边框 */
  border?: boolean
}
/**
 * @description: 复制文字
 * @param {string} className 包装器修饰类
 * @param {(e:MouseEvent) => void} onAfterCopy 复制文字后得事件
 * @param {string} copyText 复制文字
 * @param {string} iconColor 复制Icon文字
 * @param {string} copySuccessText 复制成功提示文案，不传则使用默认「复制成功」
 */
export interface CopyComponentsProps {
  className?: string
  disabled?: boolean
  onAfterCopy?: (e: MouseEvent) => void
  copyText: string
  iconColor?: string
  /** 复制成功提示文案，不传则使用默认「复制成功」 */
  copySuccessText?: string
}

/**
 * @description: tag 多选
 * @param {ReactNode} children
 * @param {string} wrapClassName
 * @param {boolean} disable
 */
export interface YakitCheckableTagProps extends CheckableTagProps {
  wrapClassName?: string
  disable?: boolean
}
