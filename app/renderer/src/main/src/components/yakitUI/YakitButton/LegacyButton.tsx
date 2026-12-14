import { Button, type ButtonProps } from '@yakit-libs/yakit-ui'
import { LoadingOutlined } from '@ant-design/icons'
import { ConfigProvider } from 'antd'

interface LegacyButtonProps extends Omit<ButtonProps, 'type' | 'size'> {
  type?: 'default' | 'primary' | 'link' | 'text' | 'dashed'
  size?: 'small' | 'middle'
}

const variants = {
  default: 'outline2',
  primary: 'primary',
  link: 'link1',
  text: 'text2',
  dashed: 'outline2',
} as const

/** 保留原 antd 按钮的尺寸、表单上下文和外观，新页面直接用组件库 Button。 */
export function LegacyButton({ type = 'default', size, disabled, loading, ...props }: LegacyButtonProps) {
  const { componentDisabled, componentSize } = ConfigProvider.useConfig()
  const isDisabled = disabled ?? componentDisabled
  return (
    <Button
      {...props}
      animation={false}
      rootClassName="yakit"
      data-yakit-button="antd"
      data-dashed={type === 'dashed' || undefined}
      type={variants[type]}
      size={(size ?? componentSize) === 'small' ? 'medium' : 'huge'}
      data-disabled={isDisabled || undefined}
      disabled={isDisabled}
      loading={loading === true ? { icon: <LoadingOutlined aria-hidden /> } : loading}
    />
  )
}
