import type { InputNumberProps, InputNumberValue } from '@yakit-libs/yakit-ui'
import type { KeyboardEventHandler, ReactNode } from 'react'

export type YakitSizeType = 'small' | 'middle' | 'large' | 'maxLarge' | undefined
export type ValueType = InputNumberValue

export interface YakitInputNumberProps extends Omit<InputNumberProps, 'size' | 'controls'> {
  type?: 'horizontal' | 'vertical'
  size?: YakitSizeType
  controls?: InputNumberProps['controls'] | true
  wrapperClassName?: string
  addonBefore?: ReactNode
  changeOnBlur?: boolean
  onPressEnter?: KeyboardEventHandler<HTMLDivElement>
}
