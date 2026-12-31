import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { yakitNotify } from '@/utils/notification'
import { JSONParseLog } from '@/utils/tool'

export interface YakitOptionTypeProps {
  value: string
  label: string | React.ReactElement
}

export interface CacheDataHistoryProps {
  options: YakitOptionTypeProps[]
  defaultValue: string
  firstUse?: boolean
}

/**
 * 获取 cacheHistoryDataKey 对应的数据
 * @param {string} cacheHistoryDataKey
 * @returns {CacheDataHistoryProps} 对应的数据
 */
export const onGetRemoteValuesBase: (cacheHistoryDataKey: string) => Promise<CacheDataHistoryProps> = (
  cacheHistoryDataKey,
) => {
  return new Promise((resolve, reject) => {
    getRemoteValue(cacheHistoryDataKey)
      .then((data) => {
        try {
          let cacheData: CacheDataHistoryProps = {
            options: [],
            defaultValue: '',
          }
          if (!data) {
            resolve({ ...cacheData, firstUse: true })
            return
          }
          const newData = JSONParseLog(data)

          if (Object.prototype.toString.call(newData) === '[object Object]') {
            cacheData = newData.options
              ? {
                  options: newData.options.map((i) => {
                    if (typeof i === 'string') {
                      return { value: i, label: i }
                    } else {
                      return i
                    }
                  }),
                  defaultValue: Array.isArray(newData.defaultValue)
                    ? newData.defaultValue.join(',')
                    : newData.defaultValue,
                }
              : {
                  options: [],
                  defaultValue: '',
                }
          } else {
            // 兼容以前 key 保存的数据
            cacheData.defaultValue = newData
          }
          resolve(cacheData)
        } catch (error) {
          yakitNotify('error', `${cacheHistoryDataKey}缓存字段转换数据出错:` + error)
          reject(error)
        }
      })
      .catch((error) => {
        yakitNotify('error', `${cacheHistoryDataKey}缓存字段转换数据出错:` + error)
        reject(error)
      })
  })
}
export interface SetRemoteValuesBaseProps {
  cacheHistoryDataKey: string
  newValue: string
  cacheHistoryListLength?: number
  /**是否缓存默认值 */
  isCacheDefaultValue?: boolean
  /**删除缓存选项 */
  delCacheValue?: string
}

/** 读不到原有历史时直接返回错误，避免用空列表覆盖历史。 */
export const onSetRemoteValuesBase = async ({
  cacheHistoryDataKey,
  newValue,
  cacheHistoryListLength = 10,
  isCacheDefaultValue = true,
  delCacheValue,
}: SetRemoteValuesBaseProps): Promise<CacheDataHistoryProps> => {
  const history = await onGetRemoteValuesBase(cacheHistoryDataKey)
  let options = history.options
  let defaultValue = newValue

  if (delCacheValue !== undefined) {
    options = options.filter((item) => item.value !== delCacheValue)
    defaultValue = history.defaultValue
  } else if (newValue && !options.some((item) => item.value === newValue)) {
    options = [{ value: newValue, label: newValue }, ...options].slice(0, Math.max(0, cacheHistoryListLength))
  }

  const data = { options, defaultValue: isCacheDefaultValue ? defaultValue : '' }
  try {
    await setRemoteValue(cacheHistoryDataKey, JSON.stringify(data))
    return { options, defaultValue }
  } catch (error) {
    yakitNotify('error', `${cacheHistoryDataKey}缓存字段保存数据出错:` + error)
    throw error
  }
}
