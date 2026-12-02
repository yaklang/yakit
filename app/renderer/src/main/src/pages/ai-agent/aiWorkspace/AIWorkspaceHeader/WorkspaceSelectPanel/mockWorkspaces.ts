import type { WorkspaceItem } from '../type'

/** 预览下拉用的假数据，接好真实工作空间后删掉 */
export const MOCK_WORKSPACES: WorkspaceItem[] = [
  { id: 'ws-redhaze', name: '红队演练 · redhaze', folderCount: 2, sessionCount: 1, activeCount: 1 },
  { id: 'ws-yak', name: 'Yak 联调开发', folderCount: 3, sessionCount: 2, activeCount: 2 },
  { id: 'ws-empty', name: '空白工作空间', folderCount: 0, sessionCount: 0, activeCount: 0 },
  { id: 'ws-default', name: '默认空间', folderCount: 2, sessionCount: 3, activeCount: 0 },
]
