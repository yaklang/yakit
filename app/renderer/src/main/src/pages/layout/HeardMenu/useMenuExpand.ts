import { useEffect, useState } from 'react'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { CodeGV } from '@/yakitGV'

export const useMenuExpand = () => {
  const [expanded, setExpanded] = useState<boolean>()
  useEffect(() => {
    getRemoteValue(CodeGV.MenuExpand)
      .then((value) => {
        // 等待读取期间用户可能已切换，优先保留手动选择。
        const initial = value !== 'false'
        setExpanded((current) => current ?? initial)
      })
      .catch((error) => console.warn('读取菜单展开状态失败', error))
  }, [])

  const saveExpanded = (next: boolean) => {
    setExpanded(next)
    setRemoteValue(CodeGV.MenuExpand, String(next)).catch((error) => console.warn('保存菜单展开状态失败', error))
  }

  return [expanded ?? true, saveExpanded] as const
}
