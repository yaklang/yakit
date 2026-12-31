import type { YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import type { UseFileTreeEvents } from '@/pages/ai-re-act/hooks/useFileTree'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import type { Dispatch, SetStateAction } from 'react'

export interface FileTreeSystemListWrapperProps {
  /** 侧边栏样式：AI Artifacts 展示文件总数；标题操作 hover 显示 */
  variant?: 'sidebar'
  path: HistoryItem[]
  title: string
  isOpen?: boolean
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  /** 是否撑满父容器高度，手风琴场景下应关闭 */
  fillHeight?: boolean
  /** 标题栏是否展示打开文件/文件夹按钮 */
  showTitleActions?: boolean
  /** 标题栏搜索：传入则展示搜索按钮 */
  onTitleSearch?: () => void
  /** 根节点右侧搜索：传入则在「我打开的文件」根上展示，点击后按该路径打开搜索 */
  onRootSearch?: (path: string) => void
  addedFilePaths?: string[]
  onRemoveAddedFile?: (path: string) => void
  selected?: FileNodeProps
  setSelected: (v?: FileNodeProps) => void
  onTreeDragStart?: () => void
  onTreeDragEnd?: () => void
  /** 覆盖标题栏打开文件，工作空间场景写入当前工作空间 */
  onOpenFile?: () => void
  /** 覆盖标题栏打开文件夹，工作空间场景写入当前工作空间 */
  onOpenFolder?: () => void
  /** 覆盖根节点移除，工作空间场景调用更新接口 */
  onRemoveRoot?: (path: string, element: HTMLDivElement | null) => void
  /** 根节点移除文案，默认「移除」 */
  removeRootLabel?: string
}

export interface FileTreeSystemListRef {
  onResetTreeList: () => void
  loadFolder: (path: string) => Promise<boolean>
  getDetailMap: UseFileTreeEvents['getDetailMap']
}

export interface FileTreeSystemListProps {
  ref?: FileTreeSystemListRef
  path: string
  isFolder?: boolean
  treeData?: FileNodeProps[]
  setTreeData?: Dispatch<SetStateAction<FileNodeProps[]>>
  isOpen?: boolean
  /** 撑满父容器并启用 Tree 虚拟滚动；默认 false，直连调用方需显式传入（多根场景勿开） */
  fillHeight?: boolean
  searchQuery?: string
  selected?: FileTreeSystemListWrapperProps['selected']
  setSelected: FileTreeSystemListWrapperProps['setSelected']
  onTreeDragStart?: FileTreeSystemListWrapperProps['onTreeDragStart']
  onTreeDragEnd?: FileTreeSystemListWrapperProps['onTreeDragEnd']
  onRootSearch?: FileTreeSystemListWrapperProps['onRootSearch']
  addedFilePaths?: FileTreeSystemListWrapperProps['addedFilePaths']
  onRemoveAddedFile?: FileTreeSystemListWrapperProps['onRemoveAddedFile']
  checkable?: boolean
  checkedKeys?: HistoryItem[]
  setCheckedKeys?: (v: boolean, nodeData: FileNodeProps) => void
  isShowRightMenu?: boolean
  treeMenuData?: (treeNode: FileNodeProps) => YakitMenuItemType[]
  handleTreeDropdown?: (treeNode: FileNodeProps, key: string) => void
  updateWatchTokenFun?: (token: string) => void
  onTreeNodeDelFun?: (path: string) => void
  onRemoveRoot?: (path: string, element: HTMLDivElement | null) => void
  removeRootLabel?: string
}
export interface FileTreeSystemItemProps {
  watchToken: string
  data: FileNodeProps
  isOpen?: boolean
  expanded?: boolean
  onResetTree?: () => void
  /**是否显示右键菜单 */
  isShowRightMenu?: boolean
  treeMenuData?: FileTreeSystemListProps['treeMenuData']
  handleTreeDropdown?: FileTreeSystemListProps['handleTreeDropdown']
  checkable?: boolean
  checked?: boolean
  setChecked?: (checked: boolean) => void
  selected?: FileTreeSystemListWrapperProps['selected']
  setSelected: FileTreeSystemListWrapperProps['setSelected']
  /** 根节点（depth===1）搜索回调；仅「我打开的文件」传入 */
  onRootSearch?: (path: string) => void
  addedFilePaths?: string[]
  onRemoveAddedFile?: (path: string) => void
  onRemoveRoot?: (path: string) => void
  removeRootLabel?: string
}

export interface FileInfo {
  path: string
  size: number
  isPlainText: boolean
  content: string
  language?: string
}

export enum FileListTileMenu {
  OpenFile = 'openFile',
  OpenFolder = 'openFolder',
  History = 'history',
}

export interface HistoryItem {
  path: string
  isFolder: boolean
}

export enum PathIncludeResult {
  Equal = 0, // 已打开相同路径
  OriginContains = 1, // 已打开的是父路径
  IncomingContains = 2, // 已打开的是子路径
  None = 3, // 无包含关系
  Error = 4, // 异常
}
