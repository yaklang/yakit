import { type PopconfirmProps } from 'antd'
import type { YakitButtonProp } from '../YakitButton/YakitButton'

export interface YakitPopconfirmProp extends Omit<PopconfirmProps, 'title' | 'okButtonProps' | 'cancelButtonProps'> {
  title: React.ReactNode
  okButtonProps?: YakitButtonProp
  cancelButtonProps?: YakitButtonProp
}
