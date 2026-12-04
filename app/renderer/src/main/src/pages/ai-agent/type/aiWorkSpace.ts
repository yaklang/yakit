import type { PaginationSchema } from '@/pages/invoker/schema'

/**
 * AI 工作区。Directories 为绝对路径，删除工作区不会删除磁盘文件。
 * 主进程 grpc 把 int64 按字符串解码（longs: String），Id / CreatedAt / UpdatedAt，以及查询 Total、写结果 CreateID，运行时可能是字符串。调用处用 String() / Number() 转换，这里仍按数字语义标注。
 */
export interface AIWorkSpace {
  Id: number
  /** 全局唯一 */
  Name: string
  Directories: string[]
  /** Unix 秒 */
  CreatedAt?: number
  /** Unix 秒 */
  UpdatedAt?: number
}

/** 查询过滤。Id、Name 精确匹配，Keyword 模糊匹配 Name 和 Directories。 */
export interface AIWorkSpaceFilter {
  Id?: number[]
  Name?: string[]
  Keyword?: string
}

export interface QueryAIWorkSpaceRequest {
  Pagination: PaginationSchema
  Filter?: AIWorkSpaceFilter
}

export interface QueryAIWorkSpaceResponse {
  Pagination: PaginationSchema
  Data: AIWorkSpace[]
  Total: number
}

/** Create / Update / Delete 的写操作结果。CreateID 仅创建时有效。 */
export interface AIWorkSpaceOperateMessage {
  TableName: string
  Operation: string
  EffectRows: number
  ExtraMessage?: string
  CreateID: number
}
