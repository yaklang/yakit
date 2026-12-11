import type React from 'react'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import type { ReportItemRenderProp } from './render'
import { Pagination, Table, Tooltip } from 'antd'
import { MinusSquareOutlined, PlusSquareOutlined } from '@ant-design/icons'
import classNames from 'classnames'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import styles from './jsonTableRender.module.scss'
import { useReportPreviewState } from './previewState'

const PREVIEW_TABLE_MAX_HEIGHT = 400
// 为表头预留 40px，滚动仅限制浏览区域，不截断数据或影响完整报告导出。
const PREVIEW_TABLE_SCROLL = { y: PREVIEW_TABLE_MAX_HEIGHT - 40 }
const VIRTUAL_TABLE_THRESHOLD = 50
const MERGED_TABLE_PAGE_ROWS = 100
const VIRTUAL_TABLE_ROW_HEIGHT = 28

const useVirtualTablePosition = (key: string) => {
  const [scrollTop, setScrollTop] = useReportPreviewState(`${key}-scroll-top`, 0)
  const latestScrollTop = useRef(scrollTop)
  const handleScrollCapture = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    // 只记录真实纵向视口的位置，避免样式模块变化或横向子区域滚动干扰恢复。
    if (event.target instanceof HTMLElement && event.target.dataset.tableVirtualScroll === 'true') {
      latestScrollTop.current = event.target.scrollTop
    }
  }, [])
  useLayoutEffect(
    () => () => {
      setScrollTop(latestScrollTop.current)
    },
    [setScrollTop],
  )
  return { onScrollCapture: handleScrollCapture, scrollToIndex: Math.floor(scrollTop / VIRTUAL_TABLE_ROW_HEIGHT) }
}

const useNativeTablePosition = (key: string) => {
  const [scrollTop, setScrollTop] = useReportPreviewState(`${key}-scroll-top`, 0)
  const wrapperRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    const body = wrapper?.querySelector<HTMLElement>('.ant-table-body')
    if (!wrapper || !body) return
    // 按实际溢出判断，兼容长文本换行、折叠和窗口缩放；短表同时移除表头滚动条占位。
    const updateOverflow = () => {
      wrapper.dataset.reportScrollable = String(body.scrollHeight > body.clientHeight)
    }
    updateOverflow()
    const observer = new ResizeObserver(updateOverflow)
    observer.observe(body)
    const table = body.querySelector('table')
    if (table) observer.observe(table)
    return () => {
      observer.disconnect()
      delete wrapper.dataset.reportScrollable
    }
  })
  useLayoutEffect(() => {
    const body = wrapperRef.current?.querySelector<HTMLElement>('.ant-table-body')
    if (!body) return
    body.scrollTop = scrollTop
    return () => setScrollTop(body.scrollTop)
  }, [scrollTop, setScrollTop])
  return wrapperRef
}

const VirtualCell: React.FC<{ value: unknown; color?: string }> = ({ value, color }) => {
  const content = value === null || value === undefined ? '' : String(value)
  return (
    <Tooltip title={content || undefined}>
      <div className={styles['virtual-cell-content']} style={color ? { color } : undefined}>
        {content}
      </div>
    </Tooltip>
  )
}

const normalizeReportRows = (data: any) => {
  const header: string[] = []
  const rows: any[] = []
  if (!Array.isArray(data)) return { header, rows }
  data.forEach((item, index) => {
    const fields: any[] = Object.entries(item)
    fields.sort((a: any, b: any) => a[1].sort - b[1].sort)
    const row: any = { key: index }
    fields.forEach((field, fieldIndex) => {
      if (index === 0) header.push(field[0])
      row[`name-${fieldIndex}`] = field[1]
    })
    rows.push(row)
  })
  return { header, rows }
}

const reportVirtualColumns = (header: string[], onCollapse?: () => void) =>
  header.map((title, index) => ({
    title,
    dataKey: `name-${index}`,
    render: (text: any) => <VirtualCell value={text?.value} color={text?.color} />,
    beforeIconExtra:
      index === 0 && onCollapse ? (
        <MinusSquareOutlined aria-label="收起表格" className={styles['virtual-fold-trigger']} onClick={onCollapse} />
      ) : undefined,
  }))

const ReportVirtualTable: React.FC<{
  header: string[]
  data: any[]
  stateKey: string
  onCollapse?: () => void
}> = ({ header, data, stateKey, onCollapse }) => {
  const position = useVirtualTablePosition(stateKey)
  return (
    <div className={styles['virtual-report-table']} onScrollCapture={position.onScrollCapture}>
      <TableVirtualResize
        isRefresh={false}
        loading={false}
        titleHeight={0}
        isShowTitle={false}
        renderKey="key"
        data={data}
        pagination={{ total: data.length, limit: data.length, page: 1, onChange: () => {} }}
        columns={reportVirtualColumns(header, onCollapse)}
        containerClassName={styles['virtual-table-scroll-container']}
        scrollToIndex={position.scrollToIndex}
        useUpAndDown={false}
      />
    </div>
  )
}

export interface JSONTableRenderProp extends ReportItemRenderProp {}

export const JSONTableRender: React.FC<JSONTableRenderProp> = (props) => {
  const position = useVirtualTablePosition('json-table')
  const { header, data } = useMemo(() => {
    try {
      const parsed = JSON.parse(props.item.content) as { header?: unknown; data?: unknown }
      if (!Array.isArray(parsed.header) || !Array.isArray(parsed.data)) return { header: [], data: [] }
      const header = parsed.header.map(String)
      const data = parsed.data.flatMap((row, _index) => {
        if (!Array.isArray(row)) return []
        const item: Record<string, unknown> = { _index }
        header.forEach((name, index) => {
          item[name] = index < row.length ? row[index] : ''
        })
        return [item]
      })
      return { header, data }
    } catch {
      return { header: [], data: [] }
    }
  }, [props.item.content])

  return (
    // 虚拟表格需要明确的父容器高度；28px 行高加表头、底部状态区及边框，小表按内容收缩。
    <div
      onScrollCapture={position.onScrollCapture}
      style={{ height: Math.min(PREVIEW_TABLE_MAX_HEIGHT, Math.max(120, data.length * 28 + 64)), minWidth: 0 }}
    >
      <TableVirtualResize
        isRefresh={false}
        loading={false}
        titleHeight={42}
        isShowTitle={false}
        renderKey="_index"
        data={data}
        pagination={{
          total: data.length,
          limit: 20,
          page: 1,
          onChange: () => {},
        }}
        columns={header.map((i) => {
          return { title: i, dataKey: i, ellipsis: true, render: (text: unknown) => <VirtualCell value={text} /> }
        })}
        containerClassName={styles['virtual-table-scroll-container']}
        scrollToIndex={position.scrollToIndex}
        useUpAndDown={false}
      />
    </div>
  )
}

export const FoldTable: React.FC<RiskTableProp> = (props) => {
  const { data: datas } = props
  const { data } = datas
  const { header, rows: dataSource } = useMemo(() => normalizeReportRows(data), [data])
  const [extendItem, setExtendItem] = useReportPreviewState('fold-table-expanded', true)
  const tableWrapperRef = useNativeTablePosition('fold-table')

  const columns = useMemo(() => {
    const initColumns: { title: any; dataIndex: string; key: string }[] = (header as string[]).map((item, index) => {
      return {
        title: () => {
          if (index === 0) {
            return (
              <div>
                {extendItem ? <MinusSquareOutlined /> : <PlusSquareOutlined />}
                <span style={{ paddingLeft: 4 }}>{item}</span>
              </div>
            )
          }
          return item
        },
        dataIndex: `name-${index}`,
        key: `name-${index}`,
        render: (text: any) => {
          return <div style={text?.color ? { color: text.color } : {}}>{text?.value}</div>
        },
      }
    })
    return initColumns
  }, [header, extendItem])

  const headerRow = { onClick: () => setExtendItem((expanded) => !expanded) }
  if (extendItem && dataSource.length > VIRTUAL_TABLE_THRESHOLD) {
    return <ReportVirtualTable header={header} data={dataSource} stateKey="fold-table" onCollapse={headerRow.onClick} />
  }
  return (
    <div
      ref={tableWrapperRef}
      className={classNames({
        [styles['fold-table']]: !extendItem,
      })}
    >
      <Table
        className={styles['risk-table']}
        scroll={extendItem ? PREVIEW_TABLE_SCROLL : undefined}
        tableLayout="fixed"
        bordered={true}
        columns={columns}
        dataSource={extendItem ? dataSource : []}
        pagination={false}
        onHeaderRow={() => headerRow}
      ></Table>
    </div>
  )
}

export interface ReportTableProp {
  data: any
}

export const ReportMergeTable: React.FC<ReportTableProp> = (props) => {
  const { data: content } = props
  const { header, pages } = useMemo(() => {
    const header: string[] = []
    const groups = new Map<unknown, any[][]>()
    if (Array.isArray(content.data)) {
      content.data.forEach((item, index) => {
        const fields = Object.entries(item).sort((a: any, b: any) => a[1].sort - b[1].sort)
        const row = fields.map((field: any) => field[1]?.value ?? '')
        if (index === 0) fields.forEach((field) => header.push(field[0]))
        const group = groups.get(row[0]) || []
        group.push(row)
        groups.set(row[0], group)
      })
    }
    // 分页只在分组边界切开，确保任何一页中的 rowSpan 都完整有效。
    const pages: any[][][] = [[]]
    for (const group of groups.values()) {
      const page = pages[pages.length - 1]
      const pageRows = page.reduce((total, rows) => total + rows.length, 0)
      if (page.length && pageRows + group.length > MERGED_TABLE_PAGE_ROWS) pages.push([])
      pages[pages.length - 1].push(group)
    }
    return { header, pages }
  }, [content.data])
  const [storedPage, setStoredPage] = useReportPreviewState('merged-table-page', 1)
  const page = Math.min(Math.max(storedPage, 1), Math.max(pages.length, 1))
  const tableWrapperRef = useNativeTablePosition(`merged-table-page-${page}`)
  const groups = pages[page - 1] || []
  const newData = groups.flat()
  const rowSpans = groups.flatMap((group) => [group.length, ...Array(Math.max(0, group.length - 1)).fill(0)])

  const columns: { title: string; dataIndex: string; key: string }[] = (header as string[]).map((item, index) => {
    if (index === 0) {
      return {
        title: item,
        dataIndex: `name-${index}`,
        key: `name-${index}`,
        onCell: (_record: any, rowIndex?: number) => ({ rowSpan: rowSpans[rowIndex ?? 0] }),
      }
    }
    return {
      title: item,
      dataIndex: `name-${index}`,
      key: `name-${index}`,
    }
  })
  const dataSource = (newData as string[][]).map((item, index) => {
    const info: { [key: string]: any } = {
      key: `${index}`,
    }
    for (const i in item) {
      info[`name-${i}`] = item[i]
    }
    return info
  })

  return (
    <div ref={tableWrapperRef} className={styles['merged-table-wrapper']}>
      <Table
        className={classNames(styles['risk-table'])}
        scroll={PREVIEW_TABLE_SCROLL}
        tableLayout="fixed"
        bordered={true}
        columns={columns}
        dataSource={dataSource}
        pagination={false}
      ></Table>
      {pages.length > 1 && (
        <Pagination
          className={styles['merged-table-pagination']}
          size="small"
          current={page}
          pageSize={1}
          total={pages.length}
          showSizeChanger={false}
          onChange={(nextPage) => setStoredPage(nextPage)}
        />
      )}
    </div>
  )
}

interface DataProps {
  data: any[]
  type: string
}

interface RiskTableProp {
  data: DataProps
}

export const RiskTable: React.FC<RiskTableProp> = (props) => {
  const { data: datas } = props
  const { data } = datas

  const { header, rows: dataSource } = useMemo(() => normalizeReportRows(data), [data])
  const tableWrapperRef = useNativeTablePosition('risk-table')

  const columns = useMemo(() => {
    const initColumns: { title: string; dataIndex: string; key: string }[] = (header as string[]).map((item, index) => {
      return {
        title: item,
        dataIndex: `name-${index}`,
        key: `name-${index}`,
        render: (text: any) => {
          return <div style={text?.color ? { color: text.color } : {}}>{text?.value}</div>
        },
      }
    })
    return initColumns
  }, [header])

  if (dataSource.length > VIRTUAL_TABLE_THRESHOLD) {
    return <ReportVirtualTable header={header} data={dataSource} stateKey="risk-table" />
  }
  return (
    <div ref={tableWrapperRef}>
      <Table
        className={classNames(styles['risk-table'])}
        scroll={PREVIEW_TABLE_SCROLL}
        tableLayout="fixed"
        bordered={true}
        columns={columns}
        dataSource={dataSource}
        pagination={false}
      ></Table>
    </div>
  )
}
