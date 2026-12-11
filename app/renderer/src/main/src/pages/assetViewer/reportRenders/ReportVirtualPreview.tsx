import { memo, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Virtuoso } from 'react-virtuoso'
import type { ReportItem } from './schema'
import { ReportPreviewScope, ReportPreviewStateProvider } from './previewState'
import { splitPreviewMarkdown } from './previewMarkdown'
import styles from './ReportVirtualPreview.module.scss'

export type PreviewBlock = { id: string; item: ReportItem }

export const buildPreviewBlocks = (items: ReportItem[]): PreviewBlock[] =>
  items.flatMap((item, sourceIndex) => {
    if (item.type === 'raw') {
      try {
        let content = JSON.parse(item.content)
        if (typeof content === 'string') content = JSON.parse(content)
        // 不可见的封面和空项不能进入高度测量；原始报告仍完整交给导出。
        if (content && (content.type === 'report-cover' || !content.type)) return []
      } catch {
        // 非法内容保留给现有回退组件展示，不能在预览投影阶段静默丢弃。
      }
    }
    if (item.type === 'markdown') {
      if (!item.content.trim()) return []
      return splitPreviewMarkdown(item.content).map((content, part) => ({
        id: `${sourceIndex}/markdown-${part}`,
        item: { ...item, content },
      }))
    }
    return [{ id: String(sourceIndex), item }]
  })

type ReportVirtualPreviewProps = {
  items: ReportItem[]
  renderItem: (item: ReportItem) => ReactNode
}

const PreviewItem = memo(
  ({ block, renderItem }: { block: PreviewBlock; renderItem: ReportVirtualPreviewProps['renderItem'] }) => (
    <ReportPreviewScope id={block.id}>
      <div className={styles['preview-block']} data-report-block={block.id}>
        {renderItem(block.item)}
      </div>
    </ReportPreviewScope>
  ),
)

export const ReportVirtualPreview = ({ items, renderItem }: ReportVirtualPreviewProps) => {
  const blocks = useMemo(() => buildPreviewBlocks(items), [items])
  return (
    <ReportPreviewStateProvider revision={items}>
      <Virtuoso
        className={styles['report-scroll']}
        data={blocks}
        computeItemKey={(_index, block) => block.id}
        defaultItemHeight={300}
        increaseViewportBy={{ top: 400, bottom: 600 }}
        itemContent={(_index, block) => <PreviewItem block={block} renderItem={renderItem} />}
      />
    </ReportPreviewStateProvider>
  )
}
