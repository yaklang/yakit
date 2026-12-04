import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import { v4 as uuidv4 } from 'uuid'
import { yakitNotify } from '@/utils/notification'
import i18n from '@/i18n/i18n'
import { FileTreeSearchType, type FileTreeSearchTypeValue } from '../constants'
import {
  cancelGrpcSearchFileContent,
  FILE_SEARCH_UNSUPPORTED_ENGINE,
  grpcSearchFileContent,
  mergeFileSearchItems,
} from '../utils'
import type { FileSearchFileItem } from '../type'
import type { selectSidebarTab } from '@/pages/ai-agent/hooks/useSidebarSession'

const t = i18n.getFixedT(null, 'aiAgent')

export interface UseFileContentSearchOptions {
  /** 搜索根路径列表（展示 / hasSearchPath） */
  roots: { path: string }[]
  /** 同一组候选路径在不同范围内可以解析为不同的搜索根。 */
  searchScope?: string
  currentTab?: ReturnType<typeof selectSidebarTab>
  /**
   * 发起搜索时解析实际根目录，例如合并 AI 产物的父子目录。
   */
  resolveRoots?: () => Promise<{ path: string }[]> | { path: string }[]
}

/**
 * @name 文件内容搜索（通用）
 * @description 按 roots / resolveRoots 调用 RequestYakURL op=search；
 * Enter 手动搜；搜索类型 / roots 变化且有关键字时自动重搜
 */
export const useFileContentSearch = (options: UseFileContentSearchOptions) => {
  const { roots, resolveRoots, currentTab, searchScope } = options
  const [searchType, setSearchType] = useState<FileTreeSearchTypeValue>(FileTreeSearchType.Keyword)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [results, setResults] = useState<FileSearchFileItem[]>([])
  const requestIdRef = useRef(0)
  const searchTokensRef = useRef<string[]>([])
  const submittedKeywordRef = useRef('')
  /** 静态文件树首次获得路径时只初始化，保留原有的手动搜索行为。 */
  const rootsReadyRef = useRef(false)
  const previousTabRef = useRef(currentTab)

  const rootsKey = useMemo(() => {
    const paths = roots.map((item) => item.path)
    if (searchScope !== undefined) paths.unshift(searchScope)
    return paths.join('\0')
  }, [searchScope, roots])
  const hasSearchPath = useMemo(() => roots.some((item) => !!item.path?.trim()), [rootsKey])

  const cancelInFlight = useMemoizedFn(() => {
    const tokens = searchTokensRef.current
    searchTokensRef.current = []
    tokens.forEach((token) => {
      void cancelGrpcSearchFileContent(token)
    })
  })

  const onCancelSearch = useMemoizedFn(() => {
    if (!loading) return
    cancelInFlight()
    requestIdRef.current += 1
    setLoading(false)
  })

  /** 关闭搜索面板时清空关键字与结果，并作废进行中请求 */
  const onReset = useMemoizedFn(() => {
    cancelInFlight()
    requestIdRef.current += 1
    setKeyword('')
    submittedKeywordRef.current = ''
    setResults([])
    setSearched(false)
    setLoading(false)
  })

  const runSearchWithPaths = useMemoizedFn((text: string, paths: string[], requestId: number) => {
    if (paths.length === 0) {
      searchTokensRef.current = []
      setResults([])
      setSearched(true)
      setLoading(false)
      return
    }
    const tokens = paths.map(() => uuidv4())
    searchTokensRef.current = tokens
    setLoading(true)
    setSearched(true)
    Promise.allSettled(
      paths.map((path, index) =>
        grpcSearchFileContent({
          path,
          keyword: text,
          regex: searchType === FileTreeSearchType.Regexp,
          token: tokens[index],
        }),
      ),
    ).then((all) => {
      if (requestId !== requestIdRef.current) return
      searchTokensRef.current = []
      setLoading(false)
      const items: FileSearchFileItem[] = []
      let firstError = ''
      all.forEach((settled) => {
        if (settled.status === 'fulfilled') items.push(...settled.value)
        else if (!firstError) {
          firstError = settled.reason instanceof Error ? settled.reason.message : String(settled.reason ?? '')
        }
      })
      setResults(mergeFileSearchItems(items))
      if (firstError) {
        const message =
          firstError === FILE_SEARCH_UNSUPPORTED_ENGINE
            ? t('FileTreeSearch.engineUnsupported')
            : `${t('FileTreeSearch.searchFailed')}: ${firstError}`
        yakitNotify('error', message)
      }
    })
  })

  const onSearch = useMemoizedFn((value?: string) => {
    const text = value ?? keyword
    submittedKeywordRef.current = text
    cancelInFlight()
    const requestId = ++requestIdRef.current
    setResults([])

    if (text.length === 0) {
      setLoading(false)
      setSearched(false)
      return
    }

    setLoading(true)
    setSearched(true)

    const applyPaths = (list: { path: string }[]) => {
      if (requestId !== requestIdRef.current) return
      const paths = list.map((item) => item.path?.trim()).filter(Boolean) as string[]
      runSearchWithPaths(text, paths, requestId)
    }

    if (!resolveRoots) {
      applyPaths(roots)
      return
    }

    Promise.resolve(resolveRoots())
      .then(applyPaths)
      .catch((err) => {
        if (requestId !== requestIdRef.current) return
        searchTokensRef.current = []
        setLoading(false)
        setResults([])
        const message = err instanceof Error ? err.message : String(err ?? '')
        yakitNotify('error', `${t('FileTreeSearch.searchFailed')}: ${message}`)
      })
  })

  useLayoutEffect(() => {
    // 页签和路径同时变化时，由下方的页签副作用统一发起搜索。
    if (previousTabRef.current !== currentTab) return
    if (!resolveRoots && !rootsReadyRef.current) {
      rootsReadyRef.current = Boolean(rootsKey)
      return
    }
    const text = resolveRoots ? submittedKeywordRef.current : keyword
    if (text) onSearch(text)
  }, [searchType, rootsKey])

  // 在新页签绘制前作废旧请求，包括尚在解析路径、还没有取消 token 的请求。
  useLayoutEffect(() => {
    if (previousTabRef.current === currentTab) return
    previousTabRef.current = currentTab
    onSearch(currentTab ? submittedKeywordRef.current : '')
  }, [currentTab])

  useEffect(() => {
    return () => {
      cancelInFlight()
      requestIdRef.current += 1
    }
  }, [cancelInFlight])

  return {
    keyword,
    setKeyword,
    searchType,
    setSearchType,
    loading,
    searched,
    hasSearchPath,
    results,
    onSearch,
    onCancelSearch,
    onReset,
  }
}
