import { InputNumber, type InputNumberRef } from '@yakit-libs/yakit-ui'
import classNames from 'classnames'
import { forwardRef, useRef, useState } from 'react'
import { useInputState } from '../YakitInput/useInputState'
import type { ValueType, YakitInputNumberProps } from './YakitInputNumberType'
import styles from './YakitInputNumber.module.scss'

export const YakitInputNumber = forwardRef<InputNumberRef, YakitInputNumberProps>(function YakitInputNumber(
  {
    type = 'vertical',
    size = 'middle',
    controls,
    wrapperClassName,
    addonBefore,
    changeOnBlur = true,
    onChangeCapture,
    onChange,
    onPressEnter,
    onBlurCapture,
    ...props
  },
  ref,
) {
  const state = useInputState(props)
  const lastInput = useRef<ValueType | null | undefined>(undefined)
  const blurring = useRef(false)
  const { parser, min, max, stringMode, readOnly } = props
  // 关闭失焦校正时，非受控输入也要能回到上一次有效值。
  const keepValue = !changeOnBlur && props.value === undefined
  const [validValue, setValidValue] = useState(props.defaultValue ?? null)
  const emitChange = (value: ValueType | null) => {
    if (keepValue) setValidValue(value)
    onChange?.(value)
  }

  // 组件库在失焦或回车时提交。表单还需要在输入合法数字时实时联动。
  const handleChange: YakitInputNumberProps['onChangeCapture'] = (event) => {
    onChangeCapture?.(event)
    if (state.disabled || readOnly || (event.nativeEvent as InputEvent).isComposing) return

    const input = event.currentTarget.value.trim()
    let next: ValueType | null = null
    if (input) {
      const text = parser ? String(parser(input)) : input
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return
      const number = Number(text)
      if (!Number.isFinite(number)) return
      if (min != null && number < Number(min)) return
      if (max != null && number > Number(max)) return
      next = stringMode ? text : number
    }
    lastInput.current = next
    emitChange(next)
  }

  return (
    <div
      className={classNames(styles.wrapper, wrapperClassName)}
      onKeyDown={(event) => {
        // 等组件库先校正输入值，再通知表单处理回车。
        if (
          event.target instanceof HTMLInputElement &&
          event.key === 'Enter' &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing
        ) {
          onPressEnter?.(event)
        }
      }}
    >
      {addonBefore && <span className={styles.addon}>{addonBefore}</span>}
      <InputNumber
        {...props}
        {...state}
        ref={ref}
        value={keepValue ? validValue : props.value}
        size={size === 'maxLarge' ? 'huge' : size}
        controls={controls === true || controls == null ? type : controls}
        onChangeCapture={handleChange}
        onBlurCapture={(event) => {
          blurring.current = true
          onBlurCapture?.(event)
        }}
        onBlur={(event) => {
          blurring.current = false
          lastInput.current = undefined
          props.onBlur?.(event)
        }}
        onChange={(next) => {
          if (blurring.current && !changeOnBlur) return
          if (next !== lastInput.current) emitChange(next)
          lastInput.current = undefined
        }}
      />
    </div>
  )
})
