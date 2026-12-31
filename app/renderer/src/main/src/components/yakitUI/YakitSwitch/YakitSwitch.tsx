import { Switch } from '@yakit-libs/yakit-ui'
import { useControllableValue } from 'ahooks'
import { ConfigProvider } from 'antd'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { YakitSwitchProps } from './YakitSwitchType'

export const YakitSwitch = ({ disabled, size = 'middle', showInnerText, ...props }: YakitSwitchProps) => {
  const { componentDisabled } = ConfigProvider.useConfig()
  const { t } = useI18nNamespaces(['yakitUi'])
  const [checked, setChecked] = useControllableValue<boolean>(props, {
    valuePropName: 'checked',
    defaultValuePropName: 'defaultChecked',
    defaultValue: false,
  })
  const isDisabled = disabled ?? componentDisabled
  const showText = showInnerText && !props.showInnerIcon && (size === 'middle' || size === 'large')
  const text = showText ? { checkedChildren: t('YakitSwitch.on'), unCheckedChildren: t('YakitSwitch.off') } : undefined
  return (
    <Switch
      {...props}
      size={size}
      checked={checked}
      onChange={setChecked}
      onKeyDown={(event) => {
        if (!isDisabled && !props.loading) {
          if (event.key === 'ArrowLeft' && checked) setChecked(false, event)
          if (event.key === 'ArrowRight' && !checked) setChecked(true, event)
        }
        props.onKeyDown?.(event)
      }}
      disabled={isDisabled}
      {...text}
    />
  )
}
