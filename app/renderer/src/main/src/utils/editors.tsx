import { Card } from '@yakit-libs/yakit-ui'
import { useManualPreviewNetwork } from './useManualPreviewNetwork'
import type { PreviewNetwork } from './httpPreviewResources'
import React, { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import MonacoEditor, { monaco } from 'react-monaco-editor'
import type * as monacoEditor from 'monaco-editor/esm/vs/editor/editor.api'
// yak register
import './monacoSpec/theme'
import './monacoSpec/fuzzHTTPMonacoSpec'
import './monacoSpec/yakEditor'
import './monacoSpec/html'
import { Form, Tooltip } from 'antd'
import { EnterOutlined, FullscreenOutlined, SettingOutlined, ThunderboltFilled } from '@ant-design/icons'
import type { HTTPFlowBodyByIdRequest, HTTPPacketFuzzable } from '../components/HTTPHistory'
import ReactResizeDetector from 'react-resize-detector'

import { useControllableValue, useDebounceFn, useMemoizedFn, useSize, useUpdateEffect } from 'ahooks'
import { Buffer } from 'buffer'
import { StringToUint8Array, Uint8ArrayToString } from './str'
import {
  type BinaryPacketSegment,
  originValueMatchesOriginalPackage,
  packetTextToRawBytes,
  rawBytesToPacketText,
} from '@/components/yakitUI/YakitEditor/binaryFuzztag'
const BinaryFuzztagHexEditor = React.lazy(() =>
  import('@/components/yakitUI/YakitEditor/BinaryFuzztagHexEditor').then((m) => ({
    default: m.BinaryFuzztagHexEditor,
  })),
)
import { getRemoteValue } from '@/utils/kv'
import { type editor, type IPosition, type IRange } from 'monaco-editor'
import { ConvertYakStaticAnalyzeErrorToMarker, type YakStaticAnalyzeErrorResult } from '@/utils/editorMarkers'
type ITextModel = editor.ITextModel
import { YAK_FORMATTER_COMMAND_ID, setEditorContext } from '@/utils/monacoSpec/yakEditor'
type IModelDecoration = editor.IModelDecoration
import type {
  ContextMenuPacketEditorConfig,
  HighLightText,
  OperationRecordRes,
  OtherMenuListProps,
  YakitEditorProps,
  YakitIMonacoEditor,
} from '@/components/yakitUI/YakitEditor/YakitEditorType'
import { HTTPPacketYakitEditor } from '@/components/yakitUI/YakitEditor/extraYakitEditor'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import {
  BeautifyButton,
  compactToolbarWidth,
  EditorToolbar,
} from '@/components/yakitUI/YakitButton/EditorToolbarButton'
import { formatPacketRender, prettifyPacketCode, prettifyPacketRender } from './prettifyPacket'
import { capturedImageBaseURL } from './capturedImageReplay'
import styles from './editors.module.scss'
import classNames from 'classnames'
import { YakitCheckableTag } from '@/components/yakitUI/YakitTag/YakitCheckableTag'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { DotsVerticalOutlined, EyeOffOutlined, EyeOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
const DataCompareModal = React.lazy(() =>
  import('@/pages/compare/DataCompare').then((m) => ({ default: m.DataCompareModal })),
)
import emiter from './eventBus/eventBus'
import { v4 as uuidv4 } from 'uuid'
import { GetPluginLanguage } from '@/pages/plugins/builtInData'
import type { Selection } from '@/pages/yakRunner/RunnerTabs/RunnerTabsType'
import { showYakitDrawer } from '@/components/yakitUI/YakitDrawer/YakitDrawer'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { type Theme, useTheme } from '@/hook/useTheme'
import { applyYakitMonacoTheme } from './monacoSpec/theme'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { fontSizeOptions, useEditorFontSize } from '@/store/editorFontSize'
import { useEditorShowLineBreaks } from '@/store/editorShowLineBreaks'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { JSONParseLog } from './tool'
import { yakitEditorTools } from '@/services/electronBridge'
import { resolveWebFuzzerPacket } from '@/components/yakitUI/YakitEditor/editorUtils'
import { useHiddenHTTPHeaders } from './useHiddenHTTPHeaders'
import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'

export type IMonacoActionDescriptor = monaco.editor.IActionDescriptor

export type IMonacoEditor = monacoEditor.editor.IStandaloneCodeEditor
export type IMonacoCodeEditor = monacoEditor.editor.ICodeEditor

export interface EditorProps {
  loading?: boolean
  value?: string
  bytes?: boolean
  valueBytes?: Uint8Array
  setValue?: (e: string) => any
  readOnly?: boolean
  editorDidMount?: (editor: IMonacoEditor) => any
  type?: 'html' | 'http' | 'yak' | string
  theme?: string
  fontSize?: number

  // 自动换行？ true 应该不换行，false 换行
  noWordWrap?: boolean
  /**@name 是否显示换行符 */
  showLineBreaks?: boolean

  noMiniMap?: boolean
  noLineNumber?: boolean
  lineNumbersMinChars?: number
  renderLineHighlight?: monacoEditor.editor.IEditorOptions['renderLineHighlight']

  actions?: IMonacoActionDescriptor[]
  triggerId?: any

  full?: boolean

  // 弹窗 / 抽屉类独立在 root 节点外的盒模型，需外部传入颜色主题
  propsTheme?: Theme
}

export const YakEditor: React.FC<EditorProps> = (props) => {
  const { t, i18n } = useI18nNamespaces(['utils'])
  const [editor, setEditor] = useState<IMonacoEditor>()
  const [reload, setReload] = useState(false)
  const [triggerId, setTrigger] = useState<any>()
  // 高度缓存
  const [prevHeight, setPrevHeight] = useState(0)
  const [preWidth, setPreWidth] = useState(0)
  // const [editorHeight, setEditorHeight] = useState(0);
  const outterContainer = useRef(null)
  const [loading, setLoading] = useState(true)

  const { theme: themeGlobal } = useTheme()
  const { fontSize: globalFontSize } = useEditorFontSize()

  useLayoutEffect(() => {
    applyYakitMonacoTheme(props?.propsTheme ?? themeGlobal)
  }, [themeGlobal, editor, props?.propsTheme])

  /** 编辑器语言 */
  const language = useMemo(() => {
    return GetPluginLanguage(props.type || 'http')
  }, [props.type])

  useEffect(() => {
    if (editor) {
      setEditorContext(editor, 'plugin', props.type || '')
    }
  }, [props.type, editor])

  useEffect(() => {
    if (props.triggerId !== triggerId) {
      setTrigger(props.triggerId)
      setReload(true)
    }
  }, [props.triggerId])

  const triggerReload = useMemoizedFn(() => {
    setReload(true)
  })

  useEffect(() => {
    if (!reload) {
      return
    }
    setTimeout(() => setReload(false), 100)
  }, [reload])

  useEffect(() => {
    if (!editor) {
      return
    }

    setTimeout(() => {
      setLoading(false)
    }, 200)

    const model = editor.getModel()
    if (!model) {
      return
    }

    if (props.type === 'http') {
      if (!model) {
        return
      }
      let current: string[] = []

      const applyContentLength = () => {
        const text = model.getValue()
        const match = /\nContent-Length:\s*?\d+/.exec(text)
        if (!match) {
          return
        }
        const start = model.getPositionAt(match.index)
        const end = model.getPositionAt(match.index + match[0].indexOf(':'))
        current = model.deltaDecorations(current, [
          {
            id: 'keyword' + match.index,
            ownerId: 0,
            range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
            options: { afterContentClassName: 'content-length' },
          } as IModelDecoration,
        ])
      }
      const applyUnicodeDecode = () => {
        const text = model.getValue()
        let match
        const regex = /(\\u[\dabcdef]{4})+/gi

        while ((match = regex.exec(text)) !== null) {
          const start = model.getPositionAt(match.index)
          const end = model.getPositionAt(match.index + match[0].length)
          const decoded = match[0]
            .split('\\u')
            .filter(Boolean)
            .map((hex) => String.fromCharCode(parseInt(hex, 16)))
            .join('')
          current = model.deltaDecorations(current, [
            {
              id: 'decode' + match.index,
              ownerId: 0,
              range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
              options: {
                className: 'unicode-decode',
                hoverMessage: { value: decoded },
                afterContentClassName: 'unicode-decode',
                after: { content: decoded, inlineClassName: 'unicode-decode-after' },
              },
            } as IModelDecoration,
          ])
        }
      }
      const applyKeywordDecoration = () => {
        const text = model.getValue()
        const keywordRegExp = /\r?\n/g
        const decorations: IModelDecoration[] = []
        let match

        while ((match = keywordRegExp.exec(text)) !== null) {
          const start = model.getPositionAt(match.index)
          const className: 'crlf' | 'lf' = match[0] === '\r\n' ? 'crlf' : 'lf'
          const end = model.getPositionAt(match.index + match[0].length)
          decorations.push({
            id: 'keyword' + match.index,
            ownerId: 2,
            range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
            options: { beforeContentClassName: className },
          } as IModelDecoration)
        }
        // 使用 deltaDecorations 应用装饰
        current = model.deltaDecorations(current, decorations)
      }
      model.onDidChangeContent((e) => {
        applyContentLength()
        applyUnicodeDecode()
        applyKeywordDecoration()
      })
      applyContentLength()
      applyUnicodeDecode()
      applyKeywordDecoration()
    }

    if (language === 'yak') {
      editor.addAction({
        contextMenuGroupId: 'yaklang',
        id: YAK_FORMATTER_COMMAND_ID,
        label: t('YakEditor.yakFormat'),
        run: () => {
          yakCompileAndFormat.run(editor, model)
          return undefined
        },
      })
    }

    if (props.actions) {
      // 注册右键菜单
      props.actions.forEach((e) => {
        editor.addAction(e)
      })
    }
  }, [editor])

  const handleEditorMount = (editor: IMonacoEditor, monaco: any) => {
    editor.onDidChangeModelDecorations(() => {
      updateEditorHeight() // typing
      requestAnimationFrame(updateEditorHeight) // folding
    })

    const updateEditorHeight = () => {
      const editorElement = editor.getDomNode()

      if (!editorElement) {
        return
      }

      const padding = 40

      const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight)
      const lineCount = editor.getModel()?.getLineCount() || 1
      const height = editor.getTopForLineNumber(lineCount + 1) + lineHeight + padding

      if (prevHeight !== height) {
        setPrevHeight(height)
        editorElement.style.height = `${height}px`
        editor.layout()
      }
    }
  }

  const fixContextMenu = useMemoizedFn((editor: IMonacoEditor) => {
    editor.onContextMenu((e) => {
      if (!outterContainer) {
        return
      }
      if (!outterContainer.current) {
        return
      }

      // 注入右键菜单的样式
      const divElement = outterContainer.current as HTMLDivElement
      const host = divElement.querySelector('.shadow-root-host')
      // adds the custom stylesheet once per editor
      if (host && host.shadowRoot && !host.shadowRoot.querySelector('.custom')) {
        const style = document.createElement('style')

        style.setAttribute('class', 'custom')
        style.innerHTML = `
.context-view.monaco-menu-container > .monaco-scrollable-element {
    margin-left: 2px;
}
`
        host.shadowRoot.prepend(style)
      }
    })
  })

  const yakCompileAndFormat = useDebounceFn(
    useMemoizedFn((editor: IMonacoEditor, model: ITextModel) => {
      const allContent = model.getValue()
      yakitEditorTools
        .compileAndFormat({ Code: allContent })
        .then((e: { Errors: YakStaticAnalyzeErrorResult[]; Code: string }) => {
          console.info(e)
          if (e.Code !== '') {
            model.setValue(e.Code)
            triggerReload()
          }

          if (e && e.Errors.length > 0) {
            const markers = e.Errors.map(ConvertYakStaticAnalyzeErrorToMarker)
            monaco.editor.setModelMarkers(model, 'owner', markers)
          } else {
            monaco.editor.setModelMarkers(model, 'owner', [])
          }
        })
        .catch((e) => {
          console.info(e)
        })
    }),
    { wait: 500 },
  )

  const AnalyzeSessionIDRef = useRef<string>(uuidv4())
  const yakStaticAnalyze = useDebounceFn(
    useMemoizedFn((editor: IMonacoEditor, model: ITextModel) => {
      const allContent = model.getValue()
      const type = props.type || ''
      if (language === 'yak') {
        yakitEditorTools
          .staticAnalyze({
            Code: StringToUint8Array(allContent),
            PluginType: type,
            SessionID: AnalyzeSessionIDRef.current,
          })
          .then((e: { Result: YakStaticAnalyzeErrorResult[] }) => {
            if (e && e.Result.length > 0) {
              const markers = e.Result.map(ConvertYakStaticAnalyzeErrorToMarker)
              monaco.editor.setModelMarkers(model, 'owner', markers)
            } else {
              monaco.editor.setModelMarkers(model, 'owner', [])
            }
          })
      }
    }),
    { wait: 300 },
  )

  return (
    <>
      {!reload && (
        <div style={{ height: '100%', width: '100%', overflow: 'hidden' }} ref={outterContainer}>
          <ReactResizeDetector
            onResize={(width, height) => {
              if (props.full) {
                return
              }
              if (!width || !height) {
                return
              }

              if (editor) {
                editor.layout({ height, width })
              }
              setPrevHeight(height)
              setPreWidth(width)
            }}
            handleWidth={true}
            handleHeight={true}
            refreshMode={'debounce'}
            refreshRate={30}
          >
            <div
              className={classNames({
                [styles['monaco-editor-style']]: !props.showLineBreaks,
              })}
              style={{ height: '100%', width: '100%', overflow: 'hidden' }}
            >
              <MonacoEditor
                theme={props.theme || 'kurior'}
                value={props.bytes ? Buffer.from((props.valueBytes || []) as Uint8Array).toString() : props.value}
                onChange={props.setValue}
                language={language || 'http'}
                height={100}
                editorDidMount={(editor: IMonacoEditor, monaco: any) => {
                  setEditor(editor)
                  editor.setSelection({
                    startColumn: 0,
                    startLineNumber: 0,
                    endColumn: 0,
                    endLineNumber: 0,
                  })

                  if (editor) {
                    const model = editor.getModel()
                    if (model) {
                      yakStaticAnalyze.run(editor, model)
                      model.onDidChangeContent(() => {
                        yakStaticAnalyze.run(editor, model)
                      })
                    }
                  }

                  fixContextMenu(editor)
                  if (props.full) {
                    handleEditorMount(editor, monaco)
                  }
                  if (props.editorDidMount) props.editorDidMount(editor)
                }}
                options={{
                  readOnly: props.readOnly,
                  scrollBeyondLastLine: false,
                  fontWeight: '500',
                  fontSize: globalFontSize,
                  showFoldingControls: 'always',
                  showUnused: true,
                  wordWrap: props.noWordWrap ? 'off' : 'on',
                  renderLineHighlight: props.renderLineHighlight ?? 'line',
                  lineNumbers: props.noLineNumber ? 'off' : 'on',
                  minimap: props.noMiniMap ? { enabled: false } : undefined,
                  lineNumbersMinChars: props.lineNumbersMinChars || 5,
                  renderWhitespace: 'all',
                  bracketPairColorization: {
                    enabled: true,
                    independentColorPoolPerBracketType: true,
                  },
                  fixedOverflowWidgets: true,
                }}
              />
            </div>
          </ReactResizeDetector>
        </div>
      )}
    </>
  )
}
/**@name 字体大小 */
export const HTTP_PACKET_EDITOR_FONT_SIZE = 'HTTP_PACKET_EDITOR_FONT_SIZE'
/**@name 获取换行符是否显示 */
export const HTTP_PACKET_EDITOR_Line_Breaks = 'HTTP_PACKET_EDITOR_Line_Breaks'
/**@name 是否显示响应信息 */
export const HTTP_PACKET_EDITOR_Response_Info = 'HTTP_PACKET_EDITOR_Response_Info'
/**@name 是否显示编辑器快捷操作栏 */
export const HTTP_PACKET_EDITOR_Action_Bar = 'HTTP_PACKET_EDITOR_Action_Bar'

interface DataCompareProps {
  rightCode: string
  /** 当存在leftCode时则使用leftCode，否则使用编辑器showValue */
  leftCode?: string
  leftTitle?: string
  rightTitle?: string
}

export interface NewHTTPPacketEditorProp extends HTTPPacketFuzzable {
  /** yakit-editor组件基础属性 */
  disabled?: boolean
  readOnly?: boolean
  contextMenu?: OtherMenuListProps
  noLineNumber?: boolean
  lineNumbersMinChars?: number
  noMinimap?: boolean
  onAddOverlayWidget?: (editor: IMonacoEditor, isShow?: boolean) => any
  extraEditorProps?: YakitEditorProps | any
  /** 是否启用二进制 Fuzztag 折叠（unquote/hexdecode/base64decode/file 折叠为小块，点击 HEX 编辑） */
  foldBinaryFuzztag?: boolean

  highLightText?: HighLightText[] | Selection[]
  highLightFind?: HighLightText[] | Selection[]
  highLightFindClass?: string
  // 是否定位高亮光标位置
  isPositionHighLightCursor?: boolean

  /** 扩展属性 */
  originValue: string
  // 接口返回原始包
  originalPackage?: Uint8Array
  onChange?: (i: string) => any
  disableFullscreen?: boolean
  defaultHeight?: number
  bordered?: boolean
  onEditor?: (editor: IMonacoEditor) => any
  extra?: React.ReactNode
  extraEnd?: React.ReactNode
  emptyOr?: React.ReactNode

  refreshTrigger?: boolean | any
  noHeader?: boolean
  loading?: boolean

  noPacketModifier?: boolean
  noOpenPacketNewWindow?: boolean
  noTitle?: boolean
  title?: React.ReactNode
  titleStyle?: React.CSSProperties

  // lang
  language?: 'html' | 'http' | 'yak' | any

  isResponse?: boolean
  utf8?: boolean
  theme?: string

  defaultSearchKeyword?: string

  isWebSocket?: boolean
  webSocketValue?: string
  webSocketToServer?: string

  /**@name 外部控制换行状态 */
  noWordWrapState?: boolean
  /**@name 外部控制字体大小 */
  fontSizeState?: number
  /**@name 是否显示换行符 */
  showLineBreaksState?: boolean
  /**@name 是否增加OverlayWidget */
  isAddOverlayWidget?: boolean
  /**@name 外部控制是否记录操作(拥有此项可记录字体大小及换行符) */
  editorOperationRecord?: string
  /**@name 外部控制WebFuzzer数据 */
  webFuzzerValue?: string
  getPreviewNetwork?: () => PreviewNetwork | undefined
  previewResponseId?: string
  /**@name 打开WebFuzzer的回调 */
  webFuzzerCallBack?: () => void
  /**@name 是否显示美化/hex/渲染TYPE(默认显示) 这里的美化渲染hex只试用与只读的编辑器，可编辑编辑器的美化按钮请外部用按钮自行实现 */
  isShowBeautifyRender?: boolean
  // 外部单独控制hex编辑器是否显示，如果是采用内部type控制是否显示，此字段不需要传
  noShowHex?: boolean
  /** 显示常见 HTTP 头的隐藏开关，仅改变编辑器视图 */
  showHeaderVisibilityToggle?: boolean
  /** 工具栏宽度小于 400px 时将美化和头部显示开关放入类型菜单 */
  compactPacketToolbar?: boolean
  /** 类型菜单折叠时将头部显示开关放入菜单 */
  headerVisibilityInMore?: boolean
  /** 由外部工具栏渲染开关时，隐藏编辑器自带的按钮 */
  hideHeaderVisibilityButton?: boolean
  /** 工具栏按钮间距，默认 2px */
  extraGap?: number
  /** 当前请求的显示状态（WebFuzzer 按页签管理）。未传时与 History/MITM 共用全局状态。 */
  requestHeadersHidden?: boolean
  /** 切换序列报文时保留页签偏好，仅用户编辑时展开请求头。 */
  preserveHeadersOnRefresh?: boolean
  onRequestHeadersHiddenChange?: (hidden: boolean) => void
  /** 当前响应的显示状态（WebFuzzer 按页签管理）。未传时与 History/MITM 共用全局状态。 */
  responseHeadersHidden?: boolean
  onResponseHeadersHiddenChange?: (hidden: boolean) => void
  // 外部单独控制渲染html是否显示，如果是采用内部type控制是否显示，此字段不需要传
  renderHtml?: React.ReactNode
  // 是否由外部接管children的渲染，如果是由外部接管children的渲染，则编辑器组件不再对children进行任何处理，完全由外部控制，适用于一些特殊场景，比如内嵌入一些特殊组件等
  children?: React.ReactNode
  /**@name 是否显示显示Extra默认项 */
  showDefaultExtra?: boolean
  /**@name 是否显示配置编辑器（默认显示） */
  noSetIngEditor?: boolean
  /**@name 数据对比(默认无对比) */
  dataCompare?: DataCompareProps
  /**默认选中美化或渲染 */
  typeOptionVal?: RenderTypeOptionVal
  onTypeOptionVal?: (s?: RenderTypeOptionVal) => void
  /** 编码按钮 */
  AfterBeautifyRenderBtn?: ReactElement
  url?: string
  downbodyParams?: HTTPFlowBodyByIdRequest
  onlyBasicMenu?: boolean
  showDownBodyMenu?: boolean
  onClickUrlMenu?: () => void
  onClickUrlWithoutQueryMenu?: () => void
  onClickOpenBrowserMenu?: () => void
  onClickOpenPacketNewWindowMenu?: () => void
  /** 右键插件数据包上下文；未传时仍会按当前编辑器的 Request/Response 角色执行 */
  contextMenuPacket?: ContextMenuPacketEditorConfig

  fixContentType?: string
  originalContentType?: string
  fixContentTypeHoverMessage?: string

  keepSearchName?: string
  noSendToComparer?: boolean
  /** 是否来自 MITM 页面 */
  fromMITM?: boolean
}

export type RenderTypeOptionVal = 'beautify' | 'render' | 'hex'

interface TypeOptionsProps {
  value: RenderTypeOptionVal
  label: string
}

interface RefreshEditorOperationRecordProps extends OperationRecordRes {
  editorId: string
}

interface HeaderVisibilityButtonProps {
  role: 'request' | 'response'
  hidden: boolean
  disabled?: boolean
  onToggle: () => void
}

/** 头部隐藏开关按钮；供编辑器内置工具栏与外部自定义工具栏复用 */
export const HeaderVisibilityButton: React.FC<HeaderVisibilityButtonProps> = ({ role, hidden, disabled, onToggle }) => {
  const { t } = useI18nNamespaces(['history'])
  const label = t(
    hidden
      ? role === 'response'
        ? 'NewHTTPPacketEditor.showResponseHeaders'
        : 'NewHTTPPacketEditor.showRequestHeaders'
      : role === 'response'
        ? 'NewHTTPPacketEditor.hideResponseHeaders'
        : 'NewHTTPPacketEditor.hideRequestHeaders',
  )
  return (
    <Tooltip title={label} mouseLeaveDelay={0} destroyOnHidden>
      {/* 禁用态按钮不触发鼠标事件，包一层 span 保证 tooltip 能正常关闭 */}
      <span style={{ display: 'inline-flex' }}>
        <YakitButton
          size="small"
          type={hidden ? 'primary' : 'outline2'}
          icon={hidden ? <EyeOffOutlined /> : <EyeOutlined />}
          aria-label={label}
          aria-pressed={hidden}
          disabled={disabled}
          onClick={onToggle}
        />
      </span>
    </Tooltip>
  )
}

export const HeaderVisibilitySwitch: React.FC<HeaderVisibilityButtonProps> = ({ role, hidden, disabled, onToggle }) => {
  const { t } = useI18nNamespaces(['history'])
  const label = t(
    role === 'response' ? 'NewHTTPPacketEditor.hideResponseHeaders' : 'NewHTTPPacketEditor.hideRequestHeaders',
  )
  return (
    <>
      <span>{label}</span>
      <YakitSwitch checked={hidden} disabled={disabled} aria-label={label} onChange={onToggle} />
    </>
  )
}

export const NewHTTPPacketEditor: React.FC<NewHTTPPacketEditorProp> = React.memo((props: NewHTTPPacketEditorProp) => {
  const isResponse = props.isResponse
  const {
    keepSearchName,
    originValue,
    originalPackage,
    isShowBeautifyRender = true,
    showDefaultExtra = true,
    dataCompare,
    editorOperationRecord,
    highLightText,
    highLightFind,
    highLightFindClass,
    isPositionHighLightCursor,
    downstreamProxyStr = '',
    noShowHex = true,
  } = props
  const { t, i18n } = useI18nNamespaces(['history', 'yakitUi'])
  const [strValue, setStrValue] = useState(originValue)
  const [monacoEditor, setMonacoEditor] = useState<IMonacoEditor>()
  const headerRole = isResponse ? 'response' : 'request'
  const headerVisibility = useEditorHeaderVisibility((state) => state.hidden)
  // 传入对应角色的 prop 时按页签独立管理；未传时与 History/MITM 共用全局状态。
  const tabHeadersHidden = isResponse ? props.responseHeadersHidden : props.requestHeadersHidden
  const tabHeaderMode = tabHeadersHidden !== undefined
  const sharedHeadersHidden = headerVisibility[headerRole]
  const setTabHeadersHidden = useMemoizedFn((hidden: boolean) => {
    if (isResponse) props.onResponseHeadersHiddenChange?.(hidden)
    else props.onRequestHeadersHiddenChange?.(hidden)
  })
  // 搜索或编辑只能临时展开当前编辑器；切换报文或全局偏好变化后重新应用保存的状态。
  const [revealed, setRevealed] = useState<{
    role: typeof headerRole
    packet: string
    preferences: typeof headerVisibility
  }>()
  const sharedRevealed =
    revealed?.role === headerRole &&
    revealed?.preferences === headerVisibility &&
    (!props.readOnly || revealed.packet === originValue)
  const headersHidden =
    !!props.showHeaderVisibilityToggle && (tabHeaderMode ? !!tabHeadersHidden : sharedHeadersHidden && !sharedRevealed)
  const requestHeadersHidden =
    !isResponse && props.showHeaderVisibilityToggle ? headersHidden : props.requestHeadersHidden
  const revealHeaders = useMemoizedFn(() => {
    if (tabHeaderMode) {
      setTabHeadersHidden(false)
      return
    }
    setRevealed({ role: headerRole, packet: originValue, preferences: headerVisibility })
  })
  const initializeHeaderVisibility = useEditorHeaderVisibility((state) => state.initialize)
  const toggleHeaderVisibility = useEditorHeaderVisibility((state) => state.toggle)
  const hiddenHeaderNames = useEditorHeaderVisibility((state) =>
    props.showHeaderVisibilityToggle ? state.headers[headerRole] : undefined,
  )
  const { fontSize, setFontSize, initFontSize } = useEditorFontSize()
  const { showLineBreaks, setShowLineBreaks, initShowLineBreaks } = useEditorShowLineBreaks()
  const [noWordwrap, setNoWordwrap] = useState(false)
  const [popoverVisible, setPopoverVisible] = useState<boolean>(false)
  const editorCardRef = useRef<HTMLDivElement>(null)
  const editorCardSize = useSize(editorCardRef)
  const editorWidth = editorCardSize?.width ?? 0
  const isCompactTypeOptions = editorWidth < (props.compactPacketToolbar ? 400 : 580)
  const compactToolbar = editorWidth < compactToolbarWidth
  const separateBeautify = compactToolbar && !(props.compactPacketToolbar && isCompactTypeOptions)

  const [type, setType] = useControllableValue<RenderTypeOptionVal | undefined>(props, {
    defaultValue: undefined,
    valuePropName: 'typeOptionVal',
    trigger: 'onTypeOptionVal',
  })

  const editorHighLightText = useMemo(() => {
    return type === undefined ? highLightText || [] : []
  }, [type, highLightText])
  const editorHighLightFind = useMemo(() => {
    return type === undefined ? highLightFind || [] : []
  }, [type, highLightFind])

  const [typeOptions, setTypeOptions] = useState<TypeOptionsProps[]>([])
  const compactTypeOptions = separateBeautify ? typeOptions.filter((item) => item.value !== 'beautify') : typeOptions
  const showTypeOptions = isShowBeautifyRender && compactTypeOptions.length > 0
  const showHeaderControl = props.showHeaderVisibilityToggle && !props.hideHeaderVisibilityButton
  const showHeaderVisibilityInMore =
    showTypeOptions &&
    showHeaderControl &&
    isCompactTypeOptions &&
    (props.compactPacketToolbar || props.headerVisibilityInMore)
  const [showValue, setShowValue] = useState<string>(originValue)
  const [renderHtml, setRenderHTML] = useState<React.ReactNode>()
  const previewController = useRef<AbortController | undefined>(undefined)
  const previewBaseUrl = capturedImageBaseURL({
    url: props.url,
    request: props.webFuzzerValue,
    https: props.defaultHttps,
  })

  const previewNetwork = useManualPreviewNetwork(
    { body: originValue, packet: originalPackage, url: previewBaseUrl, id: props.previewResponseId },
    props.getPreviewNetwork,
  )

  // 对比loading
  const [compareLoading, setCompareLoading] = useState<boolean>(false)

  // 编辑器Id 用于区分每个编辑器
  const [editorId, setEditorId] = useState<string>(uuidv4())

  useEffect(() => {
    initFontSize()
    initShowLineBreaks()
  }, [])

  useEffect(() => {
    if (props.showHeaderVisibilityToggle) void initializeHeaderVisibility()
  }, [props.showHeaderVisibilityToggle, headerRole, initializeHeaderVisibility])

  // 读取上次选择的字体大小/换行符
  const onRefreshEditorOperationRecord = useMemoizedFn((v) => {
    try {
      const obj: RefreshEditorOperationRecordProps = JSONParseLog(v, {
        page: 'editors',
        fun: 'onRefreshEditorOperationRecord',
      })
      if (obj.editorId === editorId) {
        if (obj?.fontSize) {
          setFontSize(obj.fontSize)
        } else {
          setShowLineBreaks(obj.showBreak || false)
        }
      }
    } catch (error) {}
  })

  useEffect(() => {
    if (editorOperationRecord) {
      getRemoteValue(editorOperationRecord).then((data) => {
        try {
          if (!data) return
          const obj: OperationRecordRes = JSONParseLog(data, { page: 'editors' })
          if (typeof obj?.showBreak === 'boolean') {
            setShowLineBreaks(obj?.showBreak)
          }
          if (typeof obj?.noWordWrap === 'boolean') {
            setNoWordwrap(obj?.noWordWrap)
          }
        } catch (error) {
          console.error(error)
        }
      })
    }
  }, [])

  useEffect(() => {
    emiter.on('refreshEditorOperationRecord', onRefreshEditorOperationRecord)
    return () => {
      emiter.off('refreshEditorOperationRecord', onRefreshEditorOperationRecord)
    }
  }, [])

  useUpdateEffect(() => {
    setNoWordwrap(props.noWordWrapState || false)
  }, [props.noWordWrapState])
  useUpdateEffect(() => {
    if (!props.fontSizeState) return
    setFontSize(props.fontSizeState)
  }, [props.fontSizeState])
  useUpdateEffect(() => {
    setShowLineBreaks(props.showLineBreaksState || false)
  }, [props.showLineBreaksState])

  /*如何实现 monaco editor 高亮？*/
  // https://microsoft.github.io/monaco-editor/playground.html#interacting-with-the-editor-line-and-inline-decorations

  // 整包 HEX 视图
  const hexDataRef = useRef<Uint8Array>(new Uint8Array())
  const [hexSegments, setHexSegments] = useState<BinaryPacketSegment[]>([])
  const [hexMountKey, setHexMountKey] = useState(0)
  const showHexView = type === 'hex' || !noShowHex

  const bytesEqual = useMemoizedFn((a: Uint8Array, b: Uint8Array) => {
    if (a.length !== b.length) {
      return false
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false
      }
    }
    return true
  })

  useEffect(() => {
    if (!showHexView) return
    const segments: BinaryPacketSegment[] = []
    const next = originalPackage?.length ? new Uint8Array(originalPackage) : packetTextToRawBytes(originValue, segments)
    // 相同字节可能来自不同标签，分段信息仍需更新
    setHexSegments(segments)
    if (bytesEqual(next, hexDataRef.current)) {
      return
    }
    hexDataRef.current = next
    setHexMountKey((k) => k + 1)
  }, [showHexView, originValue, originalPackage])

  const handleHexEditorChange = useMemoizedFn(() => {
    if (props.readOnly) {
      return
    }
    if (props.showHeaderVisibilityToggle) revealHeaders()
    setStrValue(rawBytesToPacketText(hexDataRef.current))
  })

  const openCompareModal = useMemoizedFn((dataCompare: DataCompareProps) => {
    setCompareLoading(true)
    setTimeout(() => {
      const m = showYakitModal({
        title: null,
        content: (
          <React.Suspense fallback={null}>
            <DataCompareModal
              onClose={() => m.destroy()}
              rightTitle={dataCompare.rightTitle}
              leftTitle={dataCompare.leftTitle}
              leftCode={dataCompare.leftCode ? dataCompare.leftCode : showValue}
              rightCode={dataCompare.rightCode}
              loadCallBack={() => setCompareLoading(false)}
            />
          </React.Suspense>
        ),
        onCancel: () => {
          m.destroy()
        },
        width: 1200,
        footer: null,
        closable: false,
        hiddenHeader: true,
      })
    }, 500)
  })

  useEffect(() => {
    if (monacoEditor) {
      props.onEditor && props.onEditor(monacoEditor)
      monacoEditor.setSelection({ startColumn: 0, startLineNumber: 0, endLineNumber: 0, endColumn: 0 })
    }
  }, [monacoEditor])
  useEffect(() => {
    if (monacoEditor) {
      props.onAddOverlayWidget && props.onAddOverlayWidget(monacoEditor, props.isAddOverlayWidget)
    }
  }, [monacoEditor, props.isAddOverlayWidget])

  useEffect(() => {
    if (props.readOnly) {
      setStrValue(showValue)
      if (monacoEditor) {
        monacoEditor.setSelection({ startColumn: 0, startLineNumber: 0, endLineNumber: 0, endColumn: 0 })
      }
    }
  }, [
    showValue,
    props.readOnly,
    // monacoEditor
  ])
  useEffect(() => {
    if (!props.readOnly) {
      setStrValue(originValue)
      if (monacoEditor) {
        monacoEditor.setSelection({ startColumn: 0, startLineNumber: 0, endLineNumber: 0, endColumn: 0 })
      }
    }
  }, [props.refreshTrigger, props.readOnly])

  useEffect(() => {
    props.onChange && props.onChange(strValue)
  }, [strValue])

  const empty = !!props.emptyOr && originValue.length == 0
  const showTextEditor = !showHexView && !empty && !renderHtml && !props.renderHtml && !props.children
  // react-monaco-editor 的受控写入会触发模型事件，但不会触发编辑器的 onChange。
  const onPacketEdit = useMemoizedFn((value: string) => {
    if (headersHidden && value !== strValue) revealHeaders()
    setStrValue(value)
  })
  useHiddenHTTPHeaders(
    monacoEditor,
    !!props.showHeaderVisibilityToggle && headersHidden && showTextEditor,
    !!isResponse,
    hiddenHeaderNames,
    // 共享模式只由搜索/手动开关控制；切换报文或编辑内容都应继续使用保存的显示状态。
    !props.readOnly && tabHeaderMode && !props.preserveHeadersOnRefresh ? revealHeaders : undefined,
    revealHeaders,
  )
  const onHeaderVisibilityToggle = () => {
    if (tabHeaderMode) {
      setTabHeadersHidden(!tabHeadersHidden)
      return
    }
    setRevealed(undefined)
    // 临时展开后再次点击不会反转已有的全局默认值，只清除本次展开。
    if (headersHidden || !sharedHeadersHidden) void toggleHeaderVisibility(headerRole)
  }
  const headerControl: HeaderVisibilityButtonProps = {
    role: headerRole,
    hidden: headersHidden,
    disabled: !showTextEditor,
    onToggle: onHeaderVisibilityToggle,
  }
  const headerVisibilityToggle = showHeaderControl && <HeaderVisibilityButton {...headerControl} />

  // 如果这个不为空的话，默认直接打开搜索功能
  useEffect(() => {
    if (!props.defaultSearchKeyword) {
      return
    }

    if (!monacoEditor) {
      return
    }

    try {
      const model = monacoEditor.getModel()
      // @ts-expect-error 类型定义不完整，需要忽略此行
      const range: IRange = model.findNextMatch(
        props.defaultSearchKeyword,
        { lineNumber: 0, column: 0 } as IPosition,
        false,
        false,
        null,
        false,
      ).range
      monacoEditor.setSelection(range)
      monacoEditor.revealRangeNearTop(range)
      monacoEditor.trigger('', 'actions.find', undefined)
    } catch (e) {
      console.info('加载默认搜索字符串失败', props.defaultSearchKeyword)
    }
  }, [props.defaultSearchKeyword, monacoEditor])

  const setTypeOptionFn = useMemoizedFn(() => {
    if (originValue.length > 0) {
      // 默认展示 originValue
      const encoder = new TextEncoder()
      const bytes = encoder.encode(originValue)
      const mb = bytes.length / 1024 / 1024
      // 0.5mb 及以下内容才可美化
      if (isResponse) {
        formatPacketRender(originalPackage || StringToUint8Array(originValue), (packet) => {
          if (packet) {
            if (mb > 0.5) {
              setTypeOptions([
                {
                  value: 'hex',
                  label: 'HEX',
                },
                {
                  value: 'render',
                  label: t('NewHTTPPacketEditor.render'),
                },
              ])
            } else {
              setTypeOptions([
                {
                  value: 'beautify',
                  label: t('YakitButton.beautify'),
                },
                {
                  value: 'hex',
                  label: 'HEX',
                },
                {
                  value: 'render',
                  label: t('NewHTTPPacketEditor.render'),
                },
              ])
            }
          } else {
            if (mb > 0.5) {
              setTypeOptions([
                {
                  value: 'hex',
                  label: 'HEX',
                },
              ])
            } else {
              setTypeOptions([
                {
                  value: 'beautify',
                  label: t('YakitButton.beautify'),
                },
                {
                  value: 'hex',
                  label: 'HEX',
                },
              ])
            }
          }
        })
      } else {
        if (mb > 0.5) {
          setTypeOptions([
            {
              value: 'hex',
              label: 'HEX',
            },
          ])
        } else {
          setTypeOptions([
            {
              value: 'beautify',
              label: t('YakitButton.beautify'),
            },
            {
              value: 'hex',
              label: 'HEX',
            },
          ])
        }
      }
    } else {
      setTypeOptions([])
    }
  })

  useEffect(() => {
    setRenderHTML(undefined)
    setTypeOptionFn()
  }, [originValue, setTypeOptionFn])

  const beautifyCode = useDebounceFn(
    useMemoizedFn(async () => {
      if (!isShowBeautifyRender || typeOptions.findIndex((i) => i.value === 'beautify') === -1) {
        setType(undefined)
        return
      }
      setRenderHTML(undefined)
      const beautifyValue = await prettifyPacketCode(originValue)
      setShowValue(Uint8ArrayToString(beautifyValue as Uint8Array))
    }),
    {
      wait: 300,
    },
  ).run
  const renderCode = useDebounceFn(
    useMemoizedFn(async () => {
      if (type !== 'render') return
      if (!isShowBeautifyRender || typeOptions.findIndex((i) => i.value === 'render') === -1) {
        setType(undefined)
        return
      }
      previewController.current?.abort()
      const controller = new AbortController()
      previewController.current = controller
      const network = previewNetwork.consume()
      const renderValue = await prettifyPacketRender(originalPackage || StringToUint8Array(originValue), {
        url: previewBaseUrl,
        network,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setRenderHTML(
        <iframe
          srcDoc={renderValue as string}
          style={{ width: '100%', height: '100%', border: 'none' }}
          sandbox=""
          referrerPolicy="no-referrer"
        />,
      )
    }),
    { wait: 300 },
  ).run

  const foldBinaryFuzztag = props.foldBinaryFuzztag ?? props.extraEditorProps?.foldBinaryFuzztag

  useEffect(() => {
    previewController.current?.abort()
    if (originValue) {
      if (type === undefined) {
        setRenderHTML(undefined)
        const packageBytes = originalPackage?.length ? new Uint8Array(originalPackage) : undefined
        setShowValue(
          props.readOnly &&
            foldBinaryFuzztag !== undefined &&
            packageBytes &&
            originValueMatchesOriginalPackage(originValue, packageBytes)
            ? rawBytesToPacketText(packageBytes)
            : originValue,
        )
      } else if (type === 'beautify') {
        beautifyCode()
      } else if (type === 'render') {
        renderCode()
      } else if (type === 'hex') {
        setRenderHTML(undefined)
      }
    } else {
      setShowValue('')
    }
    return () => previewController.current?.abort()
  }, [type, originValue, originalPackage, foldBinaryFuzztag, props.readOnly, previewBaseUrl, props.previewResponseId])

  const handleEditorMount = useMemoizedFn((editor: YakitIMonacoEditor) => {
    setMonacoEditor(editor)
  })

  const onTypeOptionChange = useMemoizedFn((value: RenderTypeOptionVal, checked: boolean) => {
    previewNetwork.onRenderClick(checked && value === 'render')
    setType(checked ? value : undefined)
  })

  const renderTypeOptions = () => {
    if (isCompactTypeOptions) {
      return (
        <YakitPopover
          trigger="click"
          content={
            <>
              {compactTypeOptions.map((item) => (
                <div key={item.value} className={styles['type-options-popover-item']}>
                  <span>{item.label}</span>
                  <YakitSwitch
                    checked={type === item.value}
                    aria-label={item.label}
                    onChange={(checked) => onTypeOptionChange(item.value, checked)}
                  />
                </div>
              ))}
              {showHeaderVisibilityInMore && (
                <div className={styles['type-options-popover-item']}>
                  <HeaderVisibilitySwitch {...headerControl} />
                </div>
              )}
            </>
          }
        >
          <DotsVerticalOutlined className={styles['resize-card-icon']} color="currentColor" />
        </YakitPopover>
      )
    }

    return (
      <div className={classNames(styles['type-options-checkable-tag'])}>
        {compactTypeOptions.map((item) => (
          <YakitCheckableTag
            key={item.value}
            checked={type === item.value}
            onChange={(checked) => onTypeOptionChange(item.value, checked)}
          >
            {item.label}
          </YakitCheckableTag>
        ))}
      </div>
    )
  }

  return (
    <div ref={editorCardRef} style={{ height: '100%', width: '100%' }}>
      <NewHTTPCard
        loading={props.loading}
        bordered={props.bordered}
        title={
          !props.noHeader && (
            <div style={{ display: 'flex', gap: 2, ...(props.titleStyle || {}) }}>
              {!props.noTitle &&
                (props.title ? (
                  props.title
                ) : (
                  <span style={{ fontSize: 12 }}>{isResponse ? 'Response' : 'Request'}</span>
                ))}
            </div>
          )
        }
        extra={
          props.noHeader ? (
            headerVisibilityToggle || undefined
          ) : (
            <EditorToolbar compact={compactToolbar} gap={props.extraGap}>
              {showTypeOptions && isCompactTypeOptions && renderTypeOptions()}
              {props.extra}
              {!showHeaderVisibilityInMore && headerVisibilityToggle}
              {isShowBeautifyRender && separateBeautify && typeOptions.some((item) => item.value === 'beautify') && (
                <BeautifyButton
                  type={type === 'beautify' ? 'primary' : 'outline2'}
                  aria-pressed={type === 'beautify'}
                  onClick={() => onTypeOptionChange('beautify', type !== 'beautify')}
                />
              )}
              {showTypeOptions && !isCompactTypeOptions && renderTypeOptions()}
              {props.AfterBeautifyRenderBtn}
              {dataCompare && dataCompare.rightCode.length > 0 && (
                <YakitButton
                  size={'small'}
                  type={'primary'}
                  loading={compareLoading}
                  onClick={() => {
                    openCompareModal(dataCompare)
                  }}
                >
                  {t('NewHTTPPacketEditor.compare')}
                </YakitButton>
              )}
              {props.sendToWebFuzzer && (
                <YakitButton
                  size={'small'}
                  type={'primary'}
                  icon={<ThunderboltFilled />}
                  onClick={() =>
                    import('@/pages/fuzzer/HTTPFuzzerPage').then(({ newWebFuzzerTab }) => {
                      newWebFuzzerTab({
                        isHttps: props.defaultHttps || false,
                        requestHeadersHidden,
                        request: resolveWebFuzzerPacket(
                          monacoEditor,
                          props.defaultPacket ? props.defaultPacket : originValue,
                        ),
                        downstreamProxyStr,
                        openFlag: true,
                        fromMITM: props.fromMITM,
                      })
                    })
                  }
                >
                  FUZZ
                </YakitButton>
              )}
              {showDefaultExtra && (
                <>
                  <Tooltip title={t('NewHTTPPacketEditor.noWrap')}>
                    <YakitButton
                      size={'small'}
                      type={noWordwrap ? 'text' : 'primary'}
                      icon={<EnterOutlined />}
                      onClick={() => {
                        setNoWordwrap(!noWordwrap)
                      }}
                    />
                  </Tooltip>
                  {!props.noSetIngEditor && (
                    <YakitPopover
                      title={t('NewHTTPPacketEditor.configureEditor')}
                      content={
                        <>
                          <Form
                            onSubmitCapture={(e) => {
                              e.preventDefault()
                            }}
                            size={'small'}
                            layout={'horizontal'}
                            wrapperCol={{ span: 16 }}
                            labelCol={{ span: 8 }}
                          >
                            {(fontSize || 0) > 0 && (
                              <Form.Item label={t('NewHTTPPacketEditor.fontSize')}>
                                <div style={{ display: 'flex', width: 120, gap: 4 }}>
                                  <YakitSelect
                                    options={fontSizeOptions.map((val) => ({
                                      label: val,
                                      value: val,
                                    }))}
                                    value={fontSize}
                                    onChange={(size) => {
                                      setFontSize(size)
                                    }}
                                  />
                                  <span style={{ color: 'var(--Colors-Use-Neutral-Text-1-Title)' }}>px</span>
                                </div>
                              </Form.Item>
                            )}
                            <Form.Item label={t('NewHTTPPacketEditor.fullScreen')} style={{ marginBottom: 4 }}>
                              <YakitButton
                                size={'small'}
                                type={'text'}
                                icon={<FullscreenOutlined />}
                                disabled={props.disableFullscreen}
                                onClick={() => {
                                  showYakitDrawer({
                                    title: t('NewHTTPPacketEditor.fullScreen'),
                                    width: '100%',
                                    content: (
                                      <div
                                        style={{
                                          height: '100%',
                                          width: '100%',
                                        }}
                                      >
                                        <NewHTTPPacketEditor {...props} disableFullscreen={true} defaultHeight={670} />
                                      </div>
                                    ),
                                  })
                                  setPopoverVisible(false)
                                }}
                              />
                            </Form.Item>
                          </Form>
                        </>
                      }
                      onOpenChange={(v) => {
                        setPopoverVisible(v)
                      }}
                      styles={{ body: { width: 350 } }}
                      open={popoverVisible}
                    >
                      <YakitButton icon={<SettingOutlined />} type={'text'} size={'small'} />
                    </YakitPopover>
                  )}
                </>
              )}
              {props.extraEnd}
            </EditorToolbar>
          )
        }
        children={
          <>
            {props.children ? (
              <>{props.children}</>
            ) : (
              <div style={{ flex: 1, overflow: 'hidden' }}>
                {empty && props.emptyOr}
                {props.renderHtml || renderHtml}
                {type !== 'hex' && noShowHex && !empty && !renderHtml && !props.renderHtml && (
                  <HTTPPacketYakitEditor
                    fromMITM={props.fromMITM}
                    keepSearchName={keepSearchName}
                    theme={props.theme}
                    noLineNumber={props.noLineNumber}
                    lineNumbersMinChars={props.lineNumbersMinChars}
                    noMiniMap={props.noMinimap}
                    type={props.language || 'http'}
                    originValue={showValue}
                    value={props.readOnly && showValue.length > 0 ? showValue : strValue}
                    readOnly={props.readOnly}
                    disabled={props.disabled}
                    setValue={props.preserveHeadersOnRefresh ? onPacketEdit : setStrValue}
                    noWordWrap={noWordwrap}
                    fontSize={fontSize}
                    showLineBreaks={showLineBreaks}
                    contextMenu={props.contextMenu}
                    noPacketModifier={props.noPacketModifier}
                    noOpenPacketNewWindow={props.noOpenPacketNewWindow}
                    editorDidMount={handleEditorMount}
                    editorOperationRecord={editorOperationRecord}
                    defaultHttps={props.defaultHttps}
                    isWebSocket={props.isWebSocket}
                    webSocketValue={props.webSocketValue}
                    webSocketToServer={props.webSocketToServer}
                    webFuzzerValue={props.webFuzzerValue}
                    requestHeadersHidden={requestHeadersHidden}
                    webFuzzerCallBack={props.webFuzzerCallBack}
                    editorId={editorId}
                    highLightText={editorHighLightText}
                    highLightFind={editorHighLightFind}
                    isPositionHighLightCursor={isPositionHighLightCursor}
                    highLightFindClass={highLightFindClass}
                    downstreamProxyStr={downstreamProxyStr}
                    url={props.url}
                    downbodyParams={props.downbodyParams}
                    onlyBasicMenu={props.onlyBasicMenu}
                    showDownBodyMenu={props.showDownBodyMenu}
                    noSendToComparer={props.noSendToComparer}
                    onClickUrlMenu={props.onClickUrlMenu}
                    onClickUrlWithoutQueryMenu={props.onClickUrlWithoutQueryMenu}
                    onClickOpenBrowserMenu={props.onClickOpenBrowserMenu}
                    onClickOpenPacketNewWindowMenu={props.onClickOpenPacketNewWindowMenu}
                    fixContentType={props.fixContentType}
                    originalContentType={props.originalContentType}
                    fixContentTypeHoverMessage={props.fixContentTypeHoverMessage}
                    contextMenuPacket={{
                      role: isResponse ? 'response' : 'request',
                      httpsState: props.defaultHttps === undefined ? undefined : props.defaultHttps ? 'https' : 'http',
                      source: props.fromMITM ? 'MITM' : 'http-packet-editor',
                      ...props.contextMenuPacket,
                    }}
                    {...props.extraEditorProps}
                    foldBinaryFuzztag={foldBinaryFuzztag}
                  />
                )}
                {showHexView && !empty && !renderHtml && !props.renderHtml && (
                  <React.Suspense fallback={null}>
                    <BinaryFuzztagHexEditor
                      key={hexMountKey}
                      dataRef={hexDataRef}
                      packetSegments={hexSegments}
                      readOnly={!!props.readOnly}
                      onChange={handleHexEditorChange}
                    />
                  </React.Suspense>
                )}
              </div>
            )}
          </>
        }
      />
    </div>
  )
})

interface NewHTTPCardProps {
  loading?: boolean
  bordered?: boolean
  title?: React.ReactNode
  extra?: React.ReactNode
  children?: React.ReactNode
}

export const NewHTTPCard: React.FC<NewHTTPCardProps> = (props) => {
  const { loading, bordered, title, extra, children } = props
  return (
    <div className={styles['new-http-packet-editor']}>
      <Card
        data-antd-card
        className={'flex-card'}
        size={'small'}
        loading={loading}
        variant={bordered === false ? 'borderless' : 'outlined'}
        style={{ height: '100%', width: '100%', backgroundColor: 'var(--Colors-Use-Basic-Background)' }}
        title={title}
        styles={{ body: { padding: 0, width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' } }}
        extra={extra}
      >
        {children}
      </Card>
    </div>
  )
}
