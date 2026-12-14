import type React from 'react'
import { useState } from 'react'
import { LegacyButton as Button } from '@/components/yakitUI/YakitButton/LegacyButton'
import { YakitPageHeader } from '../../components/YakitPageHeader'
import type { YakScript } from '../invoker/schema'
import MDEditor from '@uiw/react-md-editor'
import { success } from '../../utils/notification'

const { ipcRenderer } = window.require('electron')

export interface DocumentEditorProp {
  yakScript: YakScript
  markdown: string
  onFinished: () => any
}

export const DocumentEditor: React.FC<DocumentEditorProp> = (props) => {
  const [markdown, setMarkdown] = useState(props.markdown)

  return (
    <div>
      <YakitPageHeader
        title={'编辑/添加模块文档'}
        subTitle={props.yakScript.ScriptName + `[${props.yakScript.Id}]`}
        extra={[
          <Button
            type={'primary'}
            onClick={(e) => {
              ipcRenderer
                .invoke('SaveMarkdownDocument', {
                  YakScriptId: props.yakScript.Id,
                  YakScriptName: props.yakScript.ScriptName,
                  Markdown: markdown,
                })
                .then(() => {
                  success('保存文档成功')
                })
                .catch((e: any) => {
                  console.info(e)
                })
                .finally()
            }}
          >
            保存 / 创建文档
          </Button>,
        ]}
      />
      <MDEditor value={markdown} onChange={(e) => setMarkdown(e || '')} maxHeight={1000} height={700}></MDEditor>
    </div>
  )
}
