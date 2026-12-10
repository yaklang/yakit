export interface WorkspaceItem {
  id: string
  name: string
  directories: string[]
  folderCount: number
  /** 查询接口暂不返回会话数，有值时才展示 */
  sessionCount?: number
  activeCount?: number
}
