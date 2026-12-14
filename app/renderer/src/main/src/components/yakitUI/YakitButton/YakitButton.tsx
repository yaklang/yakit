import { memo, type MouseEventHandler } from 'react'
import { LoadingOutlined } from '@ant-design/icons'
import { ConfigProvider } from 'antd'
import { Button, type ButtonProps } from '@yakit-libs/yakit-ui'

export interface YakitButtonProp extends Omit<ButtonProps, 'size' | 'onClick'> {
  size?: 'small' | 'middle' | 'large' | 'max'
  onClick?: MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>
}

/** 兼容已有尺寸名和 antd Form 的禁用状态。 */
export const YakitButton = memo(function YakitButton({ size, disabled, loading, ...props }: YakitButtonProp) {
  const { componentDisabled } = ConfigProvider.useConfig()
  const isDisabled = disabled ?? componentDisabled
  return (
    <Button
      animation={false}
      rootClassName="yakit"
      {...props}
      data-yakit-button="classic"
      data-disabled={isDisabled || undefined}
      disabled={isDisabled}
      loading={loading === true ? { icon: <LoadingOutlined aria-hidden /> } : loading}
      size={size === 'middle' ? 'medium' : size === 'max' ? 'huge' : size}
    />
  )
})
