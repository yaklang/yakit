import { NoPaddingRoute } from '@/routes/newRoute'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Spin } from '@yakit-libs/yakit-ui'
import { useMap, useMemoizedFn } from 'ahooks'
import styles from './RenderSubPage.module.scss'
import type { RenderFuzzerSequenceProps, RenderSubPageProps } from './RenderSubPageType'
import PageItem from '../PageItem'
import { useFuzzerSequence } from '@/store/fuzzerSequence'
import { usePageInfo } from '@/store/pageInfo'
import { YakitRoute } from '@/enums/yakitRoute'
import { shallow } from 'zustand/shallow'
import type { MultipleNodeInfo } from '../MainOperatorContentType'
import type { WebFuzzerType } from '@/pages/fuzzer/WebFuzzerPage/WebFuzzerPageType'
import { SEQUENCE_GROUP_MAX_IDLE, SUB_PAGE_MAX_IDLE, useSubPageKeepAlive } from '@/utils/subPageKeepAlive'

const FuzzerSequenceWrapper = React.lazy(() => import('@/pages/fuzzer/WebFuzzerPage/FuzzerSequenceWrapper'))
const FuzzerSequence = React.lazy(() => import('@/pages/fuzzer/FuzzerSequence/FuzzerSequence'))

const EMPTY_FUZZER_SEQUENCE_LIST: never[] = []

/** 单个二级页签面板：display 切换不触发重渲染；仅 Web Fuzzer 后台超出上限后自动卸载 */
const RenderSubPagePanel = React.memo(
  ({ route, subItem, isSelected }: { route: YakitRoute; subItem: MultipleNodeInfo; isSelected: boolean }) => {
    const isFuzzerSubPage = route === YakitRoute.HTTPFuzzer
    const mounted = useSubPageKeepAlive({
      scope: `subpage:${route}`,
      id: isFuzzerSubPage ? subItem.id : '',
      active: isSelected,
      maxIdle: SUB_PAGE_MAX_IDLE,
    })
    if (isFuzzerSubPage && !mounted) return null
    return (
      <div
        id={subItem.id}
        tabIndex={isSelected ? 1 : -1}
        style={{
          display: isSelected ? '' : 'none',
          padding: NoPaddingRoute.includes(route) ? 0 : '8px 16px 13px 16px',
        }}
        className={styles['page-body']}
      >
        <React.Suspense fallback={null}>
          <PageItem routeKey={route} params={subItem.pageParams} />
        </React.Suspense>
      </div>
    )
  },
  (prev, next) =>
    prev.isSelected === next.isSelected &&
    prev.route === next.route &&
    prev.subItem.id === next.subItem.id &&
    prev.subItem.pageParams === next.subItem.pageParams,
)

export const RenderSubPage: React.FC<RenderSubPageProps> = React.memo(
  (props) => {
    const { renderSubPage, route, selectSubMenuId = '0' } = props
    const pageRenderListRef = useRef<Map<string, boolean>>(new Map<string, boolean>())
    const pageRenderList = useMemo(() => {
      const aliveIds = new Set(renderSubPage.map((item) => item.id))
      pageRenderListRef.current.forEach((_, key) => {
        if (!aliveIds.has(key)) pageRenderListRef.current.delete(key)
      })
      if (selectSubMenuId !== '0' && aliveIds.has(selectSubMenuId)) {
        pageRenderListRef.current.set(selectSubMenuId, true)
      }
      return pageRenderListRef.current
    }, [renderSubPage, selectSubMenuId])
    return (
      <>
        {renderSubPage.map((subItem) => {
          return (
            pageRenderList.get(subItem.id) && (
              <RenderSubPagePanel
                key={subItem.id}
                route={route}
                subItem={subItem}
                isSelected={selectSubMenuId === subItem.id}
              />
            )
          )
        })}
      </>
    )
  },
  (preProps, nextProps) => {
    if (preProps.renderSubPage !== nextProps.renderSubPage) {
      return false
    }
    if (preProps.selectSubMenuId !== nextProps.selectSubMenuId) {
      return false
    }
    if (preProps.route !== nextProps.route) {
      return false
    }
    return true
  },
)

type SequenceTabType = Extract<WebFuzzerType, 'sequence' | 'concurrency'>

/** 序列组后台超出上限后自动卸载，再进入时挂回 */
const FuzzerSequenceKeepAlive: React.FC<{
  groupId: string
  visible: boolean
  renderType: WebFuzzerType
  setType: (value: WebFuzzerType) => void
}> = ({ groupId, visible, renderType, setType }) => {
  const mounted = useSubPageKeepAlive({
    scope: 'fuzzer-sequence',
    id: groupId,
    active: visible,
    maxIdle: SEQUENCE_GROUP_MAX_IDLE,
  })
  if (!mounted) return null
  return (
    <div className={styles['fuzzer-sequence-list-item']} style={{ display: visible ? '' : 'none' }}>
      <React.Suspense fallback={<Spin />}>
        <FuzzerSequenceWrapper type={renderType}>
          <FuzzerSequence groupId={groupId} setType={setType} type={renderType} />
        </FuzzerSequenceWrapper>
      </React.Suspense>
    </div>
  )
}

/**
 * 序列 / 并发：懒加载；按 group 首次进入后保活（display:none）；
 * 序列↔并发共用同一实例（key 不含 type），切走配置时保留上一 mode 的 type，避免丢状态
 */
export const RenderFuzzerSequence: React.FC<RenderFuzzerSequenceProps> = React.memo((props) => {
  const { route, type, setType } = props
  const isWebFuzzerRoute = route === YakitRoute.HTTPFuzzer
  const isSequenceOrConcurrencyType = type === 'sequence' || type === 'concurrency'
  const [keepType, setKeepType] = useState<SequenceTabType>('sequence')

  const [pageSequenceRenderList, { set: setPageSequenceRenderList, get: getPageSequenceRenderList }] = useMap<
    string,
    boolean
  >(new Map<string, boolean>())
  const fuzzerSequenceList = useFuzzerSequence(
    (s) => (isWebFuzzerRoute ? s.fuzzerSequenceList : EMPTY_FUZZER_SEQUENCE_LIST),
    shallow,
  )
  const selectGroupId = usePageInfo(
    (s) => (isWebFuzzerRoute ? s.selectGroupId.get(YakitRoute.HTTPFuzzer) || '' : ''),
    shallow,
  )
  useEffect(() => {
    if (!isWebFuzzerRoute) return
    if (isSequenceOrConcurrencyType) {
      setKeepType(type)
    }
    updateRender(selectGroupId)
  }, [type, selectGroupId, isWebFuzzerRoute, isSequenceOrConcurrencyType])
  const updateRender = useMemoizedFn((id: string) => {
    if (getPageSequenceRenderList(id)) return
    if (isSequenceOrConcurrencyType && id !== '0') {
      setPageSequenceRenderList(id, true)
    }
  })

  /** 切到配置等 Tab 时仍传上一 mode，避免子组件被当成 config 重置 */
  const renderType: WebFuzzerType = isSequenceOrConcurrencyType ? type : keepType

  if (!isWebFuzzerRoute) {
    return null
  }

  return (
    <div
      className={styles['fuzzer-sequence-list']}
      tabIndex={isSequenceOrConcurrencyType ? 1 : -1}
      style={{ display: isSequenceOrConcurrencyType ? '' : 'none' }}
    >
      {fuzzerSequenceList.map(
        (ele) =>
          getPageSequenceRenderList(ele.groupId) && (
            <FuzzerSequenceKeepAlive
              key={ele.groupId}
              groupId={ele.groupId}
              visible={isSequenceOrConcurrencyType && selectGroupId === ele.groupId}
              renderType={renderType}
              setType={setType}
            />
          ),
      )}
    </div>
  )
})
