import type React from 'react'
import { useEffect, useMemo, useState } from 'react'
import type { ReportItemRenderProp } from './render'
import { Table } from 'antd'
import { MinusSquareOutlined, PlusSquareOutlined } from '@ant-design/icons'
import classNames from 'classnames'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import styles from './jsonTableRender.module.scss'

const PREVIEW_TABLE_MAX_HEIGHT = 400
// 为表头预留 40px，滚动仅限制浏览区域，不截断数据或影响完整报告导出。
const PREVIEW_TABLE_SCROLL = { y: PREVIEW_TABLE_MAX_HEIGHT - 40 }

export interface JSONTableRenderProp extends ReportItemRenderProp {}

export const JSONTableRender: React.FC<JSONTableRenderProp> = (props) => {
  const [header, setHeader] = useState<string[]>([])
  const [data, setData] = useState<object[]>([])

  useEffect(() => {
    try {
      const _data = JSON.parse(props.item.content) as { header: string[]; data: string[][] }
      const { header, data } = _data
      setHeader(header)
      setData(
        data
          .map((i, _index) => {
            const obj = { _index }
            for (let pIndex = 0; pIndex < header.length; pIndex++) {
              if (i === null || i === undefined) {
                return { _index: -1 }
              }
              if (pIndex >= i.length) {
                obj[header[pIndex]] = ''
              } else {
                obj[header[pIndex]] = i[pIndex]
              }
            }
            return obj
          })
          .filter((i) => i._index >= 0) as object[],
      )
    } catch (e) {
      console.info(e)
    }
  }, [props.item])

  return (
    // 虚拟表格需要明确的父容器高度；28px 行高加表头、底部状态区及边框，小表按内容收缩。
    <div style={{ height: Math.min(PREVIEW_TABLE_MAX_HEIGHT, Math.max(120, data.length * 28 + 64)), minWidth: 0 }}>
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
          return { title: i, dataKey: i, ellipsis: true }
        })}
        useUpAndDown={false}
      />
    </div>
  )
}

export const FoldTable: React.FC<RiskTableProp> = (props) => {
  const { data: datas } = props
  const { data } = datas

  const [header, setHeader] = useState<string[]>([])
  const [dataSource, setDataSource] = useState<any[]>([])
  const [extendItem, setExtendItem] = useState<boolean>(true)
  useEffect(() => {
    // 每次从当前数据重建，避免 StrictMode 重复初始化或切换报告后累积旧行。
    const tableData: any[] = []
    const header: string[] = []
    if (Array.isArray(data)) {
      data.map((item, index) => {
        const newArr: any = Object.entries(item)
        newArr.sort(function (a: any, b: any) {
          return a[1].sort - b[1].sort
        })
        const itemData: any = { key: index }
        newArr.map((itemIn: any[], indexIn: number) => {
          if (index === 0) {
            header.push(itemIn[0])
          }
          itemData[`name-${indexIn}`] = itemIn[1]
        })
        tableData.push(itemData)
      })
    }
    setHeader(header)
    setDataSource(extendItem ? tableData : [])
  }, [data, extendItem])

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

  const headerRow = {
    onClick: () => {
      setExtendItem(!extendItem)
    },
  }
  return (
    <div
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
        dataSource={dataSource}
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

  const header: string[] = []
  const data: any[] = []
  if (Array.isArray(content.data)) {
    content.data.map((item, index) => {
      const newArr = Object.entries(item)
      newArr.sort(function (a: any, b: any) {
        return a[1].sort - b[1].sort
      })
      const itemData: any[] = []
      newArr.map((itemIn: any) => {
        if (index === 0) {
          header.push(itemIn[0])
        }
        itemData.push(itemIn[1]?.value ?? '')
      })
      data.push(itemData)
    })
  }

  let newData: string[][] = []
  const result = data.reduce((acc, item) => {
    const key = item[0]
    if (!acc[key]) {
      acc[key] = []
    }
    acc[key].push(item)
    return acc
  }, Object.create(null))
  const sortedArr = Object.values(result)
  // 合并范围按分组一次计算，单元格通过 onCell 读取，避免每次渲染重复扫描全部行。
  const rowSpans: number[] = []
  sortedArr.map((item) => {
    if (Array.isArray(item)) {
      newData = [...newData, ...item]
      rowSpans.push(item.length, ...Array(Math.max(0, item.length - 1)).fill(0))
    }
  })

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
    <div>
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

  const [header, setHeader] = useState<string[]>([])
  const [dataSource, setDataSource] = useState<any[]>([])
  useEffect(() => {
    const header: string[] = []
    const tableData: any[] = []
    data.map((item, index) => {
      const newArr: any = Object.entries(item)
      newArr.sort(function (a: any, b: any) {
        return a[1].sort - b[1].sort
      })
      // 报告行按原始顺序展示，以行序号区分内容相同的记录。
      const itemData: any = { key: index }
      newArr.map((itemIn: any[], indexIn: number) => {
        if (index === 0) {
          header.push(itemIn[0])
        }
        itemData[`name-${indexIn}`] = itemIn[1]
      })
      tableData.push(itemData)
    })
    // console.log("tableData", tableData);
    setHeader(header)
    setDataSource(tableData)
  }, [data])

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

  return (
    <div>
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
