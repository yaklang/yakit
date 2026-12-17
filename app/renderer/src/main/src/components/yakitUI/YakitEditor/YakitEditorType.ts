import type { ReactElement } from 'react'
import type * as monacoEditor from 'monaco-editor/esm/vs/editor/editor.api'
import type { EditorMenuItemType } from './EditorMenu'
import type { EditorDetailInfoProps } from '@/pages/fuzzer/HTTPFuzzerEditorMenu'
import type { Selection } from '@/pages/yakRunner/RunnerTabs/RunnerTabsType'
import { type Theme } from '@/hook/useTheme'
import type { YakParamProps } from '@/pages/plugins/pluginsType'
import type { ContextMenuHttpsState } from '@/pages/manageRightClickPlugins/types'
import type { LargeRequestReplacementMarker } from '@/pages/mitm/MITMManual/largeMultipartReplacement'

/** 右键插件(context-menu)数据包编辑器上下文：感知另一侧内容与来源信息 */
export interface ContextMenuPacketEditorConfig {
  /** 当前编辑器角色，未传时按内容嗅探（状态行开头为 response） */
  role?: 'request' | 'response'
  /** 另一侧数据包内容 */
  peerValue?: string
  /** 另一侧数据包被插件修改时的回填回调 */
  onPeerValueChange?: (value: string) => void
  /** 执行来源标识（页面类型），默认 yakit-editor */
  source?: string
  /** HTTPS 状态，未传时为 unknown */
  httpsState?: ContextMenuHttpsState
  /** 关联流量 ID */
  httpFlowId?: number
}

/** monaco-editor 相关接口 */
export type YakitSelection = monacoEditor.Selection
export type YakitIMonacoEditor = monacoEditor.editor.IStandaloneCodeEditor
export type YakitIMonacoCodeEditor = monacoEditor.editor.ICodeEditor
export type YakitITextModel = monacoEditor.editor.ITextModel
export type YakitIModelDecoration = monacoEditor.editor.IModelDecoration

/** @name 自带的菜单组可选项 */
export type YakitEditorExtraRightMenuType = 'code' | 'decode' | 'http' | 'customcontextmenu' | 'aiplugin'

export interface HighLightText {
  startOffset: number
  highlightLength: number
  hoverVal: string
}
export interface YakitEditorProps {
  /** @name 是否每次更新菜单 */
  forceRenderMenu?: boolean

  /** @name 自带的菜单组可选项(多选) */
  menuType?: YakitEditorExtraRightMenuType[]

  /** @name 右键插件(context-menu)数据包上下文；未传时按内容嗅探 Request/Response 角色 */
  contextMenuPacket?: ContextMenuPacketEditorConfig

  /** @name 编辑器内容(string类型) */
  value?: string
  /** @name 修改编辑器内容事件回调 */
  setValue?: (content: string) => any
  onChange?: (content: string) => any

  /** @name 文件类型 */
  type?: 'html' | 'http' | 'yak' | string
  /** @name 编辑器主题 */
  theme?: string

  /** @name 编辑器加载完成后的回调 */
  editorDidMount?: (editor: YakitIMonacoEditor, monaco: any) => any

  /** @name 自定义额外的右键菜单组 */
  contextMenu?: OtherMenuListProps
  /** @name 隐藏编辑器默认右键菜单项 */
  hiddenDefaultContextMenuKeys?: string[]
  /** @name 右键菜单点击事件回调 */
  onContextMenu?: (editor: YakitIMonacoEditor, key: string) => any

  /** @name 配置项-是否禁用 */
  disabled?: boolean
  /** @name 配置项-是否开启只读模式 */
  readOnly?: boolean
  /** @name 配置项-是否关闭内容过长时的自动换行展示适配 */
  noWordWrap?: boolean
  /** @name 配置项-是否关闭代码mini地图展示 */
  noMiniMap?: boolean
  /** @name 配置项-是否关闭行号展示 */
  noLineNumber?: boolean
  /** @name 配置项-展示行号的位数(默认5位) */
  lineNumbersMinChars?: number
  /** @name 配置项-字体大小(默认为12) */
  fontSize?: number
  /** @name 配置项-行高亮 */
  renderLineHighlight?: 'none' | 'all' | 'gutter' | 'line' | undefined

  /** @name 是否展示换行字符(只有在[type="http"]下有效,同时可在右键菜单中关闭显示功能) */
  showLineBreaks?: boolean

  /** @name 配置项-操作记录(拥有此项可记录字体大小及换行符) */
  editorOperationRecord?: string

  /** 配置项-编辑器自带(点击/选中)菜单(菜单默显示插入标签/编解码) */
  /** @name 配置项-是否显示编辑器自带(点击/选中)菜单(默认不显示) */
  isShowSelectRangeMenu?: boolean
  /** @name 配置项-菜单超出n行消失(默认3行) */
  overLine?: number
  /** @name 配置项-点击弹窗显示内容(默认为插入标签) */
  selectNode?: (close: () => void, editorInfo?: EditorDetailInfoProps) => ReactElement
  /** @name 配置项-选中弹窗显示内容(默认为编/解码-编辑器可读情况下为解码) */
  rangeNode?: (close: () => void, editorInfo?: EditorDetailInfoProps) => ReactElement

  /** @name 配置项-(存在此项则将字体/换行交由emiter更新) */
  editorId?: string

  /** @name 配置项-高亮显示配置 */
  highLightText?: HighLightText[] | Selection[]
  highLightClass?: string
  /** @name 配置项-关联高亮显示配置 */
  highLightFind?: HighLightText[] | Selection[]
  highLightFindClass?: string
  isPositionHighLightCursor?: boolean
  /** @name 配置项-是否禁用Unicode解码 */
  disableUnicodeDecode?: boolean
  fixContentType?: string
  originalContentType?: string
  fixContentTypeHoverMessage?: string
  renderValidationDecorations?: 'on' | 'off' | 'editable'
  // 弹窗 / 抽屉类独立在 root 节点外的盒模型，需外部传入颜色主题
  propsTheme?: Theme

  // 查找关键字
  keepSearchName?: string
  /** @name 隐私模式 */
  privacy?: boolean
  /** @name 是否显示Host提示装饰器（WebFuzzer） */
  showHostHint?: boolean
  /** @name 是否启用二进制 Fuzztag 折叠 */
  foldBinaryFuzztag?: boolean
  /** 指定字节阈值时，仅用装饰折叠单行标签。0 表示全部折叠。未传时，已开启二进制展示的编辑器默认 32。 */
  binaryFoldThreshold?: number
  binarySettings?: ReactElement
  /** Web Fuzzer 按资源路径查显示名，MITM 按任务内的正文或分段编号查找 */
  largeBinaryFileHints?: Record<string, { Filename: string; DisplayName?: string }>
  /** 可编辑时点击超大文件胶囊。只读编辑器不调用。 */
  onReplaceLargeBinaryFile?: (marker: LargeRequestReplacementMarker) => void
  /** @name 外部接管解码后的操作，现用于history编解码呼出 */
  execAutoDecodeCallback?: () => void
  /** @name 是否显示 glyph 栏（默认关闭，避免其它编辑器多出一列 gutter） */
  glyphMargin?: boolean
}

/**
 * @name 自定义菜单组
 * @description 注意！！！key值一定和一级菜单的key值一致
 */
export interface OtherMenuListProps {
  [key: string]: {
    menu: EditorMenuItemType[]
    // data可传额外的任何参数 目前仅用作自定义右键执行-检测是否为ai插件
    onRun: (
      editor: YakitIMonacoEditor,
      key: string,
      data?: string | boolean,
      params?: YakParamProps[],
      isExec?: boolean,
    ) => any
    /** Order菜单权重排序 0为第一个 1为第二个... 负数统一放最后 */
    order?: number
  }
}

/** 自定义快捷键对应的菜单项key值 */
export interface KeyboardToFuncProps {
  [key: string]: string[]
}

/** 操作记录存储 */
export interface OperationRecord {
  [key: string]: number | boolean
}

export interface OperationRecordRes {
  fontSize?: number
  showBreak?: boolean
  noWordWrap?: boolean
}
