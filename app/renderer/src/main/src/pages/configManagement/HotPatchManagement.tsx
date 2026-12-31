import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useMemoizedFn, useGetState, useInViewport } from 'ahooks'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { yakitFailed, yakitNotify } from '@/utils/notification'
import { type HotPatchTempItem, AddHotCodeTemplate, type HotCodeType } from '@/pages/fuzzer/hotPatchShared'
import { HotPatchDefaultContent, HotPatchTempDefault } from '@/defaultConstants/HTTPFuzzerPage'
import { AnalyzeHotPatchTempDefault, MITMHotPatchTempDefault } from '@/defaultConstants/mitm'
import { cloneDeep } from 'lodash'
import {
  PlusOutlined,
  TrashOutlined,
  PencilAltOutlined,
  TerminalOutlined,
  InformationCircleOutlined,
  PlusCircleOutlined,
  DocumentAddOutlined,
  MinusCircleOutlined,
  ExportOutlined,
  ImportOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { emitOpenEngineConsole } from '@/components/baseConsole/openEngineConsole'
import { Tooltip } from 'antd'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import classNames from 'classnames'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import useShortcutKeyTrigger from '@/utils/globalShortcutKey/events/useShortcutKeyTrigger'
import { getStorageHotPatchManagementShortcutKeyEvents } from '@/utils/globalShortcutKey/events/page/hotPatchManagement'
import { ShortcutKeyPage } from '@/utils/globalShortcutKey/events/pageMaps'
import { registerShortcutKeyHandle, unregisterShortcutKeyHandle } from '@/utils/globalShortcutKey/utils'
import type { YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { showByRightContext } from '@/components/yakitUI/YakitMenu/showByRightContext'
import { YakitAutoComplete } from '@/components/yakitUI/YakitAutoComplete/YakitAutoComplete'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { isEnpriTrace } from '@/utils/envfile'
import { NetWorkApi } from '@/services/fetch'
import type { API } from '@/services/swagger/resposeType'
import styles from './ConfigManagement.module.scss'
import { ChevronRightSolid, DotsVerticalSolid, PlaySolid, StopSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import {
  DEFAULT_GLOBAL_TEMPLATE_CONTENT,
  DEFAULT_GLOBAL_TEMPLATES,
  GLOBAL_HOT_PATCH_AUTO_START,
  useGlobalHotPatch,
  useGlobalHotPatchTag,
} from '@/store/globalHotPatch'
import { HotPatchTemplate } from '@/pages/invoker/data/MITMPluginTamplate'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { useStore } from '@/store'
import { formatTemplateTeams } from './utils'
import type { BatchExportHotPatchTemplateRef, BatchImportHotPatchTemplateRef } from './components/type'
import { BatchExportHotPatchTemplate } from './components/BatchExportHotPatchTemplate'
import { BatchImportHotPatchTemplate } from './components/BatchImportHotPatchTemplate'

const { ipcRenderer } = window.require('electron')

type PanelHotCodeType = Exclude<HotCodeType, 'global'>

interface HotPatchTemplateItem {
  Name: string
  Content: string
  Type: string
  Tags?: string[]
}

interface QueryHotPatchTemplateResponse {
  Data: HotPatchTemplateItem[]
}

interface StringFuzzerParams {
  Template: string
  HotPatchCode: string
  HotPatchCodeWithParamGetter: string
  TimeoutSeconds: number
  Limit: number
}

interface StringFuzzerResponse {
  Results: Uint8Array[]
}

interface GetOnlineHotPatchTemplateRequest {
  page: number
  limit: number
  type: string
  name?: string
}

const INPUT_MAX_LENGTH = 50
const DEBUG_TIMEOUT_SECONDS = 20
const DEBUG_LIMIT = 300
const DEFAULT_TEMPLATE_CONTENT = `{{yak(handle|{{params(test)}})}}`
const HOT_PATCH_PARAMS_GETTER_DEFAULT = `__getParams__ = func() {
    /*
        __getParams__ 是一个用户可控生成复杂数据初始数据的参数：
        可以在这个函数中同时处理所有数据：

        1. CSRF Bypass
        2. 获取额外信息，进行强关联的信息变形
    */
    return {
        // "array-params": [1, 2, 3, 512312],  # 可用 {{params(array-params)}}
        // "foo-params": "asdfasdfassss",      # 可用 {{params(foo-params)}}
    }
}`

function collectTemplateGroups(list: HotPatchTempItem[]) {
  const groups = new Set<string>()
  list.forEach((item) => {
    const tag = item.Tags?.trim()
    if (tag) groups.add(tag)
  })
  return Array.from(groups)
}

const ensureHotPatchDefaultTemplates = async (
  type: string,
  resData: HotPatchTemplateItem[],
  defaults: Array<{ name: string; content: string }>,
) => {
  const seededNames: HotPatchTemplateItem[] = []
  for (const tpl of defaults) {
    const existing = resData.find(({ Name }) => Name === tpl.name)
    if (existing) {
      // 内置模板内容升级后，同步覆盖引擎中的过期副本，避免页面一直展示旧内容
      if ((existing.Content || '') !== tpl.content) {
        try {
          await ipcRenderer.invoke('UpdateHotPatchTemplate', {
            Condition: { Type: type, Name: [tpl.name] },
            Data: { Type: type, Content: tpl.content, Name: tpl.name },
          })
        } catch (error) {
          yakitFailed(error + '')
        }
      }
      continue
    }
    const newTemplate: HotPatchTemplateItem = {
      Type: type,
      Content: tpl.content,
      Name: tpl.name,
      Tags: [],
    }
    try {
      await ipcRenderer.invoke('CreateHotPatchTemplate', newTemplate)
      seededNames.push(newTemplate)
    } catch (error) {
      yakitFailed(error + '')
    }
  }
  return [...seededNames, ...resData]
}

const toHotPatchTempItems = (list: HotPatchTemplateItem[], isDefault: (name: string) => boolean): HotPatchTempItem[] =>
  list.map(({ Name, Tags }) => ({
    name: Name,
    temp: '',
    isDefault: isDefault(Name),
    Tags: Tags?.join(',') || '',
  }))

export const HotPatchManagement: React.FC = () => {
  const { t, i18nRefresh } = useI18nNamespaces(['yakitUi', 'yakitRoute', 'layout', 'webFuzzer'])
  const [activeType, setActiveType] = useState<HotCodeType>('global')
  const [panelType, setPanelType] = useState<PanelHotCodeType>('mitm')
  const [globalTemplateList, setGlobalTemplateList] = useState<HotPatchTempItem[]>([])
  const [templateList, setTemplateList] = useState<HotPatchTempItem[]>([])
  const [templateListOnline, setTemplateListOnline] = useState<HotPatchTempItem[]>([])
  const [selectedTemplate, setSelectedTemplate] = useState('')
  const [selectedTemplateSource, setSelectedTemplateSource] = useState<'local' | 'online'>('local')
  const [code, setCode, getCode] = useGetState('')
  const [templateContent, setTemplateContent, getTemplateContent] = useGetState(DEFAULT_TEMPLATE_CONTENT)
  const { globalHotPatchConfig, loadGlobalHotPatchConfig: loadGlobalHotPatchConfigStore } = useGlobalHotPatch()
  const { globalEnabledTemplateName } = useGlobalHotPatchTag()
  const [autoStartName, setAutoStartName] = useState('')
  const [globalConfigLoading, setGlobalConfigLoading] = useState(false)
  const [globalConfigLoaded, setGlobalConfigLoaded] = useState(false)
  const [globalTemplateListLoading, setGlobalTemplateListLoading] = useState(false)
  const [createModalVisible, setCreateModalVisible] = useState(false)
  const [createTemplateType, setCreateTemplateType] = useState<HotCodeType>('mitm')
  const [createModalValue, setCreateModalValue] = useState('')
  const [editingTemplateKey, setEditingTemplateKey] = useState('')
  const [editingValue, setEditingValue] = useState('')
  const [addHotCodeTemplateVisible, setAddHotCodeTemplateVisible] = useState(false)
  const [groupModalVisible, setGroupModalVisible] = useState(false)
  const [groupModalValue, setGroupModalValue] = useState('')
  const [groupModalType, setGroupModalType] = useState<HotCodeType>('global')
  const [groupModalSelectedNames, setGroupModalSelectedNames] = useState<string[]>([])
  const [collapsedTemplateGroupKeys, setCollapsedTemplateGroupKeys] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(false)
  const [templateListLoading, setTemplateListLoading] = useState(false)
  const [editorTab, setEditorTab] = useState<'source' | 'result'>('source')
  const [debugResult, setDebugResult] = useState('')
  const tokenRef = useRef('')
  const userInfo = useStore((s) => s.userInfo)
  const selectRef = useRef<HTMLDivElement>(null)
  const [inViewport] = useInViewport(selectRef)
  const batchExportRef = useRef<BatchExportHotPatchTemplateRef>(null)
  const batchImportRef = useRef<BatchImportHotPatchTemplateRef>(null)

  const isGlobalType = useMemo(() => activeType === 'global', [activeType])

  const getDefaultTemplates = useMemoizedFn((type: PanelHotCodeType): HotPatchTempItem[] => {
    switch (type) {
      case 'fuzzer':
        return cloneDeep(HotPatchTempDefault)
      case 'mitm':
        return cloneDeep(MITMHotPatchTempDefault)
      case 'httpflow-analyze':
        return AnalyzeHotPatchTempDefault
      default:
        return []
    }
  })

  const getDefaultTemplateContentByType = useMemoizedFn((type: HotCodeType) => {
    switch (type) {
      case 'global':
        return DEFAULT_GLOBAL_TEMPLATE_CONTENT
      case 'fuzzer':
        return HotPatchDefaultContent
      case 'mitm':
        return HotPatchTemplate
      case 'httpflow-analyze':
        return HotPatchDefaultContent
      default:
        return ''
    }
  })

  const sortGlobalTemplateList = useMemoizedFn((list: HotPatchTempItem[], enabledName?: string) => {
    if (!enabledName) return list

    const enabledIndex = list.findIndex((item) => item.name === enabledName)
    if (enabledIndex <= 0) return list

    const nextList = [...list]
    const [enabledItem] = nextList.splice(enabledIndex, 1)
    nextList.unshift(enabledItem)
    return nextList
  })

  const getTemplateKey = useMemoizedFn((type: HotCodeType, name: string) => `${type}:${name}`)

  const parseTemplateKey = useMemoizedFn((templateKey: string) => {
    const [type, ...nameParts] = templateKey.split(':')
    return {
      type: type as HotCodeType,
      name: nameParts.join(':'),
    }
  })

  const syncSelectedTemplate = useMemoizedFn(
    (type: HotCodeType, templateName?: string, source: 'local' | 'online' = 'local') => {
      if (!templateName) return
      setActiveType(type)
      setSelectedTemplate(templateName)
      setSelectedTemplateSource(source)
    },
  )

  // 验证模板名称
  const validateTemplateName = useMemoizedFn((name: string, type: HotCodeType) => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      yakitNotify('warning', t('AddHotCodeTemplate.template_empty_message'))
      return false
    }
    const list = type === 'global' ? globalTemplateList : templateList
    if (list.find((item) => item.name === trimmedName)) {
      yakitNotify('warning', t('AddHotCodeTemplate.template_repeat_message'))
      return false
    }
    return true
  })

  const withGlobalLoading = useMemoizedFn(async (action: () => Promise<void>) => {
    setGlobalConfigLoading(true)
    await action().finally(() => {
      setGlobalConfigLoading(false)
      setGlobalConfigLoaded(true)
    })
  })

  // 获取已启用的全局热加载模板
  const loadGlobalHotPatchConfig = useMemoizedFn(() => withGlobalLoading(loadGlobalHotPatchConfigStore))
  // 启用全局热加载模板
  const onEnableSelectedAsGlobal = useMemoizedFn((templateName?: string) =>
    withGlobalLoading(async () => {
      const nameToEnable = templateName || selectedTemplate
      // 如果是当前选中的模板，先保存内容
      if (!templateName || templateName === selectedTemplate) {
        await ipcRenderer.invoke('UpdateHotPatchTemplate', {
          Condition: { Type: activeType, Name: [selectedTemplate] },
          Data: { Type: activeType, Content: getCode(), Name: selectedTemplate },
        })
      }
      await useGlobalHotPatch.getState().enableGlobalHotPatch(nameToEnable)
      loadGlobalTemplateList(undefined, nameToEnable)
    }),
  )
  // 停用全局热加载模板
  const onDisableGlobalHotPatch = useMemoizedFn(() =>
    withGlobalLoading(async () => {
      await useGlobalHotPatch.getState().disableGlobalHotPatch()
      loadGlobalTemplateList()
    }),
  )

  const loadGlobalTemplateList = useMemoizedFn((selectedName?: string, enabledName?: string) => {
    setGlobalTemplateListLoading(true)
    ipcRenderer
      .invoke('QueryHotPatchTemplate', { Type: 'global' })
      .then(async (res: QueryHotPatchTemplateResponse) => {
        const resData = res.Data || []
        const allNames = await ensureHotPatchDefaultTemplates(
          'global',
          resData,
          DEFAULT_GLOBAL_TEMPLATES.map((tpl) => ({ name: tpl.name, content: tpl.content })),
        )
        const newList = toHotPatchTempItems(allNames, (name) =>
          DEFAULT_GLOBAL_TEMPLATES.some((item) => item.name === name),
        ).map((item) => ({
          ...item,
          nameUi: DEFAULT_GLOBAL_TEMPLATES.find((tpl) => tpl.name === item.name)?.nameUi,
        }))
        const currentEnabledName = enabledName || (globalHotPatchConfig?.Enabled ? globalEnabledTemplateName : '')
        const nextList = sortGlobalTemplateList(newList, currentEnabledName)
        setGlobalTemplateList(nextList)

        const defaultSelectedName =
          selectedName || (activeType === 'global' && !selectedTemplate ? currentEnabledName || nextList[0]?.name : '')
        const defaultSelectedTemplate = nextList.find((item) => item.name === defaultSelectedName)
        if (defaultSelectedTemplate) {
          onSelectTemplate('global', defaultSelectedTemplate, 'local')
        }
      })
      .catch((error) => {
        yakitFailed(error + '')
        setGlobalTemplateList([])
      })
      .finally(() => setGlobalTemplateListLoading(false))
  })

  const loadTemplateList = useMemoizedFn((type: PanelHotCodeType, selectedName?: string) => {
    const isWebFuzzer = type === 'fuzzer'
    const defaultTemplates = getDefaultTemplates(type)
    setTemplateListLoading(true)
    ipcRenderer
      .invoke('QueryHotPatchTemplate', { Type: type })
      .then(async (res: QueryHotPatchTemplateResponse) => {
        const resData = res.Data || []
        const allNames = await ensureHotPatchDefaultTemplates(
          type,
          resData,
          defaultTemplates.map((tpl) => ({ name: tpl.name, content: tpl.temp })),
        )
        const newList = toHotPatchTempItems(allNames, (name) => defaultTemplates.some((item) => item.name === name))
        setTemplateList(newList)
        if (selectedName && newList.some((item) => item.name === selectedName)) {
          syncSelectedTemplate(type, selectedName)
        } else if (panelType === type && activeType !== 'global' && !selectedTemplate && newList.length > 0) {
          onSelectTemplate(type, newList[0], 'local')
        }
      })
      .catch((error) => {
        yakitFailed(error + '')
        setTemplateList(defaultTemplates)
        if (selectedName && defaultTemplates.some((item) => item.name === selectedName)) {
          syncSelectedTemplate(type, selectedName)
        } else if (panelType === type && activeType !== 'global' && !selectedTemplate && defaultTemplates.length > 0) {
          onSelectTemplate(type, defaultTemplates[0], 'local')
        }
      })
      .finally(() => setTemplateListLoading(false))

    if (isEnpriTrace() && isWebFuzzer) {
      NetWorkApi<GetOnlineHotPatchTemplateRequest, API.HotPatchTemplateResponse>({
        method: 'get',
        url: 'hot/patch/template',
        data: {
          page: 1,
          limit: 1000,
          type,
        },
      })
        .then((res) => {
          const d = res.data || []
          const list = d.map((item) => ({ name: item.name, temp: item.content, isDefault: false }))
          setTemplateListOnline(list)
        })
        .catch((err) => {
          yakitFailed(t('HotCodeTemplate.fetch_online_template_list_failed') + err)
          setTemplateListOnline([])
        })
    } else {
      setTemplateListOnline([])
    }
  })

  useEffect(() => {
    if (!inViewport || !globalConfigLoaded) return
    loadGlobalTemplateList()
  }, [globalConfigLoaded, inViewport, loadGlobalTemplateList])

  useEffect(() => {
    if (!inViewport) return
    loadTemplateList(panelType)
  }, [inViewport, loadTemplateList, panelType])

  useEffect(() => {
    loadGlobalHotPatchConfig()
  }, [loadGlobalHotPatchConfig])

  useEffect(() => {
    ipcRenderer
      .invoke('GetKey', { Key: GLOBAL_HOT_PATCH_AUTO_START })
      .then((name: string) => setAutoStartName(name || ''))
      .catch((error) => {
        yakitFailed(error + '')
      })
  }, [])

  const saveAutoStartName = useMemoizedFn(async (name: string) => {
    try {
      await ipcRenderer.invoke('SetKey', { Key: GLOBAL_HOT_PATCH_AUTO_START, Value: name })
      setAutoStartName(name)
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  const resetDebug = useMemoizedFn(() => {
    setDebugResult('')
    setEditorTab('source')
  })

  const onSelectTemplate = useMemoizedFn((type: HotCodeType, item: HotPatchTempItem, source: 'local' | 'online') => {
    setActiveType(type)
    setSelectedTemplate(item.name)
    setSelectedTemplateSource(source)
    resetDebug()

    if (source === 'online') {
      setCode(item.temp)
      return
    }
    ipcRenderer
      .invoke('QueryHotPatchTemplate', { Type: type, Name: [item.name] })
      .then((res: QueryHotPatchTemplateResponse) => {
        setCode(res.Data[0]?.Content || '')
      })
      .catch((error) => {
        yakitFailed(error + '')
        setCode('')
      })
  })

  const onAddNewTemplate = useMemoizedFn((type: HotCodeType) => {
    setCreateTemplateType(type)
    setCreateModalValue('')
    setCreateModalVisible(true)
  })

  const onRenameTemplate = useMemoizedFn((item: HotPatchTempItem, type: HotCodeType) => {
    setEditingTemplateKey(getTemplateKey(type, item.name))
    setEditingValue(item.name)
  })

  const onConfirmCreate = useMemoizedFn(() => {
    const newName = createModalValue.trim()
    if (!validateTemplateName(newName, createTemplateType)) return
    const defaultTemplateContent = getDefaultTemplateContentByType(createTemplateType)

    ipcRenderer
      .invoke('CreateHotPatchTemplate', {
        Type: createTemplateType,
        Content: defaultTemplateContent,
        Name: newName,
      })
      .then(() => {
        yakitNotify('success', t('AddHotCodeTemplate.add_template_success'))
        setCreateModalVisible(false)
        if (createTemplateType === 'global') {
          loadGlobalTemplateList(newName)
        } else {
          setPanelType(createTemplateType)
          loadTemplateList(createTemplateType, newName)
        }
        syncSelectedTemplate(createTemplateType, newName)
        resetDebug()
        setCode(defaultTemplateContent)
      })
      .catch((error) => {
        yakitFailed(error + '')
      })
  })

  const onConfirmRename = useMemoizedFn(async () => {
    const { type: currentEditingType, name: oldName } = parseTemplateKey(editingTemplateKey)
    const newName = editingValue.trim()

    setEditingTemplateKey('')
    setEditingValue('')

    if (!oldName || oldName === newName) return
    if (!validateTemplateName(newName, currentEditingType)) return

    try {
      await ipcRenderer.invoke('UpdateHotPatchTemplate', {
        Condition: { Type: currentEditingType, Name: [oldName] },
        Data: { Name: newName },
      })

      yakitNotify('success', t('YakitNotification.reName_success'))
      if (currentEditingType === 'global') {
        loadGlobalTemplateList(newName, globalEnabledTemplateName === oldName ? newName : undefined)
      } else {
        loadTemplateList(currentEditingType, newName)
      }
      if (activeType === currentEditingType && selectedTemplate === oldName) {
        syncSelectedTemplate(currentEditingType, newName)
        resetDebug()
      }
      if (currentEditingType === 'global' && globalEnabledTemplateName === oldName) {
        await useGlobalHotPatch.getState().enableGlobalHotPatch(newName)
      }
      if (currentEditingType === 'global' && autoStartName === oldName) await saveAutoStartName(newName)
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  const onDeleteTemplate = useMemoizedFn((item: HotPatchTempItem, source: 'local' | 'online', type: HotCodeType) => {
    const isCurrentSelected = activeType === type && selectedTemplate === item.name && selectedTemplateSource === source
    if (source === 'local') {
      ipcRenderer
        .invoke('DeleteHotPatchTemplate', {
          Condition: { Type: type, Name: [item.name] },
        })
        .then(async () => {
          yakitNotify('success', t('YakitNotification.deleted'))
          if (type === 'global') {
            loadGlobalTemplateList()
          } else {
            loadTemplateList(type)
          }
          if (isCurrentSelected) {
            setSelectedTemplate('')
            setSelectedTemplateSource('local')
            setCode('')
            resetDebug()
          }
          if (type === 'global' && globalEnabledTemplateName === item.name) {
            await useGlobalHotPatch.getState().disableGlobalHotPatch()
          }
          if (type === 'global' && autoStartName === item.name) await saveAutoStartName('')
        })
        .catch((error) => {
          yakitFailed(error + '')
        })
    } else {
      NetWorkApi<API.HotPatchTemplateRequest, API.ActionSucceeded>({
        method: 'delete',
        url: 'hot/patch/template',
        data: {
          type,
          name: item.name,
        },
      })
        .then((res) => {
          if (res.ok) {
            yakitNotify('success', t('HotCodeTemplate.online_delete_success'))
            if (type !== 'global') {
              loadTemplateList(type)
            }
            if (isCurrentSelected) {
              setSelectedTemplate('')
              setSelectedTemplateSource('local')
              setCode('')
              resetDebug()
            }
          }
        })
        .catch((err) => {
          yakitFailed(t('HotCodeTemplate.online_delete_failed') + err)
        })
    }
  })

  const onSaveTemplate = useMemoizedFn(async () => {
    try {
      await ipcRenderer.invoke('UpdateHotPatchTemplate', {
        Condition: { Type: activeType, Name: [selectedTemplate] },
        Data: { Type: activeType, Content: getCode(), Name: selectedTemplate },
      })
      const isCurrentGlobalEnabled =
        activeType === 'global' && globalHotPatchConfig?.Enabled && globalEnabledTemplateName === selectedTemplate

      if (isCurrentGlobalEnabled) {
        await withGlobalLoading(() => useGlobalHotPatch.getState().enableGlobalHotPatch(selectedTemplate))
      }

      yakitNotify('success', t('YakitNotification.saved'))
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  useEffect(() => {
    if (!inViewport) return
    registerShortcutKeyHandle(ShortcutKeyPage.HotPatchManagement)
    getStorageHotPatchManagementShortcutKeyEvents()

    return () => {
      unregisterShortcutKeyHandle(ShortcutKeyPage.HotPatchManagement)
    }
  }, [inViewport])

  useShortcutKeyTrigger(
    'saveHotPatch*hotPatchManagement',
    useMemoizedFn(() => {
      if (inViewport) {
        if (disableSaveTemplate) {
          setAddHotCodeTemplateVisible(true)
          return
        }
        onSaveTemplate()
      }
    }),
  )

  const onSaveAsSuccess = useMemoizedFn((tempName?: string) => {
    if (!tempName) return
    if (activeType === 'global') {
      loadGlobalTemplateList(tempName)
    } else {
      setPanelType(activeType)
      loadTemplateList(activeType, tempName)
    }
    syncSelectedTemplate(activeType, tempName)
    resetDebug()
  })

  const onCancelDebug = useMemoizedFn(() => {
    if (tokenRef.current) {
      ipcRenderer.invoke('cancel-StringFuzzer', tokenRef.current).catch(() => {})
      setLoading(false)
      tokenRef.current = ''
      yakitNotify('info', t('HTTPFuzzerHotPatch.debugCancelled'))
    }
  })

  const onDebugExecution = useMemoizedFn(async () => {
    setLoading(true)
    tokenRef.current = `hot-patch-debug-${Date.now()}-${Math.random()}`

    const params: StringFuzzerParams = {
      Template: getTemplateContent(),
      HotPatchCode: getCode(),
      HotPatchCodeWithParamGetter: HOT_PATCH_PARAMS_GETTER_DEFAULT,
      TimeoutSeconds: DEBUG_TIMEOUT_SECONDS,
      Limit: DEBUG_LIMIT,
    }

    try {
      const response: StringFuzzerResponse = await ipcRenderer.invoke('StringFuzzer', params, tokenRef.current)
      const data: string[] = (response.Results || []).map((buf) => Buffer.from(buf).toString('utf8'))
      const resultText = data.length > 0 ? data.join('\r\n') : ''
      setDebugResult(resultText)
      setEditorTab('result')
    } catch (err) {
      if (tokenRef.current) {
        yakitNotify('error', `${t('HTTPFuzzerHotPatch.debugFailed')}: ${err}`)
      }
    } finally {
      setTimeout(() => {
        setLoading(false)
        tokenRef.current = ''
      }, 300)
    }
  })

  // admin、审核员 支持（本地上传，线上删除）
  const hasPermissions = useMemo(() => ['admin', 'auditor'].includes(userInfo.role || ''), [userInfo.role])

  const hotCodeTypeOptions = useMemo(
    () => [
      {
        label: t('AddHotCodeTemplate.MITM_hot_template'),
        value: 'mitm',
      },
      {
        label: t('AddHotCodeTemplate.WebFuzzer_hot_template'),
        value: 'fuzzer',
      },
      {
        label: t('YakitRoute.historyAnalyzer'),
        value: 'httpflow-analyze',
      },
    ],
    [i18nRefresh],
  )

  const onChangePanelType = useMemoizedFn((type: PanelHotCodeType) => {
    setPanelType(type)
    if (activeType !== 'global') {
      setActiveType(type)
      setSelectedTemplate('')
      setSelectedTemplateSource('local')
      setCode('')
      resetDebug()
    }
  })

  const globalTemplateGroups = useMemo(() => collectTemplateGroups(globalTemplateList), [globalTemplateList])
  const panelTemplateGroups = useMemo(() => collectTemplateGroups(templateList), [templateList])

  const onUpdateTemplateTags = useMemoizedFn(async (item: HotPatchTempItem, type: HotCodeType, tag: string) => {
    const Tags = tag.trim()

    const params = {
      Condition: { Type: type, Name: [item.name] },
      Data: { Tags: Tags ? [Tags] : [] },
    }
    try {
      await ipcRenderer.invoke('UpdateHotPatchTemplate', params)
      if (type === 'global') {
        loadGlobalTemplateList()
      } else {
        loadTemplateList(type)
      }
      yakitNotify(
        'success',
        t(Tags ? 'HotCodeTemplate.add_to_group_success' : 'HotCodeTemplate.remove_from_group_success'),
      )
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  const onRemoveTemplateGroup = useMemoizedFn(async (item: HotPatchTempItem, type: HotCodeType) => {
    await onUpdateTemplateTags(item, type, '')
  })

  const onOpenCreateGroupModal = useMemoizedFn((type: HotCodeType, names: string[] = []) => {
    setGroupModalType(type)
    setGroupModalValue('')
    setGroupModalSelectedNames(names)
    setGroupModalVisible(true)
  })

  const onConfirmCreateGroup = useMemoizedFn(async () => {
    const tag = groupModalValue.trim()
    if (!tag || groupModalSelectedNames.length === 0) return
    try {
      await ipcRenderer.invoke('UpdateHotPatchTemplate', {
        Condition: { Type: groupModalType, Name: groupModalSelectedNames },
        Data: { Tags: [tag] },
      })
      if (groupModalType === 'global') {
        loadGlobalTemplateList()
      } else {
        loadTemplateList(groupModalType as PanelHotCodeType)
      }
      yakitNotify('success', t('HotCodeTemplate.add_to_group_success'))
      setGroupModalVisible(false)
      setGroupModalValue('')
      setGroupModalSelectedNames([])
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  const renderHeaderAddMenu = useMemoizedFn((type: HotCodeType) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Tooltip title={t('HotPatchTemplateImportExport.export_all')}>
        <YakitButton
          type="text2"
          icon={<ExportOutlined />}
          onClick={() => {
            batchExportRef.current?.open({
              Filter: {
                Type: type,
              },
            })
          }}
        />
      </Tooltip>
      <YakitDropdownMenu
        dropdown={{ placement: 'bottomRight', trigger: ['click'] }}
        menu={{
          className: styles['hot-patch-menu'],
          popupClassName: styles['hot-patch-menu'],
          width: 180,
          data: [
            {
              key: 'create-template',
              label: t('HotCodeTemplate.create_hot_patch_template'),
              itemIcon: <DocumentAddOutlined color="currentColor" />,
            },
            {
              key: 'create-group',
              label: t('HotCodeTemplate.create_group'),
              itemIcon: <PlusCircleOutlined color="currentColor" />,
            },
          ],
          onClick: ({ key, domEvent }) => {
            domEvent.stopPropagation()
            if (key === 'create-template') onAddNewTemplate(type)
            if (key === 'create-group') onOpenCreateGroupModal(type)
          },
        }}
      >
        <YakitButton size="small" type="outline1" icon={<PlusOutlined color="currentColor" />} />
      </YakitDropdownMenu>
    </div>
  ))

  const onShowTemplateContextMenu = useMemoizedFn(
    (
      event: React.MouseEvent,
      type: HotCodeType,
      item: HotPatchTempItem,
      source: 'local' | 'online',
      groups: string[],
    ) => {
      event.preventDefault()
      event.stopPropagation()

      const isGlobalEnabled = globalHotPatchConfig?.Enabled && globalEnabledTemplateName === item.name
      let menu: YakitMenuItemType[] = []

      if (source === 'local') {
        menu.push({
          key: 'add-to-group',
          label: t('HotCodeTemplate.add_to_group'),
          itemIcon: <PlusCircleOutlined color="currentColor" />,
          children: [
            { key: 'create-group', label: `${t('HotCodeTemplate.create_group')}` },
            ...groups.map((group) => ({ key: `group::${group}`, label: group, title: group })),
          ],
        })
      }
      if (source === 'local' && item.Tags?.trim()) {
        menu.push({
          key: 'remove-from-group',
          label: t('HotCodeTemplate.remove_from_group'),
          itemIcon: <MinusCircleOutlined color="currentColor" />,
        })
      }
      if (source === 'local') {
        menu.push({
          key: 'export',
          label: t('HotPatchTemplateImportExport.export_template'),
          itemIcon: <ExportOutlined color="currentColor" />,
        })
      }
      if (type === 'global') {
        menu = [
          {
            key: isGlobalEnabled ? 'disable-global' : 'enable-global',
            label: isGlobalEnabled ? t('YakitButton.close') : t('YakitButton.enable'),
            itemIcon: isGlobalEnabled ? <StopSolid color="currentColor" /> : <PlaySolid color="currentColor" />,
            type: isGlobalEnabled ? 'danger' : 'text',
          },
          ...menu,
        ]
      }
      if (source === 'local' && !item.isDefault) {
        menu.push({
          key: 'rename',
          label: t('YakitButton.rename'),
          itemIcon: <PencilAltOutlined color="currentColor" />,
        })
      }
      if ((!item.isDefault && source === 'local') || (source === 'online' && hasPermissions)) {
        menu.push({
          key: 'delete',
          label: t('YakitButton.delete'),
          itemIcon: <TrashOutlined color="currentColor" />,
          type: 'danger',
        })
      }

      showByRightContext(
        {
          width: 180,
          className: styles['hot-patch-menu'],
          popupClassName: styles['hot-patch-menu'],
          data: menu,
          onClick: ({ key, keyPath }) => {
            if (keyPath.includes('add-to-group')) {
              if (key === 'create-group') onOpenCreateGroupModal(type, [item.name])
              else if (key.startsWith('group::')) onUpdateTemplateTags(item, type, key.slice(7))
              return
            }
            if (key === 'remove-from-group') onRemoveTemplateGroup(item, type)
            else if (key === 'enable-global') onEnableSelectedAsGlobal(item.name)
            else if (key === 'disable-global') onDisableGlobalHotPatch()
            else if (key === 'rename') onRenameTemplate(item, type)
            else if (key === 'delete') onDeleteTemplate(item, source, type)
            else if (key === 'export')
              batchExportRef.current?.open({
                OutputFilename: item.name,
                Filter: {
                  Type: type,
                  Name: [item.name],
                },
              })
          },
        },
        event.clientX,
        event.clientY,
        true,
      )
    },
  )

  const renderTemplateItem = useMemoizedFn((type: HotCodeType, item: HotPatchTempItem, source: 'local' | 'online') => {
    const currentTemplateKey = getTemplateKey(type, item.name)
    const existingGroups = type === 'global' ? globalTemplateGroups : panelTemplateGroups
    const showTemplateMenu = source === 'local' || (source === 'online' && hasPermissions)
    return (
      <div
        key={`${type}-${source}-${item.name}`}
        className={classNames(styles['type-template-item'], {
          [styles['type-template-item-active']]:
            activeType === type && selectedTemplate === item.name && selectedTemplateSource === source,
          [styles['type-template-item-ungrouped']]: !item.Tags,
        })}
        onClick={() => {
          if (editingTemplateKey !== currentTemplateKey) {
            onSelectTemplate(type, item, source)
          }
        }}
        onContextMenu={(e) => {
          if (!showTemplateMenu || editingTemplateKey === currentTemplateKey) return
          onShowTemplateContextMenu(e, type, item, source, existingGroups)
        }}
      >
        {editingTemplateKey === currentTemplateKey && source === 'local' ? (
          <YakitInput
            value={editingValue}
            autoFocus
            showCount
            maxLength={INPUT_MAX_LENGTH}
            size="small"
            onPressEnter={onConfirmRename}
            onBlur={onConfirmRename}
            onChange={(e) => setEditingValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <>
            <span className={styles['template-name']} title={item.nameUi ? t(item.nameUi) : item.name}>
              {item.nameUi ? t(item.nameUi) : item.name}
            </span>
            {item.isDefault && (
              <YakitTag className={styles['global-enabled-tag']} color="warning" size="small">
                {t('YakitButton.builtIn')}
              </YakitTag>
            )}
            {type === 'global' && globalEnabledTemplateName === item.name && (
              <YakitTag className={styles['global-enabled-tag']} color="warning" size="small">
                {t('YakitButton.enabled')}
              </YakitTag>
            )}
            {showTemplateMenu && (
              <DotsVerticalSolid
                className={styles['template-more-icon']}
                onClick={(e) => onShowTemplateContextMenu(e, type, item, source, existingGroups)}
                color="currentColor"
              />
            )}
          </>
        )}
      </div>
    )
  })

  const renderTemplateTeamList = useMemoizedFn(
    (type: HotCodeType, list: HotPatchTempItem[], source: 'local' | 'online') => {
      const getGroupKey = (tags: string) => `${type}:${source}:${tags}`

      return formatTemplateTeams(list).map((team, index) => {
        if (!team.tags) {
          return (
            <React.Fragment key={`ungrouped-${type}-${source}-${index}`}>
              {team.node.map((item) => renderTemplateItem(type, item, source))}
            </React.Fragment>
          )
        }

        const groupKey = getGroupKey(team.tags)
        const expanded = !collapsedTemplateGroupKeys.has(groupKey)

        return (
          <div key={groupKey} className={styles['template-tree-group']}>
            <div
              className={styles['template-tree-group-header']}
              onClick={() => {
                setCollapsedTemplateGroupKeys((prev) => {
                  const next = new Set(prev)
                  if (next.has(groupKey)) {
                    next.delete(groupKey)
                  } else {
                    next.add(groupKey)
                  }
                  return next
                })
              }}
            >
              <ChevronRightSolid
                className={classNames(styles['template-tree-expand-icon'], {
                  [styles['template-tree-expand-icon-expanded']]: expanded,
                })}
                color="currentColor"
              />
              <span className={styles['template-tree-group-title']} title={team.tags}>
                {team.tags}
              </span>
              <span className={styles['template-tree-group-count']}>{team.node.length}</span>
            </div>
            {expanded && <>{team.node.map((item) => renderTemplateItem(type, item, source))}</>}
          </div>
        )
      })
    },
  )

  const renderMenu = useMemoizedFn(() => {
    return (
      <div className={styles['type-panel']}>
        <YakitResizeBox
          isVer={true}
          lineDirection="bottom"
          firstRatio="38%"
          firstMinSize="160px"
          secondMinSize="220px"
          firstNode={
            <div className={styles['type-panel-section']}>
              <div className={styles['type-panel-header']}>
                <div>
                  <span className={styles['template-title']}>{t('GlobalHotPatch.Global_hot_template')}</span>
                  <Tooltip title={t('GlobalHotPatch.Global_hot_template_tip')}>
                    <InformationCircleOutlined className={styles['info-icon']} color="currentColor" />
                  </Tooltip>
                </div>
                {renderHeaderAddMenu('global')}
              </div>
              <div className={styles['type-template']}>
                <YakitSpin spinning={globalTemplateListLoading}>
                  <div className={styles['type-template-scroll']}>
                    {renderTemplateTeamList('global', globalTemplateList, 'local')}
                  </div>
                </YakitSpin>
              </div>
            </div>
          }
          secondNode={
            <div className={styles['type-panel-section']}>
              <div className={styles['type-panel-header']}>
                <YakitRadioButtons
                  value={panelType}
                  onChange={(e) => onChangePanelType(e.target.value as PanelHotCodeType)}
                  buttonStyle="solid"
                  options={hotCodeTypeOptions}
                />
                {renderHeaderAddMenu(panelType)}
              </div>
              <div className={styles['type-template']}>
                <YakitSpin spinning={templateListLoading}>
                  <div className={styles['type-template-scroll']}>
                    {renderTemplateTeamList(panelType, templateList, 'local')}
                    {isEnpriTrace() && panelType === 'fuzzer' && (
                      <>
                        <div className={styles['template-divider']} />
                        <div className={styles['template-section-title']}>{t('HotCodeTemplate.online_template')}</div>
                        {templateListOnline.map((item) => renderTemplateItem(panelType, item, 'online'))}
                      </>
                    )}
                  </div>
                </YakitSpin>
              </div>
            </div>
          }
        />
      </div>
    )
  })

  const currentTemplate = useMemo(() => {
    const list =
      activeType === 'global'
        ? globalTemplateList
        : selectedTemplateSource === 'local'
          ? templateList
          : templateListOnline
    return list.find((item) => item.name === selectedTemplate)
  }, [activeType, globalTemplateList, templateList, templateListOnline, selectedTemplate, selectedTemplateSource])

  const disableSaveTemplate = !!(currentTemplate?.isDefault || selectedTemplateSource === 'online')

  const hideTemplateContent = useMemo(
    () => isGlobalType || ['mitm', 'httpflow-analyze'].includes(activeType),
    [isGlobalType, activeType],
  )

  return (
    <div className={styles['hot-patch-management']} ref={selectRef}>
      {renderMenu()}
      <div className={styles['editor-panel']}>
        {activeType === 'fuzzer' && <div className={styles['editor-title']}>{selectedTemplate}</div>}
        <div className={styles['editor-header']}>
          {activeType !== 'fuzzer' && <div className={styles['editor-title']}>{selectedTemplate}</div>}
          <div>
            {!hideTemplateContent && (
              <YakitRadioButtons
                value={editorTab}
                onChange={(e) => {
                  setEditorTab(e.target.value)
                }}
                buttonStyle="solid"
                options={[
                  {
                    value: 'source',
                    label: t('HTTPFuzzerHotPatch.source'),
                  },
                  {
                    value: 'result',
                    label: t('HTTPFuzzerHotPatch.executionResult'),
                  },
                ]}
              />
            )}
          </div>
          <div className={styles['editor-header-right']}>
            {isGlobalType && selectedTemplate && (
              <div className={styles['auto-start-switch']}>
                <span>{t('GlobalHotPatch.auto_start')}</span>
                <YakitSwitch
                  aria-label={t('GlobalHotPatch.auto_start')}
                  checked={autoStartName === selectedTemplate}
                  onChange={(checked) => saveAutoStartName(checked ? selectedTemplate : '')}
                />
              </div>
            )}
            {selectedTemplateSource === 'local' && (
              <Tooltip title={t('HotPatchTemplateImportExport.export_single')}>
                <YakitButton
                  type="text2"
                  icon={<ExportOutlined />}
                  onClick={() => {
                    batchExportRef.current?.open({
                      OutputFilename: selectedTemplate,
                      Filter: {
                        Type: activeType,
                        Name: [selectedTemplate],
                      },
                    })
                  }}
                />
              </Tooltip>
            )}
            <YakitButton type="text2" icon={<ImportOutlined />} onClick={() => batchImportRef.current?.open()} />
            {hideTemplateContent && (
              <Tooltip placement="bottom" title={t('HTTPFuzzerHotPatch.engineConsole')}>
                <YakitButton
                  type="text"
                  onClick={emitOpenEngineConsole}
                  icon={<TerminalOutlined color="currentColor" />}
                />
              </Tooltip>
            )}
            {/* 产品要求暂时去掉 */}
            {/* <YakitButton type='primary' loading={loading} onClick={onDebugExecution}>
                            {t("YakitButton.debugExecution")}
                        </YakitButton> */}
            {loading && (
              <YakitButton danger onClick={onCancelDebug}>
                {t('YakitButton.cancel')}
              </YakitButton>
            )}
            {isGlobalType &&
              (() => {
                const isCurrentEnabled = globalHotPatchConfig?.Enabled && globalEnabledTemplateName === selectedTemplate
                return (
                  <YakitButton
                    type="primary"
                    danger={isCurrentEnabled}
                    loading={globalConfigLoading}
                    onClick={() => (isCurrentEnabled ? onDisableGlobalHotPatch() : onEnableSelectedAsGlobal())}
                    icon={isCurrentEnabled ? <StopSolid color="currentColor" /> : <PlaySolid color="currentColor" />}
                  >
                    {isCurrentEnabled ? t('YakitButton.close') : t('YakitButton.enable')}
                  </YakitButton>
                )
              })()}
            <YakitButton
              type="outline1"
              onClick={() => setAddHotCodeTemplateVisible(true)}
              disabled={selectedTemplateSource === 'online'}
            >
              {t('YakitButton.save_as')}
            </YakitButton>
            <YakitButton type="primary" onClick={onSaveTemplate} disabled={disableSaveTemplate}>
              {t('YakitButton.save')}
            </YakitButton>
          </div>
        </div>
        <YakitResizeBox
          isVer={false}
          lineDirection="left"
          firstNode={
            <div className={styles['editor-left']}>
              {editorTab === 'source' ? (
                <YakitEditor type="yak" value={code} setValue={(newCode) => setCode(newCode)} />
              ) : (
                <YakitEditor type="plaintext" value={debugResult} readOnly={true} />
              )}
            </div>
          }
          freeze={!hideTemplateContent}
          firstRatio={hideTemplateContent ? '100%' : '70%'}
          firstMinSize="400px"
          secondRatio="30%"
          secondMinSize="280px"
          secondNodeStyle={hideTemplateContent ? { display: 'none' } : {}}
          secondNode={
            <div className={styles['template-content-panel']}>
              <div className={styles['template-content-header']}>
                <span className={styles['template-content-title']}>{t('HTTPFuzzerHotPatch.templateContent')}</span>
                <div className={styles['template-content-actions']}>
                  <Tooltip placement="bottom" title={t('HTTPFuzzerHotPatch.engineConsole')}>
                    <YakitButton
                      type="text"
                      onClick={emitOpenEngineConsole}
                      icon={<TerminalOutlined color="currentColor" />}
                    />
                  </Tooltip>
                  <YakitButton type="primary" loading={loading} onClick={onDebugExecution}>
                    {t('YakitButton.debugExecution')}
                  </YakitButton>
                  {loading && (
                    <YakitButton danger onClick={onCancelDebug}>
                      {t('YakitButton.cancel')}
                    </YakitButton>
                  )}
                </div>
              </div>
              <div className={styles['template-content-body']}>
                <YakitEditor type="http" value={templateContent} setValue={(v) => setTemplateContent(v)} />
              </div>
            </div>
          }
        />
      </div>

      <YakitModal
        open={createModalVisible}
        title={t('AddHotCodeTemplate.add_template')}
        onCancel={() => setCreateModalVisible(false)}
        onOk={onConfirmCreate}
        okText={t('YakitButton.save')}
        cancelText={t('YakitButton.cancel')}
      >
        <YakitInput
          placeholder={t('AddHotCodeTemplate.enter_hot_reload_template_name')}
          value={createModalValue}
          onChange={(e) => setCreateModalValue(e.target.value)}
          maxLength={INPUT_MAX_LENGTH}
        />
      </YakitModal>

      <YakitModal
        open={groupModalVisible}
        title={t('HotCodeTemplate.create_group')}
        onCancel={() => {
          setGroupModalVisible(false)
          setGroupModalValue('')
          setGroupModalSelectedNames([])
        }}
        onOk={onConfirmCreateGroup}
        okButtonProps={{ disabled: !groupModalValue.trim() || !groupModalSelectedNames.length }}
      >
        <div className={styles['group-modal-form']}>
          <div className={styles['group-modal-label']}>
            <span className={styles['group-modal-required']}>*</span>
            {t('HotCodeTemplate.group_name')}:
          </div>
          <YakitAutoComplete
            placeholder={t('HotCodeTemplate.enter_group_name')}
            value={groupModalValue}
            onSelect={(value) => setGroupModalValue(value as string)}
            onChange={(value) => setGroupModalValue(value)}
            maxLength={INPUT_MAX_LENGTH}
          >
            {(groupModalType === 'global' ? globalTemplateGroups : panelTemplateGroups).map((group) => (
              <YakitSelect.Option key={group} value={group}>
                {group}
              </YakitSelect.Option>
            ))}
          </YakitAutoComplete>
          <div className={styles['group-modal-tip']}>{t('HotCodeTemplate.group_name_tip')}</div>
          <div className={styles['group-modal-label']}>
            <span className={styles['group-modal-required']}>*</span>
            {t('HotCodeTemplate.add_templates_to_group')}:
          </div>
          <YakitSelect
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder={t('HotCodeTemplate.select_templates_to_group')}
            value={groupModalSelectedNames}
            onChange={setGroupModalSelectedNames}
            options={(groupModalType === 'global' ? globalTemplateList : templateList).map((item) => ({
              label: item.name,
              value: item.name,
            }))}
          />
          <div className={styles['group-modal-tip']}>{t('HotCodeTemplate.create_group_tip')}</div>
        </div>
      </YakitModal>

      <AddHotCodeTemplate
        type={activeType}
        title={t('YakitButton.save_as')}
        hotPatchTempLocal={templateList}
        hotPatchCode={code}
        visible={addHotCodeTemplateVisible}
        onSetAddHotCodeTemplateVisible={setAddHotCodeTemplateVisible}
        onSaveHotCodeOk={onSaveAsSuccess}
      />
      <BatchExportHotPatchTemplate ref={batchExportRef} />
      <BatchImportHotPatchTemplate
        ref={batchImportRef}
        onSuccess={() => {
          loadGlobalTemplateList()
          loadTemplateList(panelType)
        }}
      />
    </div>
  )
}
