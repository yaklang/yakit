import type { AIMarkdownProps } from './type'
import React, { type ReactNode, useState } from 'react'
import type { ReportItem } from '@/pages/assetViewer/reportRenders/schema'
import { useCreation, useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import styles from './AIMarkdown.module.scss'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import {
  ChevronsDownUpOutlined,
  ChevronsUpDownOutlined,
  DocumentDuplicateOutlined,
  DownloadOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { OutlineNotebookIcon } from '@yakit-libs/yakit-ui-icons/oldicon/OutlineNotebookIcon'
import { ColorsPreViewMDIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ColorsPreViewMDIcon'
import { ColorsSourceCodeIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ColorsSourceCodeIcon'
import { Tooltip } from 'antd'
import { StreamMarkdown } from '@/pages/assetViewer/reportRenders/markdownRender'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import moment from 'moment'
import { setClipboardText } from '@/utils/clipboard'
import { saveABSFileToOpen } from '@/utils/openWebsite'
import { useGoEditNotepad } from '@/pages/notepadManage/hook/useGoEditNotepad'
import type { ModifyNotepadPageInfoProps } from '@/store/pageInfo'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { isAuxOrChildWindow } from '@/utils/isAuxOrChildWindow'
import { useUiExpand } from '@/pages/ai-re-act/hooks/useUiExpand'

// 从消息内容提取正文，避免复制预览控件，也适用于未挂载预览的源码模式。
function getMarkdownBody(content: string) {
  const fragment = DOMPurify.sanitize(marked.parse(content, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_ATTR: ['alt'],
  })
  fragment.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
  fragment.querySelectorAll('img').forEach((img) => img.replaceWith(img.alt))
  fragment.querySelectorAll('table').forEach((table) => {
    const rows = Array.from(table.rows, (row) => Array.from(row.cells, (cell) => cell.textContent).join('\t'))
    table.replaceWith(rows.join('\n'))
  })
  return fragment.textContent.replace(/^\n+|\n+$/g, '')
}

export const AIMarkdown: React.FC<AIMarkdownProps> = React.memo((props) => {
  const { content, nodeLabel, className, referenceNode, streaming, token } = props
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  const { goAddNotepad } = useGoEditNotepad()

  const [type, setType] = useState<'preview' | 'code'>('preview')
  const [copyOpen, setCopyOpen] = useState(false)
  const [expand, setExpand] = useUiExpand(token || '', true)
  const item: ReportItem = useCreation(() => {
    const value: ReportItem = {
      type: '',
      content: content,
    }
    return value
  }, [content])
  const renderContent = () => {
    let content: ReactNode = <></>
    switch (type) {
      case 'preview':
        content = (
          <StreamMarkdown
            wrapperClassName={classNames(styles['ai-milkdown'], {
              [styles['ai-milkdown-mini']]: !expand,
              // 流式输出期间开启淡入渲染（纯 CSS 遮罩，零每帧 JS 开销），结束后自动关闭
              ['stream-markdown-streaming']: !!streaming,
            })}
            content={item.content}
          />
        )
        break
      case 'code':
        content = (
          <div
            className={classNames(styles['ai-milkdown-code'], {
              [styles['ai-milkdown-code-mini']]: !expand,
            })}
          >
            <YakitEditor type="plaintext" readOnly={true} value={item.content} />
          </div>
        )
        break
      default:
        break
    }
    return content
  }
  const onDown = useMemoizedFn((e) => {
    e.stopPropagation()
    const time = moment().valueOf()
    saveABSFileToOpen(`${nodeLabel}-${time}.md`, item.content)
  })
  const onGoToNote = useMemoizedFn(() => {
    const params: ModifyNotepadPageInfoProps = {
      title: '',
      content: item.content,
    }
    goAddNotepad(params)
  })

  // 判断路由，子窗口有些功能不展示
  const isChildWindow = isAuxOrChildWindow()

  return (
    <div className={classNames(styles['ai-milkdown-wrapper'], className)}>
      <div className={styles['ai-milkdown-body']}>
        <div className={styles['hover-actions']}>
          <YakitDropdownMenu
            dropdown={{ trigger: ['click'], placement: 'bottomRight', open: copyOpen, onOpenChange: setCopyOpen }}
            menu={{
              width: 88,
              data: [
                { key: 'source', label: t('AIMarkdown.source') },
                { key: 'body', label: t('AIMarkdown.body') },
              ],
              onClick: ({ key, domEvent }) => {
                domEvent.stopPropagation()
                setCopyOpen(false)
                setClipboardText(key === 'source' ? content : getMarkdownBody(content))
              },
            }}
          >
            <Tooltip title={t('YakitButton.copy')} open={copyOpen ? false : undefined}>
              <YakitButton
                size="small"
                type="text2"
                aria-label={t('YakitButton.copy')}
                aria-haspopup="menu"
                aria-expanded={copyOpen}
                icon={<DocumentDuplicateOutlined color="currentColor" />}
                onClick={(e) => {
                  e.stopPropagation()
                  setCopyOpen(!copyOpen)
                }}
              />
            </Tooltip>
          </YakitDropdownMenu>
          {!isChildWindow && (
            <Tooltip title={t('AIMarkdown.openFromNotepad')}>
              <YakitButton size="small" type="text2" icon={<OutlineNotebookIcon />} onClick={onGoToNote} />
            </Tooltip>
          )}
          <Tooltip title={t('AIMarkdown.downloadMd')}>
            <YakitButton size="small" type="text2" icon={<DownloadOutlined color="currentColor" />} onClick={onDown} />
          </Tooltip>
          <Tooltip title={type === 'code' ? t('AIMarkdown.switchToPreview') : t('AIMarkdown.switchToSource')}>
            <YakitButton
              size="small"
              type="text"
              icon={type === 'code' ? <ColorsSourceCodeIcon /> : <ColorsPreViewMDIcon />}
              onClick={() => setType(type === 'code' ? 'preview' : 'code')}
            />
          </Tooltip>
          <Tooltip title={expand ? t('YakitButton.collapse') : t('YakitButton.expand')}>
            <YakitButton
              size="small"
              type="text2"
              onClick={() => setExpand((v) => !v)}
              icon={
                expand ? (
                  <ChevronsDownUpOutlined color="currentColor" />
                ) : (
                  <ChevronsUpDownOutlined color="currentColor" />
                )
              }
            />
          </Tooltip>
        </div>
        {renderContent()}
        {referenceNode}
      </div>
    </div>
  )
})
