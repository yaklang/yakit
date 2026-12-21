import React, { useImperativeHandle, useMemo, useState } from 'react'
import { HeaderVisibilityButton, type IMonacoEditor, NewHTTPPacketEditor } from '@/utils/editors'
import { insertFileFuzzTag, insertTemporaryFileFuzzTag } from '../InsertFileFuzzTag'
import { monacoEditorWrite } from '../fuzzerTemplates'
import type { OtherMenuListProps } from '@/components/yakitUI/YakitEditor/YakitEditorType'
import { copyAsUrl, ByteCountTag, showDictsAndSelect } from '../HTTPFuzzerPage'
import { showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { setRemoteValue } from '@/utils/kv'
import { useMemoizedFn } from 'ahooks'
import { yakitNotify } from '@/utils/notification'
import { openExternalWebsite, openPacketNewWindow } from '@/utils/openWebsite'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { useSelectionByteCount } from '@/components/yakitUI/YakitEditor/useSelectionByteCount'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import {
  buildLargeRequestFileTagEdit,
  type LargeRequestReplacementMarker,
} from '@/pages/mitm/MITMManual/largeMultipartReplacement'
import { LargeRequestFileReplaceModal } from '@/pages/mitm/MITMManual/LargeMultipartFileReplaceModal'
const { ipcRenderer } = window.require('electron')

const HTTPFuzzerHotPatch = React.lazy(() =>
  import('../HTTPFuzzerHotPatch').then(({ HTTPFuzzerHotPatch }) => ({
    default: HTTPFuzzerHotPatch,
  })),
)

export interface WebFuzzerNewEditorProps {
  ref?: any
  refreshTrigger: boolean
  /** casual 审阅分段写回时递增，与 refreshTrigger 组合以强制请求编辑器同步 `requestRef`（避免仅 ref 更新子组件未吃到新 props） */
  casualEditorApplyNonce?: number
  request: string
  requestHeadersHidden?: boolean
  preserveHeadersOnRefresh?: boolean
  onRequestHeadersHiddenChange?: (hidden: boolean) => void
  hex: boolean
  isHttps: boolean
  hotPatchCode: string
  hotPatchCodeWithParamGetter: string
  setRequest: (s: string) => void
  setHotPatchCode: (s: string) => void
  setHotPatchCodeWithParamGetter: (s: string) => void
  firstNodeExtra?: (headerVisibilityToggle?: React.ReactNode) => JSX.Element
  pageId: string
  oneResponseValue?: {
    [key: string]: any
  }
  privacy?: boolean
  foldBinaryFuzztag?: boolean
  binaryFoldThreshold?: number
  binarySettings?: React.ReactElement
}
export const WebFuzzerNewEditor: React.FC<WebFuzzerNewEditorProps> = React.memo(
  React.forwardRef((props, ref) => {
    const {
      refreshTrigger,
      casualEditorApplyNonce = 0,
      request,
      setRequest,
      isHttps,
      hotPatchCode,
      hotPatchCodeWithParamGetter,
      setHotPatchCode,
      setHotPatchCodeWithParamGetter,
      firstNodeExtra,
      pageId,
      oneResponseValue,
      hex,
      privacy,
      foldBinaryFuzztag,
    } = props
    const { t, i18nRefresh } = useI18nNamespaces(['webFuzzer', 'mitm', 'yakitUi'])
    const [reqEditor, setReqEditor] = useState<IMonacoEditor>()
    const selectionByteCount = useSelectionByteCount(reqEditor, 500)

    const [newRequest, setNewRequest] = useState<string>(request) // 由于传过来的request是ref 值变化并不会导致重渲染 这里拿到的request还是旧值

    // 超大请求占位标记的替换状态（key -> 替换结果）
    const [largeRequestReplacements, setLargeRequestReplacements] = useState<Record<string, { Filename: string }>>({})

    const replaceMarkerWithFileTag = useMemoizedFn(
      (marker: LargeRequestReplacementMarker, filePath: string, filename: string) => {
        if (!reqEditor) return
        const model = reqEditor.getModel()
        if (!model) return
        const lineContent = model.getLineContent(marker.lineNumber)
        const replacement = buildLargeRequestFileTagEdit(marker, filePath, lineContent)
        const range = {
          startLineNumber: marker.lineNumber,
          startColumn: 1,
          endLineNumber: marker.lineNumber,
          endColumn: replacement.endColumn,
        }
        reqEditor.pushUndoStop()
        const saved = reqEditor.executeEdits('large-request-replace', [
          {
            range,
            text: replacement.text,
            forceMoveMarkers: false,
          },
        ])
        if (!saved) return
        reqEditor.pushUndoStop()
        // 撤销和重做只改变源码，显示名随实际资源路径查找。
        setLargeRequestReplacements((previous) => ({
          ...previous,
          [filePath]: { Filename: filename },
        }))
        yakitNotify('success', t('WebFuzzerNewEditor.replacedWithFileFuzztag', { filename }))
      },
    )

    const openLargeRequestFileReplace = useMemoizedFn((marker: LargeRequestReplacementMarker) => {
      const modal = showYakitModal({
        title:
          marker.kind === 'body'
            ? t('MITMManual.replace_large_body_title', { size: marker.sizeVerbose })
            : t('MITMManual.replace_large_file_title', { filename: marker.filename }),
        width: 560,
        footer: null,
        content: (
          <LargeRequestFileReplaceModal
            marker={marker}
            mode="fuzzer"
            onCancel={() => modal.destroy()}
            onComplete={(result) => {
              replaceMarkerWithFileTag(marker, result.Filename, result.DisplayName || result.Filename)
              modal.destroy()
            }}
          />
        ),
        onCancel: () => modal.destroy(),
      })
    })
    useImperativeHandle(
      ref,
      () => ({
        reqEditor,
      }),
      [reqEditor],
    )
    const hotPatchTrigger = useMemoizedFn(() => {
      const m = showYakitModal({
        title: null,
        width: '80%',
        footer: null,
        maskClosable: false,
        closable: false,
        hiddenHeader: true,
        keyboard: false,
        content: (
          <React.Suspense fallback={null}>
            <HTTPFuzzerHotPatch
              pageId={pageId}
              initialHotPatchCode={hotPatchCode}
              initialHotPatchCodeWithParamGetter={hotPatchCodeWithParamGetter}
              onInsert={(tag) => {
                if (reqEditor) monacoEditorWrite(reqEditor, tag)
                m.destroy()
              }}
              onSaveCode={(code) => {
                setHotPatchCode(code)
              }}
              onSaveHotPatchCodeWithParamGetterCode={(code) => {
                setHotPatchCodeWithParamGetter(code)
                setRemoteValue(FuzzerRemoteGV.WEB_FUZZ_HOTPATCH_WITH_PARAM_CODE, code)
              }}
              onCancel={() => m.destroy()}
            />
          </React.Suspense>
        ),
      })
    })
    const editorRightMenu: OtherMenuListProps = useMemo(() => {
      return {
        insertLabelTag: {
          menu: [
            { type: 'divider' },
            {
              key: 'insert-label-tag',
              label: t('WebFuzzerNewEditor.insertTagOrDictionary'),
              children: [
                { key: 'insert-nullbyte', label: t('WebFuzzerNewEditor.insertEmptyByteTag') },
                { key: 'insert-empty-hex', label: t('WebFuzzerNewEditor.insertEmptyHexTag') },
                { key: 'insert-temporary-file-tag', label: t('WebFuzzerNewEditor.insertTempDictionary') },
                { key: 'insert-intruder-tag', label: t('WebFuzzerNewEditor.insertFuzzDictionaryTag') },
                { key: 'insert-hotpatch-tag', label: t('WebFuzzerNewEditor.insertHotReloadTag') },
                { key: 'insert-fuzzfile-tag', label: t('WebFuzzerNewEditor.insertFileTag') },
              ],
            },
          ],
          onRun: (editor, key) => {
            switch (key) {
              case 'insert-nullbyte':
                editor.trigger('keyboard', 'type', { text: '{{hexd(00)}}' })
                return
              case 'insert-empty-hex':
                editor.trigger('keyboard', 'type', { text: '{{hexd()}}' })
                return
              case 'insert-temporary-file-tag':
                insertTemporaryFileFuzzTag((i) => monacoEditorWrite(editor, i))
                return
              case 'insert-intruder-tag':
                showDictsAndSelect((i) => {
                  monacoEditorWrite(editor, i, editor.getSelection())
                })
                return
              case 'insert-hotpatch-tag':
                hotPatchTrigger()
                return
              case 'insert-fuzzfile-tag':
                insertFileFuzzTag((i) => monacoEditorWrite(editor, i))
                return

              default:
                break
            }
          },
        },
      }
    }, [i18nRefresh])

    const copyUrl = useMemoizedFn(() => {
      copyAsUrl({ Request: newRequest, IsHTTPS: isHttps }, 'withQuery')
    })
    const copyUrlWithoutQuery = useMemoizedFn(() => {
      copyAsUrl({ Request: newRequest, IsHTTPS: isHttps }, 'withoutQuery')
    })
    const onClickOpenBrowserMenu = useMemoizedFn(() => {
      ipcRenderer
        .invoke('ExtractUrl', { Request: newRequest, IsHTTPS: isHttps })
        .then((data: { Url: string }) => {
          openExternalWebsite(data.Url)
        })
        .catch((e) => {
          yakitNotify('error', t('WebFuzzerNewEditor.copyUrlFailed'))
        })
    })

    return (
      <NewHTTPPacketEditor
        showHeaderVisibilityToggle
        hideHeaderVisibilityButton={!!firstNodeExtra}
        requestHeadersHidden={props.requestHeadersHidden}
        preserveHeadersOnRefresh={props.preserveHeadersOnRefresh}
        onRequestHeadersHiddenChange={props.onRequestHeadersHiddenChange}
        defaultHttps={isHttps}
        isShowBeautifyRender={false}
        showDefaultExtra={false}
        refreshTrigger={`${refreshTrigger}_${casualEditorApplyNonce}`}
        noMinimap={true}
        utf8={true}
        originValue={request}
        contextMenu={editorRightMenu}
        onEditor={setReqEditor}
        onChange={(i) => {
          setNewRequest(i)
          setRequest(i)
        }}
        editorOperationRecord="HTTP_FUZZER_PAGE_EDITOR_RECORF"
        extraEditorProps={{
          isShowSelectRangeMenu: true,
          pageId,
          privacy,
          showHostHint: true,
          foldBinaryFuzztag,
          binaryFoldThreshold: props.binaryFoldThreshold,
          binarySettings: props.binarySettings,
          onReplaceLargeBinaryFile: openLargeRequestFileReplace,
          largeBinaryFileHints: largeRequestReplacements,
          glyphMargin: true,
        }}
        title={
          <span style={{ fontSize: 12 }}>
            Request&nbsp;&nbsp;
            <ByteCountTag selectionByteCount={selectionByteCount} itemKey="httpfuzzerRes" />
          </span>
        }
        extraEnd={firstNodeExtra?.(
          <HeaderVisibilityButton
            role="request"
            hidden={!!props.requestHeadersHidden}
            disabled={hex}
            onToggle={() => props.onRequestHeadersHiddenChange?.(!props.requestHeadersHidden)}
          />,
        )}
        onClickUrlMenu={copyUrl}
        onClickUrlWithoutQueryMenu={copyUrlWithoutQuery}
        onClickOpenBrowserMenu={onClickOpenBrowserMenu}
        onClickOpenPacketNewWindowMenu={useMemoizedFn(() => {
          openPacketNewWindow({
            request: {
              originValue: newRequest,
            },
            response: oneResponseValue ? { ...oneResponseValue } : undefined,
          })
        })}
        noShowHex={!hex}
      />
    )
  }),
)
