import { ConfigProvider } from 'antd'
import type { InputProps } from '@yakit-libs/yakit-ui'

// 旧表单通过 ConfigProvider 传递禁用状态，通过 aria-invalid 标记校验失败。
export const useInputState = (props: Pick<InputProps, 'disabled' | 'aria-invalid' | 'status'>) => {
  const { componentDisabled } = ConfigProvider.useConfig()
  const invalid = props['aria-invalid']
  return {
    disabled: props.disabled ?? componentDisabled,
    status: props.status ?? (invalid === true || invalid === 'true' ? 'error' : undefined),
  } as const
}
