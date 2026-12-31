import { Option, OptGroup } from '@rc-component/select'
import { Select } from '@yakit-libs/yakit-ui'
import { useInViewport, useMemoizedFn } from 'ahooks'
import { Form } from 'antd'
import classNames from 'classnames'
import React, { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useEmptyImage } from '@/hook/useResultEmpty/SearchEmpty'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { setRemoteValue } from '@/utils/kv'
import { yakitNotify } from '@/utils/notification'
import { useInputState } from '../YakitInput/useInputState'
import {
  onGetRemoteValuesBase,
  onSetRemoteValuesBase,
  type CacheDataHistoryProps,
  type YakitOptionTypeProps,
} from '../utils'
import type {
  YakitBaseSelectRef,
  YakitDefaultOptionType,
  YakitSelectCacheDataHistoryProps,
  YakitSelectProps,
} from './YakitSelectType'
import styles from './YakitSelect.module.scss'

const YakitSelectCustom = (
  {
    size = 'middle',
    tabMovesFocus,
    wrapperClassName,
    wrapperStyle,
    cacheHistoryDataKey,
    isCacheDefaultValue = true,
    cacheHistoryListLength = 10,
    defaultOptions,
    dropdownRender,
    popupRender,
    dropdownMatchSelectWidth,
    popupMatchSelectWidth,
    onDropdownVisibleChange,
    onOpenChange,
    notFoundContent,
    ...props
  }: YakitSelectProps,
  ref: React.Ref<YakitBaseSelectRef>,
) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const emptyImage = useEmptyImage('empty')
  const form = Form.useFormInstance()
  const moveFocusOnTab = tabMovesFocus ?? (props.mode === 'tags' && !!form)
  const fieldState = useInputState({ disabled: props.disabled, 'aria-invalid': props['aria-invalid'] })
  const selectRef = useRef<HTMLDivElement>(null)
  const [inViewport = true] = useInViewport(selectRef)
  const [history, setHistory] = useState<YakitSelectCacheDataHistoryProps>({ options: [], defaultValue: [] })
  const cacheTags = cacheHistoryDataKey && props.mode === 'tags'

  const applyHistory = useMemoizedFn((data?: CacheDataHistoryProps) => {
    const values = data?.defaultValue ? data.defaultValue.split(',') : []
    const initial = data?.firstUse && defaultOptions?.length ? defaultOptions : props.options
    const options = data?.options.length ? data.options : (initial ?? [])
    setHistory({ defaultValue: values, options: options as YakitOptionTypeProps[] })
    if (data && isCacheDefaultValue) props.onChange?.(values, options)
  })

  useEffect(() => {
    if (!cacheHistoryDataKey || !inViewport) return
    let active = true
    // 读取失败时工具函数已提示错误，保留页面选项和当前值。
    onGetRemoteValuesBase(cacheHistoryDataKey)
      .catch(() => undefined)
      .then((data) => {
        if (active) applyHistory(data)
      })
    return () => {
      active = false
    }
  }, [cacheHistoryDataKey, inViewport, applyHistory])

  const saveTags = async (options: YakitOptionTypeProps[], values: string[]) => {
    if (!cacheHistoryDataKey) return
    const data = { options, defaultValue: isCacheDefaultValue ? values.join(',') : '' }
    try {
      await setRemoteValue(cacheHistoryDataKey, JSON.stringify(data))
      setHistory({ options, defaultValue: values })
    } catch (error) {
      yakitNotify('error', cacheHistoryDataKey + t('YakitSelect.YakitSelectCustom.cache_field_save_error') + error)
    }
  }

  useImperativeHandle(ref, () => ({
    onGetRemoteValues: () => history,
    onSetRemoteValues: async (value) => {
      if (!cacheHistoryDataKey || props.mode === 'multiple') return
      const current = value.length ? value : (props.value ?? [])
      const values: string[] = Array.isArray(current) ? current : [current]
      if (cacheTags) {
        const added = values.filter((v) => !history.options.some((item) => item.value === v))
        const options = [...added.map((v) => ({ value: v, label: v })), ...history.options]
        await saveTags(options.slice(0, cacheHistoryListLength), values)
      } else {
        const data = await onSetRemoteValuesBase({
          cacheHistoryDataKey,
          newValue: values.join(','),
          isCacheDefaultValue,
          cacheHistoryListLength,
        }).catch(() => undefined)
        if (!data) return
        setHistory({ defaultValue: data.defaultValue ? data.defaultValue.split(',') : [], options: data.options })
      }
    },
  }))

  return (
    <div
      ref={selectRef}
      className={classNames(styles.wrapper, wrapperClassName)}
      style={wrapperStyle}
      onKeyDownCapture={(event) => {
        if (moveFocusOnTab && event.key === 'Tab') event.stopPropagation()
      }}
    >
      <Select
        {...props}
        {...fieldState}
        status={props.status ?? fieldState.status}
        size={size === 'middle' || size === 'maxLarge' ? 'medium' : size}
        options={cacheHistoryDataKey && !props.children ? history.options : props.options}
        onOptionDelete={
          cacheTags
            ? (option) =>
                saveTags(
                  history.options.filter((item) => item.value !== option.value),
                  history.defaultValue.filter((value) => value !== option.value),
                )
            : props.onOptionDelete
        }
        popupRender={popupRender ?? dropdownRender}
        popupMatchSelectWidth={popupMatchSelectWidth ?? dropdownMatchSelectWidth}
        onOpenChange={(open) => {
          onOpenChange?.(open)
          onDropdownVisibleChange?.(open)
        }}
        notFoundContent={
          notFoundContent === undefined ? (
            <div className={styles.empty}>
              <img src={emptyImage} alt="" width={88} />
              {t('YakitEmpty.noData')}
            </div>
          ) : (
            notFoundContent
          )
        }
      />
    </div>
  )
}

export const YakitSelect = Object.assign(React.forwardRef(YakitSelectCustom), { Option, OptGroup }) as (<
  ValueType = any,
  OptionType extends YakitDefaultOptionType = YakitDefaultOptionType,
>(
  props: YakitSelectProps<ValueType, OptionType> & React.RefAttributes<YakitBaseSelectRef>,
) => React.ReactElement) & { Option: typeof Option; OptGroup: typeof OptGroup }
