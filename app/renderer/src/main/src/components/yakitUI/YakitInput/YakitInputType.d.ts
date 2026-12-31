import type { InputProps, PasswordProps, SearchProps, TextAreaProps } from '@yakit-libs/yakit-ui'
import type { CSSProperties, KeyboardEventHandler, ReactNode } from 'react'
import type { YakitSizeType } from '../YakitInputNumber/YakitInputNumberType'

interface WrapperProps {
  wrapperClassName?: string
  wrapperStyle?: CSSProperties
  size?: YakitSizeType
}

export interface YakitInputProps extends Omit<InputProps, 'size'>, WrapperProps {
  addonBefore?: ReactNode
  addonAfter?: ReactNode
}

export type YakitInputSearchProps = Omit<SearchProps, 'size'> & WrapperProps

export interface InternalTextAreaProps extends Omit<TextAreaProps, 'size'>, WrapperProps {
  onPressEnter?: KeyboardEventHandler<HTMLTextAreaElement>
  isShowResize?: boolean
  resizeClassName?: string
  bordered?: boolean
}

export type InternalInputPasswordProps = Omit<PasswordProps, 'size'> & WrapperProps
