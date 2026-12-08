import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MinusSquareOutlined, PlusSquareOutlined } from '@ant-design/icons'
import { Virtuoso } from 'react-virtuoso'
import styles from './ReportExtendCard.module.scss'
import { YakEditor } from '@/utils/editors'
import { SafeMarkdown } from './markdownRender'
import { ReportPreviewScope, useReportPreviewState } from './previewState'

interface FoldHoleCardItemProps {
  [key: string]: any
}

export interface FoldHoleCardProps {
  data: FoldHoleCardItemProps
}

const MIN_CODE_EDITOR_HEIGHT = 72
const MAX_CODE_EDITOR_HEIGHT = 300
const VIRTUAL_DETAIL_THRESHOLD = 30
type ReportEditor = Parameters<NonNullable<React.ComponentProps<typeof YakEditor>['editorDidMount']>>[0]
type ReportEditorModel = ReturnType<ReportEditor['getModel']>

const ReportCodeEditor: React.FC<{ value: string }> = ({ value }) => {
  const [height, setHeight] = useState(MIN_CODE_EDITOR_HEIGHT)
  const contentSizeListener = useRef<{ dispose: () => void }>()
  const editorModel = useRef<ReportEditorModel>()

  const handleEditorMount = useCallback((editor: ReportEditor) => {
    editorModel.current = editor.getModel()

    const updateHeight = () => {
      // 使用 Monaco 的实际内容高度，视觉换行和字号变化也会触发布局更新。
      const contentHeight = Math.ceil(editor.getContentHeight())
      setHeight(Math.min(MAX_CODE_EDITOR_HEIGHT, Math.max(MIN_CODE_EDITOR_HEIGHT, contentHeight)))
    }

    contentSizeListener.current?.dispose()
    // 报告仅用于浏览：保留选择、复制和滚动，关闭会造成内容变更的入口。
    editor.updateOptions({
      contextmenu: false,
      domReadOnly: true,
      dropIntoEditor: { enabled: false },
    })
    contentSizeListener.current = editor.onDidContentSizeChange(updateHeight)
    updateHeight()
  }, [])

  useEffect(
    () => () => {
      // 折叠项卸载时释放 Monaco 监听，避免反复展开累积回调。
      contentSizeListener.current?.dispose()
      const model = editorModel.current
      editorModel.current = undefined
      // react-monaco-editor 会在销毁编辑器后再取 model；若取不到，由此处释放本实例独立创建的 model。
      if (model && !model.isDisposed()) model.dispose()
    },
    [],
  )

  return (
    <div className={styles['code-editor']} style={{ height }}>
      <YakEditor value={value} readOnly noMiniMap renderLineHighlight="none" editorDidMount={handleEditorMount} />
    </div>
  )
}

export const FoldHoleCard: React.FC<FoldHoleCardProps> = (props) => {
  const { data } = props
  const [extendItem, setExtendItem] = useReportPreviewState<boolean>('expanded', false)
  const dataSource = useMemo(() => {
    const newArr = (Object.entries(data) || []).filter((item) => typeof item[1] !== 'string')
    newArr.sort(function (a, b) {
      return a[1].sort - b[1].sort
    })
    return newArr
  }, [data])

  return (
    <div className={styles['fold-hole']}>
      {dataSource.map((item: any) => {
        const content = item[1].value
        if (item[1]?.fold) {
          return (
            <div key={item[0]} className={styles['fold-hole-title']} onClick={() => setExtendItem(!extendItem)}>
              {extendItem ? <MinusSquareOutlined /> : <PlusSquareOutlined />}
              <SafeMarkdown source={`#### ${content}`} />
            </div>
          )
        }
      })}
      {extendItem && (
        <div className={styles['card-content']}>
          {dataSource.map((item: any) => {
            const title = item[0]
            const content = item[1].value
            if (item[1]?.type === 'code') {
              return (
                <div key={title} className={styles['fold-hole-code']}>
                  <div className={styles['title']}>
                    {title}：{!content ? '-' : ''}
                  </div>
                  <div className={styles['content']}>{content ? <ReportCodeEditor value={content} /> : ''}</div>
                </div>
              )
            } else {
              return (
                <div key={title} className={styles['fold-hole-item']}>
                  <div className={styles['title']}>{title}：</div>
                  <div className={styles['content']}>{content ? <SafeMarkdown source={content} /> : '-'}</div>
                </div>
              )
            }
          })}
        </div>
      )}
    </div>
  )
}

interface FoldRuleCardItemProps {
  data: any[]
  title: string
}

interface FoldRuleCardProps {
  content: FoldRuleCardItemProps
}

export const FoldRuleCard: React.FC<FoldRuleCardProps> = (props) => {
  const { content } = props
  const { title } = content
  const data = Array.isArray(content.data) ? content.data : []
  const [extendItem, setExtendItem] = useReportPreviewState<boolean>('expanded', false)
  const [scrollTop, setScrollTop] = useReportPreviewState<number>('scroll-top', 0)
  const scrollerRef = useRef<HTMLElement | Window | null>(null)
  const renderItem = useCallback(
    (index: number, item: any) => (
      <ReportPreviewScope id={`detail-${index}`}>
        <div className={styles['rule-risk-item']}>
          <FoldHoleCard data={item} />
        </div>
      </ReportPreviewScope>
    ),
    [],
  )

  const saveScrollPosition = useCallback(() => {
    if (!(scrollerRef.current instanceof HTMLElement)) return
    setScrollTop(scrollerRef.current.scrollTop)
  }, [setScrollTop])
  const handleScrollerRef = useCallback(
    (element: HTMLElement | Window | null) => {
      if (element) {
        scrollerRef.current = element
        return
      }
      // 外层虚拟列表可能在滚动结束回调前卸载当前块，ref 释放前先保存实际位置。
      saveScrollPosition()
      scrollerRef.current = null
    },
    [saveScrollPosition],
  )
  const handleScrolling = useCallback(
    (scrolling: boolean) => {
      if (!scrolling) saveScrollPosition()
    },
    [saveScrollPosition],
  )

  return (
    <div className={styles['rule-risk']}>
      <div className={styles['rule-risk-title']} onClick={() => setExtendItem(!extendItem)}>
        {extendItem ? <MinusSquareOutlined size={12} /> : <PlusSquareOutlined size={12} />}
        <SafeMarkdown source={`#### ${title} (共${data.length}个)`} />
      </div>
      {extendItem && (
        <div className={styles['rule-risk-content']}>
          {data.length > VIRTUAL_DETAIL_THRESHOLD ? (
            <Virtuoso
              className={styles['rule-risk-virtual-list']}
              data={data}
              computeItemKey={(index) => index}
              increaseViewportBy={240}
              initialScrollTop={scrollTop}
              scrollerRef={handleScrollerRef}
              isScrolling={handleScrolling}
              itemContent={renderItem}
            />
          ) : (
            data.map((item, index) => (
              <ReportPreviewScope key={index} id={`detail-${index}`}>
                <div className={styles['rule-risk-item']}>
                  <FoldHoleCard data={item} />
                </div>
              </ReportPreviewScope>
            ))
          )}
        </div>
      )}
    </div>
  )
}
