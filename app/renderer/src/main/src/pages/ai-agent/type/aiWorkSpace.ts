import type { PaginationSchema } from '@/pages/invoker/schema'

/**
 * AI 工作区。Directories 为绝对路径，删除工作区不会删除磁盘文件。
 * 主进程 grpc 把 int64 按字符串解码。查询和写操作在 grpc 适配层转回 number 后再返回。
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

/** 显式传 0 表示解绑，省略目标不能解绑。 */
export type SessionWorkspaceTarget =
  | { WorkSpaceId: number; NewWorkSpace?: never }
  | { NewWorkSpace: Pick<AIWorkSpace, 'Name' | 'Directories'>; WorkSpaceId?: never }

export type MoveAISessionWorkSpaceRequest = {
  SessionID: string
  ExpectedWorkSpaceId: number
} & SessionWorkspaceTarget

/** Create / Update / Delete 的写操作结果。CreateID 仅创建时有效。 */
export interface AIWorkSpaceOperateMessage {
  TableName: string
  Operation: string
  EffectRows: number
  ExtraMessage?: string
  CreateID: number
}
