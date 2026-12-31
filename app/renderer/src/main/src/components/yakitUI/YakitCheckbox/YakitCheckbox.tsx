import { Checkbox, type CheckboxProps } from '@yakit-libs/yakit-ui'
import { ConfigProvider } from 'antd'
import './yakitCheckBoxAnimation.scss'

export interface YakitCheckboxProps extends CheckboxProps {
  wrapperClassName?: string
}

export const YakitCheckbox = ({ wrapperClassName, disabled, ...props }: YakitCheckboxProps) => {
  const { componentDisabled } = ConfigProvider.useConfig()
  return (
    <span data-yakit-checkbox className={wrapperClassName}>
      <Checkbox {...props} disabled={disabled ?? componentDisabled} />
    </span>
  )
}
