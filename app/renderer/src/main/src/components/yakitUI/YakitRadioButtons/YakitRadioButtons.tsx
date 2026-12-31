import { YakitRadioButtons as RadioButtons } from '@yakit-libs/yakit-ui'
import { ConfigProvider } from 'antd'
import type { YakitRadioButtonsProps } from './YakitRadioButtonsType'

export const YakitRadioButtons = ({ disabled, ...props }: YakitRadioButtonsProps) => {
  const { componentDisabled } = ConfigProvider.useConfig()
  return <RadioButtons {...props} disabled={disabled ?? componentDisabled} />
}
