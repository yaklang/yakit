import { Input, type InputRef, type TextAreaRef } from '@yakit-libs/yakit-ui'
import { ResizerIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ResizerIcon'
import { SolidCloseCircleIcon } from '@yakit-libs/yakit-ui-icons/oldicon/SolidCloseCircleIcon'
import EyeInvisibleOutlined from '@ant-design/icons/lib/icons/EyeInvisibleOutlined'
import EyeOutlined from '@ant-design/icons/lib/icons/EyeOutlined'
import SearchOutlined from '@ant-design/icons/lib/icons/SearchOutlined'
import { Space } from 'antd'
import classNames from 'classnames'
import { forwardRef } from 'react'
import type {
  YakitInputSearchProps,
  YakitInputProps,
  InternalTextAreaProps,
  InternalInputPasswordProps,
} from './YakitInputType'
import { useInputState } from './useInputState'
import styles from './YakitInput.module.scss'

const clearIcon = { clearIcon: <SolidCloseCircleIcon style={{ display: 'flex' }} /> }

const InternalInput = forwardRef<InputRef, YakitInputProps>(function InternalInput(
  { size = 'middle', wrapperClassName, wrapperStyle, allowClear, addonBefore, addonAfter, ...props },
  ref,
) {
  const state = useInputState(props)
  return (
    <div className={classNames(styles.input, wrapperClassName)} style={wrapperStyle}>
      {addonBefore && <span className="yakit-input-addon">{addonBefore}</span>}
      <Input
        spellCheck={false}
        {...props}
        {...state}
        ref={ref}
        allowClear={allowClear === true ? clearIcon : allowClear}
        size={size === 'maxLarge' ? 'middle' : size}
      />
      {addonAfter && <span className="yakit-input-addon">{addonAfter}</span>}
    </div>
  )
})

const Search = forwardRef<InputRef, YakitInputSearchProps>(function Search(
  { size = 'middle', wrapperClassName, wrapperStyle, allowClear = true, enterButton = true, ...props },
  ref,
) {
  const state = useInputState(props)
  return (
    <div className={classNames(styles.search, wrapperClassName)} style={wrapperStyle}>
      <Input.Search
        spellCheck={false}
        variant={enterButton ? 'main-bg' : 'box'}
        iconPosition="back"
        searchIcon={<SearchOutlined />}
        {...props}
        {...state}
        ref={ref}
        enterButton={enterButton}
        allowClear={allowClear === true ? clearIcon : allowClear}
        size={size === 'maxLarge' ? 'huge' : size}
      />
    </div>
  )
})

const TextArea = forwardRef<TextAreaRef, InternalTextAreaProps>(function TextArea(
  {
    wrapperClassName,
    wrapperStyle,
    isShowResize = true,
    resizeClassName,
    size = 'middle',
    bordered,
    onKeyDown,
    onPressEnter,
    allowClear,
    ...props
  },
  ref,
) {
  const state = useInputState(props)
  return (
    <div className={classNames(styles.textarea, !isShowResize && styles.fixed, wrapperClassName)} style={wrapperStyle}>
      <Input.TextArea
        spellCheck={false}
        variant={bordered === false ? 'borderless' : undefined}
        {...props}
        {...state}
        rows={props.rows ?? (props.autoSize ? 1 : undefined)}
        ref={ref}
        allowClear={allowClear === true ? clearIcon : allowClear}
        size={size === 'maxLarge' ? 'large' : size}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.key === 'Enter' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
            onPressEnter?.(event)
          }
        }}
      />
      {isShowResize && <ResizerIcon className={classNames('textArea-resizer-icon', resizeClassName)} />}
    </div>
  )
})

const Password = forwardRef<InputRef, InternalInputPasswordProps>(function Password(
  { wrapperClassName, wrapperStyle, size = 'middle', allowClear, ...props },
  ref,
) {
  const state = useInputState(props)
  return (
    <div
      className={classNames(styles.password, size === 'large' && styles.large, wrapperClassName)}
      style={wrapperStyle}
    >
      <Input.Password
        spellCheck={false}
        iconRender={(visible) => (visible ? <EyeOutlined /> : <EyeInvisibleOutlined />)}
        {...props}
        {...state}
        ref={ref}
        size={size === 'maxLarge' ? 'large' : size}
        allowClear={allowClear === true ? clearIcon : allowClear}
      />
    </div>
  )
})

export const YakitInput = Object.assign(InternalInput, { Search, TextArea, Password, Group: Space.Compact })
