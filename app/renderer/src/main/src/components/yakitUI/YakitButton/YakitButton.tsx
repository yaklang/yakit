import { Children, Fragment, isValidElement, memo, type MouseEventHandler, type ReactNode } from 'react'
import { LoadingOutlined } from '@ant-design/icons'
import { ConfigProvider } from 'antd'
import { Button, type ButtonProps } from '@yakit-libs/yakit-ui'

export interface YakitButtonProp extends Omit<ButtonProps, 'size' | 'onClick'> {
  size?: 'small' | 'middle' | 'large' | 'max'
  onClick?: MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>
}

// antd 将 Fragment 作为一个整体排版，避免按钮的 flex gap 插入片段内部。
const wrapFragment = (child: ReactNode) =>
  isValidElement(child) && child.type === Fragment ? <span>{child}</span> : child

const getButtonChildren = (children: ReactNode) => {
  if (children === '') return null
  return Array.isArray(children) ? Children.map(children, wrapFragment) : wrapFragment(children)
}

/** 兼容已有尺寸名和 antd Form 的禁用状态。 */
export const YakitButton = memo(function YakitButton({ size, disabled, loading, children, ...props }: YakitButtonProp) {
  const { componentDisabled } = ConfigProvider.useConfig()
  const isDisabled = disabled ?? componentDisabled
  return (
    <Button
      animation={false}
      rootClassName="yakit"
      {...props}
      data-yakit-button
      data-disabled={isDisabled || undefined}
      disabled={isDisabled}
      loading={loading === true ? { icon: <LoadingOutlined aria-hidden /> } : loading}
      size={size === 'middle' ? 'medium' : size === 'max' ? 'huge' : size}
    >
      {getButtonChildren(children)}
    </Button>
  )
})
