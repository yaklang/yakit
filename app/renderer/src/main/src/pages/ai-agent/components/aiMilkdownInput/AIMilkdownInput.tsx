import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import React, { useEffect, useImperativeHandle } from 'react'
import { Milkdown, MilkdownProvider, useEditor } from '@milkdown/react'
import { ProsemirrorAdapterProvider } from '@prosemirror-adapter/react'
import { $remark, callCommand, getMarkdown } from '@milkdown/kit/utils'
import type { AIMilkdownInputBaseProps, AIMilkdownInputProps } from './type'
import {
  defaultValueCtx,
  Editor,
  EditorStatus,
  editorViewCtx,
  editorViewOptionsCtx,
  parserCtx,
  rootCtx,
} from '@milkdown/kit/core'
import { listener, listenerCtx } from '@milkdown/kit/plugin/listener'
import { useNodeViewFactory, usePluginViewFactory } from '@prosemirror-adapter/react'
import { $view } from '@milkdown/kit/utils'
import { type Ctx } from '@milkdown/kit/ctx'
import { codeBlockSchema, commonmark, imageSchema } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import classNames from 'classnames'
import '@/components/MilkdownEditor/css/index.scss'
import styles from './AIMilkdownInput.module.scss'
import { gapCursorPlugin } from '@milkdown/kit/plugin/cursor'
import { history } from '@milkdown/kit/plugin/history'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { placeholderConfig, placeholderPlugin } from '@/components/MilkdownEditor/Placeholder'
import { AICustomMention, aiMentionFactory, AIMilkdownMention } from './aiMilkdownMention/AIMilkdownMention'
import { aiMentionCustomPlugin, aiMentionCustomSchema } from './aiMilkdownMention/aiMentionPlugin'
import type { AIMentionCommandParams } from './aiMilkdownMention/aiMentionPlugin'
import { IMAGE_ATTACHMENT_TITLE } from './utils'
import { AIMilkdownModeSlash, aiModeSlashFactory } from './aiMilkdownModeSlash/AIMilkdownModeSlash'
import directive from 'remark-directive'
import { useMemoizedFn } from 'ahooks'
import { aiCustomPlugin, insertAIMention } from './customPlugin'
import { fallbackTextDirective } from './fallbackTextDirective'
import { customShiftEnterPlugin } from '@/components/MilkdownEditor/utils/utils'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { upload, uploadConfig } from '@milkdown/kit/plugin/upload'
import { Fragment, type Schema, Slice } from '@milkdown/kit/prose/model'
import { AICustomFile } from './aiCustomFile/AICustomFile'
import { yakitNotify } from '@/utils/notification'
import useSessionId from '@/pages/ai-re-act/hooks/useSessionId'
import { MAX_ATTACHMENTS_PER_BATCH } from '../../template/type'

import { AICustomCode } from './aiCustomCode/AICustomCode'
import { showByRightContext } from '@/components/yakitUI/YakitMenu/showByRightContext'
import { AICustomResourceReference } from './aiMilkdownResourceReference/AICustomResourceReference'
import {
  aiResourceReferenceCustomPlugin,
  aiResourceReferenceCustomSchema,
} from './aiMilkdownResourceReference/aiResourceReferencePlugin'
import { AICustomCodeRef } from './aiCodeBlock/AICodeBlock'
import {
  aiCodeBlockCommand,
  aiCodeBlockCustomPlugin,
  aiCodeBlockCustomSchema,
  type AICodeBlockCommandParams,
} from './aiCodeBlock/aiCustomCodeBlockPlugin'

const remarkDirective = $remark(`remark-directive`, () => directive)

export const AIMilkdownInputBase: React.FC<AIMilkdownInputBaseProps> = React.memo(
  React.forwardRef((props, ref) => {
    const {
      readonly,
      defaultValue,
      onUpdateContent,
      onUpdateEditor,
      classNameWrapper,
      onMemfitExtra,
      filterMode,
      chatDataStoreKey,
    } = props
    const { t, i18nRefresh } = useI18nNamespaces(['aiAgent'])
    const nodeViewFactory = useNodeViewFactory()
    const pluginViewFactory = usePluginViewFactory()

    const { getSession } = useSessionId()
    const { activeChat } = useAIAgentStore()
    const sessionIdRef = React.useRef<string>(activeChat?.SessionID || '') // 作为当前对话得文件路径
    useEffect(() => {
      sessionIdRef.current = activeChat?.SessionID || ''
    }, [activeChat?.SessionID])
    const chatDataStoreKeyRef = React.useRef(chatDataStoreKey)
    chatDataStoreKeyRef.current = chatDataStoreKey

    useImperativeHandle(
      ref,
      () => ({
        setMention: (v: AIMentionCommandParams) => {
          onSetMention(v)
        },
        setCodeRef: (v: AICodeBlockCommandParams) => {
          onSetCodeRef(v)
        },
        getSessionId: () => sessionIdRef.current,
      }),
      [],
    )
    const getMaterials = useMemoizedFn(() => ({ materials: props.materials, focusMode: props.focusMode }))
    const placeholderText = t('AIMilkdownInput.placeholder')
    const placeholderParts = placeholderText
      .split(/([@/])/)
      .map((part) => part.trim())
      .filter(Boolean)
    const { get, loading } = useEditor(
      (root) => {
        const editor = Editor.make()
        // Milkdown 跳过不计入历史的图片回写。保存后和延迟的编辑通知都读取当前文档，避免旧 Blob 覆盖新路径。
        let lastMarkdown: string | undefined
        const notifyContent = () => {
          if (!onUpdateContent || editor.status !== EditorStatus.Created) return
          const markdown = editor.action(getMarkdown())
          if (markdown === lastMarkdown) return
          lastMarkdown = markdown
          onUpdateContent(markdown)
        }
        const createImageNodes = (files: FileList, schema: Schema) => {
          const images: File[] = []
          for (const file of files) {
            if (!file.type.startsWith('image/')) continue
            if (file.size > 1024 * 1024) {
              yakitNotify('error', '图片大小不能超过1M')
              continue
            }
            images.push(file)
          }

          if (images.length > MAX_ATTACHMENTS_PER_BATCH) {
            yakitNotify(
              'warning',
              t('AIAddMaterialsPopover.attachmentLimitExceeded', {
                count: images.length,
                max: MAX_ATTACHMENTS_PER_BATCH,
              }),
            )
            return []
          }

          if (!images.length) return []
          sessionIdRef.current = getSession(sessionIdRef.current)
          return images.map((image) =>
            schema.nodes.image.create({
              src: URL.createObjectURL(image),
              alt: image.name,
              title: IMAGE_ATTACHMENT_TITLE,
            }),
          )
        }
        const uploadPlugins = [
          upload,
          $view(imageSchema.node, () =>
            nodeViewFactory({
              component: () => (
                <AICustomFile
                  sessionId={sessionIdRef.current}
                  chatDataStoreKey={chatDataStoreKeyRef.current}
                  onSaved={notifyContent}
                />
              ),
            }),
          ),
          (ctx: Ctx) => () => {
            ctx.update(uploadConfig.key, (prev) => ({
              ...prev,
              uploader: async (files, schema) => createImageNodes(files, schema),
            }))
          },
        ].flat()
        const mentionPlugin = [
          ...aiMentionCustomPlugin(),
          aiMentionFactory,
          $view(aiMentionCustomSchema.node, () =>
            nodeViewFactory({
              component: () => <AICustomMention />,
            }),
          ),
          (ctx: Ctx) => () => {
            ctx.set(aiMentionFactory.key, {
              view: pluginViewFactory({
                component: () => (
                  <AIMilkdownMention
                    onMemfitExtra={onMemfitExtra}
                    filterMode={filterMode}
                    getMaterials={getMaterials}
                  />
                ),
              }),
            })
          },
        ].flat()
        const modeSlashPlugin = readonly
          ? []
          : [
              aiModeSlashFactory,
              (ctx: Ctx) => () => {
                ctx.set(aiModeSlashFactory.key, {
                  view: pluginViewFactory({
                    component: () => <AIMilkdownModeSlash />,
                  }),
                })
              },
            ].flat()
        const codeBlockPlugin = [
          ...aiCodeBlockCustomPlugin(),
          $view(aiCodeBlockCustomSchema.node, () =>
            nodeViewFactory({
              component: () => <AICustomCodeRef />,
            }),
          ),
        ].flat()
        const resourceReferencePlugins = [
          ...aiResourceReferenceCustomPlugin(),
          $view(aiResourceReferenceCustomSchema.node, () => nodeViewFactory({ component: AICustomResourceReference })),
        ].flat()
        const codePlugin = [
          $view(codeBlockSchema.node, () => {
            return nodeViewFactory({
              component: () => <AICustomCode />,
            })
          }),
        ].flat()
        const placeholder = [
          placeholderConfig,
          placeholderPlugin,
          (ctx: Ctx) => () => {
            ctx.update(placeholderConfig.key, (prev) => ({ ...prev, mode: 'doc' as const, text: '' }))
          },
        ]

        let deletingComposition = false
        const customPlugin = [...aiCustomPlugin()]

        return (
          editor
            .config((ctx) => {
              ctx.set(rootCtx, root)
              // 配置为只读
              ctx.set(editorViewOptionsCtx, {
                editable: () => !readonly,
                attributes: { 'aria-placeholder': placeholderText },
                handleDOMEvents: {
                  keydown: (view, event) => {
                    deletingComposition =
                      (view.composing || event.isComposing) && (event.code === 'Backspace' || event.key === 'Backspace')
                    return false
                  },
                  keyup: () => {
                    deletingComposition = false
                    return false
                  },
                  compositionend: (view, event) => {
                    const cleared = deletingComposition && !event.data
                    deletingComposition = false
                    setTimeout(() => {
                      if (view.isDestroyed || !view.dom.isConnected || view.composing) return
                      const doc = view.dom.ownerDocument
                      if (view.hasFocus()) {
                        if (!view.dom.contains(doc.getSelection()?.anchorNode ?? null)) view.focus()
                      } else if (cleared && doc.activeElement === doc.body && doc.hasFocus()) {
                        // 退格清空拼音后焦点可能回到页面。用户已切到其他控件时不抢焦点。
                        view.focus()
                      }
                    }, 0)
                    return false
                  },
                },
                // 剪贴板可能同时提供图片文件和临时 HTML 地址。直接插入文件，避免异步占位打断后续输入。
                handlePaste: (view, event, slice) => {
                  const files = event.clipboardData?.files
                  if (!view.editable || !files?.length) return false
                  if (!Array.from(files).some((file) => file.type.startsWith('image/'))) return false
                  if (slice.content.textBetween(0, slice.content.size).trim()) return false
                  const images = createImageNodes(files, view.state.schema)
                  if (images.length) {
                    const content = new Slice(Fragment.fromArray(images), 0, 0)
                    view.dispatch(view.state.tr.replaceSelection(content).setMeta('uiEvent', 'paste').scrollIntoView())
                  }
                  return true
                },
              })
              ctx.set(defaultValueCtx, defaultValue || '')

              ctx.get(listenerCtx).updated(notifyContent)
            })
            .use(remarkDirective)
            .use(fallbackTextDirective)
            /* customShiftEnterPlugin 方法的注册顺序要先于commonmark，不然会失效，导致Shift-Enter尾部换行塌陷 */
            .use(customShiftEnterPlugin)
            .use(commonmark)
            .use(gfm)
            .use(gapCursorPlugin)
            .use(history)
            .use(clipboard)
            // placeholder
            .use(placeholder)
            // uploadPlugins
            .use(uploadPlugins)
            // listener
            .use(listener)
            // mention 提及@
            .use(mentionPlugin)
            // 模式选择 /
            .use(modeSlashPlugin)
            // HTTP 流量与漏洞风险引用
            .use(resourceReferencePlugins)
            // ```codePlugin```
            .use(codePlugin)
            // code block 代码块
            .use(codeBlockPlugin)
            // 自定义
            .use(customPlugin)
        )
      },
      [readonly, defaultValue, i18nRefresh],
    )
    useEffect(() => {
      if (loading) return
      const editor = get()
      if (editor) {
        onUpdateEditor?.(editor)
      }
    }, [loading, get])
    useEffect(() => {
      return () => {
        const value = get()?.action(getMarkdown()) || ''
        onUpdateContent && onUpdateContent(value)
      }
    }, [])

    const onSetMention = useMemoizedFn((params: AIMentionCommandParams) => {
      const editor = get()
      if (editor) insertAIMention(editor, params)
    })
    const onSetCodeRef = useMemoizedFn((params: AICodeBlockCommandParams) => {
      get()?.action(callCommand<AICodeBlockCommandParams>(aiCodeBlockCommand.key, params))
    })
    const onContextMenu = useMemoizedFn((e) => {
      e.stopPropagation()
      showByRightContext(
        {
          data: [{ label: '转为纯文本后按 Markdown 解析', key: 'pasteMarkdown' }],
          onClick: ({ key }) => {
            if (key === 'pasteMarkdown') {
              handlePasteMarkdown()
            }
          },
        },
        e.clientX,
        e.clientY,
      )
    })
    const handlePasteMarkdown = useMemoizedFn(async () => {
      const editor = get()
      if (!editor) return

      let text = ''
      try {
        text = await navigator.clipboard.readText()
      } catch (e) {
        yakitNotify('error', '读取剪贴板失败')
        return
      }

      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        const parser = ctx.get(parserCtx)
        const doc = parser(text)
        view.dispatch(view.state.tr.replaceSelectionWith(doc))
      })
    })
    return (
      <div
        hidden={props.hidden}
        className={classNames(styles['ai-milkdown-input'], classNameWrapper)}
        onContextMenu={onContextMenu}
      >
        <Milkdown />
        {/* 在段落外显示提示，避免 Chromium 删空拼音时因插入不可编辑节点丢失选区。 */}
        {!readonly && (
          <span className={styles.placeholder} aria-hidden="true">
            {placeholderParts.map((part, index) => (
              <span
                key={index}
                className={part === '@' || part === '/' ? styles['placeholder-symbol'] : styles['placeholder-hint']}
              >
                {part}
              </span>
            ))}
          </span>
        )}
      </div>
    )
  }),
)

export const AIMilkdownInput: React.FC<AIMilkdownInputProps> = React.memo(
  React.forwardRef((props, ref) => {
    return (
      <MilkdownProvider>
        <ProsemirrorAdapterProvider>
          <AIMilkdownInputBase {...props} ref={ref} />
        </ProsemirrorAdapterProvider>
      </MilkdownProvider>
    )
  }),
)
