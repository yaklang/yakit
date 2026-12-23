import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'
import type { AdvancedConfigValueProps } from './HttpQueryAdvancedConfig/HttpQueryAdvancedConfigType'

const { ipcRenderer } = window.require('electron')

export interface WebFuzzerTabParams {
  isHttps?: boolean
  request?: string
  requestHeadersHidden?: boolean
  downstreamProxyStr?: string
  shareContent?: string
  openFlag?: boolean
  fromMITM?: boolean
  MITMData?: string
  isCache?: boolean
  advancedConfigValue?: AdvancedConfigValueProps
}

// 发送时记录来源的开关，列表等没有独立开关的入口使用共享设置。
export const sendToWebFuzzer = (params: WebFuzzerTabParams) =>
  ipcRenderer.invoke('send-to-tab', {
    type: 'fuzzer',
    data: {
      ...params,
      requestHeadersHidden: params.requestHeadersHidden ?? useEditorHeaderVisibility.getState().hidden.request,
    },
  })
