import { Divider, Form, Tooltip, Modal } from 'antd'
import React, { type ReactNode, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type {
  MITMContentReplacerRule,
  MITMRuleProp,
  RuleExportAndImportButtonProps,
  YakitSwitchMemoProps,
  RuleExportAndImportHandle,
} from './MITMRuleType'
import styles from './MITMRule.module.scss'
import { RefreshIcon } from '@yakit-libs/yakit-ui-icons/oldicon/RefreshIcon'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import { useCreation, useDebounceFn, useMemoizedFn, useRequest, useUpdateEffect } from 'ahooks'
import type { ColumnsTypeProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import classNames from 'classnames'
import { isEqual } from 'lodash'
import { YakitDrawer } from '@/components/yakitUI/YakitDrawer/YakitDrawer'
import { openExternalWebsite } from '@/utils/openWebsite'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'

import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { useStore } from '@/store'
import { getCloudRules, saveCloudRules } from './mitmRuleCloud'
import { RuleSyncModal } from './RuleSyncModal'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitMenu } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { MITMRuleFromModal } from './MITMRuleFromModal'
import { randomString } from '@/utils/randomUtil'
import { failed, success, warn } from '@/utils/notification'
import { MITMRuleExport, MITMRuleImport } from './MITMRuleConfigure/MITMRuleConfigure'
import {
  sortMitmRules,
  resetMitmRulesIndex,
  filterMitmRuleRows,
  moveMitmRuleToTop,
  canDragMitmRules,
  canMoveMitmRuleToTop,
} from './mitmRuleUtils'
import update from 'immutability-helper'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import { YakitProtoSwitch } from '@/components/TableVirtualResize/YakitProtoSwitch/YakitProtoSwitch'
import { YakitCheckableTag } from '@/components/yakitUI/YakitTag/YakitCheckableTag'
import emiter from '@/utils/eventBus/eventBus'
import { shallow } from 'zustand/shallow'
import { useMenuHeight } from '@/store/menuHeight'
import { WebsiteGV } from '@/enums/website'
import {
  grpcClientMITMContentReplacerUpdate,
  grpcDisableTrafficGuard,
  grpcMITMContentReplacers,
  type MITMContentReplacersRequest,
  type MITMDisableTrafficGuardRequest,
} from '../MITMHacker/utils'
import MITMContext from '../Context/MITMContext'
import ReactResizeDetector from 'react-resize-detector'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import {
  CogOutlined,
  CloudDownloadOutlined,
  CloudUploadOutlined,
  QuestionMarkCircleOutlined,
  SearchOutlined,
  BanOutlined,
  ChevronDownOutlined,
  ExportOutlined,
  PencilAltOutlined,
  PlusOutlined,
  SaveOutlined,
  TrashOutlined,
  ArrowUpToLineOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { type TFunction, useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { JSONParseLog } from '@/utils/tool'
import { setRemoteValue } from '@/utils/kv'
import { RemoteMitmGV } from '@/enums/mitm'
import { v4 as uuidv4 } from 'uuid'
import { XSolid } from '@yakit-libs/yakit-ui-icons/solid'

const { ipcRenderer } = window.require('electron')

const HitColor = {
  red: {
    title: '红色',
    titleUi: 'YakitTable.red',
    value: 'red',
    className: 'color-bg-red',
  },
  green: {
    title: '绿色',
    titleUi: 'YakitTable.green',
    value: 'green',
    className: 'color-bg-green',
  },
  blue: {
    title: '蓝色',
    titleUi: 'YakitTable.blue',
    value: 'blue',
    className: 'color-bg-blue',
  },
  yellow: {
    title: '黄色',
    titleUi: 'YakitTable.yellow',
    value: 'yellow',
    className: 'color-bg-yellow',
  },
  orange: {
    title: '橙色',
    titleUi: 'YakitTable.orange',
    value: 'orange',
    className: 'color-bg-orange',
  },
  purple: {
    title: '紫色',
    titleUi: 'YakitTable.purple',
    value: 'purple',
    className: 'color-bg-purple',
  },
  cyan: {
    title: '青色',
    titleUi: 'YakitTable.cyan',
    value: 'cyan',
    className: 'color-bg-cyan',
  },
  grey: {
    title: '灰色',
    titleUi: 'YakitTable.grey',
    value: 'grey',
    className: 'color-bg-grey',
  },
}

const batchMenuData = (excludeBatchMenuKey: string, t: TFunction) => {
  const arr = [
    {
      key: 'ban',
      label: t('YakitButton.disable'),
    },
    {
      key: 'no-replace',
      label: t('YakitButton.do_not_replace'),
    },
    {
      key: 'replace',
      label: t('YakitButton.replace'),
    },
    {
      key: 'remove',
      label: t('YakitButton.delete'),
    },
  ]
  try {
    const excludeBatchMenuKeyArr = JSONParseLog(excludeBatchMenuKey, { page: 'MITMRule', fun: 'batchMenuData' }) || []
    return arr.filter((ele) => !excludeBatchMenuKeyArr.includes(ele.key))
  } catch (error) {
    return arr
  }
}

export const colorSelectNode = (t: TFunction) => {
  return (
    <>
      {Object.values(HitColor).map((item) => (
        <YakitSelect.Option value={item.value} key={item.value}>
          <div className={classNames(styles['table-hit-color-content'])}>
            <div className={classNames(styles['table-hit-color'], item.className)} />
            {item.titleUi ? t(item.titleUi) : item.title}
          </div>
        </YakitSelect.Option>
      ))}
    </>
  )
}

const mergeRuleStages = (ele?: MITMContentReplacerRule) => {
  if (!ele) return ele
  const secondaryStages = ele.SecondaryStages || []
  return {
    ...ele,
    SecondaryStages: [{ Regexp: ele.Rule, ResultTemplate: '', Joiner: '' }, ...secondaryStages],
  }
}

const splitRuleStages = (ele: MITMContentReplacerRule): MITMContentReplacerRule => {
  const mergedStages = ele.SecondaryStages || []
  const [firstStage, ...restStages] = mergedStages

  return {
    ...ele,
    Rule: firstStage?.Regexp || '',
    SecondaryStages: restStages,
  }
}

const MITMRule: React.FC<MITMRuleProp> = React.memo(
  React.forwardRef((props, ref) => {
    const { menuBodyHeight } = useMenuHeight(
      (s) => ({
        menuBodyHeight: s.menuBodyHeight,
      }),
      shallow,
    )
    const {
      ruleUse = 'mitm',
      visible,
      inViewport = true,
      setVisible = () => {},
      getContainer,
      status,
      excludeColumnsKey = '',
      excludeBatchMenuKey = '',
      onSetRules,
      onRefreshCom,
      inMouseEnterTable = false,
      disableTrafficGuard = true,
      setDisableTrafficGuard,
    } = props
    const { t, i18nRefresh } = useI18nNamespaces(['yakitUi', 'mitm'])
    const mitmContent = useContext(MITMContext)

    const mitmVersion = useCreation(() => {
      return mitmContent.mitmStore.version
    }, [mitmContent.mitmStore.version])
    // 内容替代模块
    const [localRules, setLocalRules] = useState<MITMContentReplacerRule[]>([])
    const [cloudRules, setCloudRules] = useState<MITMContentReplacerRule[]>([])
    const [cloudAccount, setCloudAccount] = useState('')
    const [syncSource, setSyncSource] = useState<MITMContentReplacerRule[]>([])
    const { isLogin, user_id, platform, token } = useStore((state) => state.userInfo)
    const account = isLogin && token && user_id != null ? `${platform}:${user_id}` : ''
    const canSync = ruleUse === 'mitm' && !!account
    const isCloud = canSync && cloudAccount === account
    const rules = isCloud ? cloudRules : localRules
    const setRules = isCloud ? setCloudRules : setLocalRules
    const syncLabel = isCloud ? t('MITMRule.download') : t('MITMRule.upload')

    const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([])
    const [batchOpen, setBatchOpen] = useState(false)
    const [isAllSelect, setIsAllSelect] = useState<boolean>(false)
    const [modalVisible, setModalVisible] = useState<boolean>(false)
    const [isRefresh, setIsRefresh] = useState<boolean>(false)
    const [isReset, setIsReset] = useState<boolean>(false)
    const [isEdit, setIsEdit] = useState<boolean>(false)
    const isAllBan = rules.length > 0 && rules.every((item) => item.Disabled)
    const isNoReplace = rules.length > 0 && rules.every((item) => item.NoReplace)
    const [currentItem, setCurrentItem] = useState<MITMContentReplacerRule>()
    const [currentIndex, setCurrentIndex] = useState<number>()
    const [isUseDefRules, setIsUseDefRules] = useState<boolean>(false)
    const [whiteListVisible, setWhiteListVisible] = useState<boolean>(false)
    const [whiteList, setWhiteList] = useState<string[]>([])
    const ruleButtonRef = useRef<RuleExportAndImportHandle | null>(null)

    const [tableTitleBodyWidth, setTableTitleBodyWidth] = useState<number>(0)
    const [valueSearch, setValueSearch] = useState<string>('')
    const [keyword, setKeyword] = useState('')
    const searchFlag = !!keyword
    const [colorFilter, setColorFilter] = useState<string[]>([])
    const [noReplaceFilter, setNoReplaceFilter] = useState<string[]>([])

    const enableDrag = useMemo(
      () => canDragMitmRules(searchFlag, colorFilter, noReplaceFilter),
      [searchFlag, colorFilter, noReplaceFilter],
    )

    const disableTrafficGuardRef = useRef<boolean>(disableTrafficGuard)
    useUpdateEffect(() => {
      disableTrafficGuardRef.current = disableTrafficGuard
    }, [disableTrafficGuard])
    const saveDisableTrafficGuard = useMemoizedFn(() => {
      setDisableTrafficGuard?.(disableTrafficGuardRef.current)
      setRemoteValue(RemoteMitmGV.MitmDisableTrafficGuard, disableTrafficGuardRef.current + '')
    })
    const hijackSendDisableTrafficGuard = useMemoizedFn(() => {
      const value: MITMDisableTrafficGuardRequest = {
        DisableTrafficGuard: disableTrafficGuardRef.current,
        version: mitmVersion,
      }
      grpcDisableTrafficGuard(value)
    })

    useImperativeHandle(
      ref,
      () => ({
        onSaveToDataBase: onSaveToDataBase,
      }),
      [],
    )

    // 工作台切页仅隐藏抽屉，草稿的读取和清理跟随实际开关。
    const drawerOpen = visible && inViewport
    const heightDrawer = useMemo(() => {
      return menuBodyHeight.firstTabMenuBodyHeight - 58
    }, [menuBodyHeight.firstTabMenuBodyHeight])

    // 本地读取未完成时不能用空数组预览下载。重新打开或导入时忽略上一次请求的迟到结果。
    const readLocalRules = async () => {
      const { Rules }: { Rules: MITMContentReplacerRule[] } = await ipcRenderer.invoke('GetCurrentRules', {})
      return sortMitmRules(Rules.map((item) => ({ ...item, Id: item.Index })))
    }
    const localQuery = useRequest(readLocalRules, {
      manual: true,
      onSuccess: (list) => {
        setLocalRules(list)
        setWhiteList(list[0]?.ExcludeSuffix ?? [])
        setIsRefresh((prev) => !prev)
      },
      onError: () => failed(t('MITMRule.local_unavailable')),
    })
    const localReady = !!localQuery.data && !localQuery.loading && !localQuery.error
    useEffect(() => {
      if (ruleUse === 'historyAnalysis') clearSearch()
      if (visible) localQuery.run()
      else localQuery.cancel()
    }, [visible])
    useEffect(() => {
      grpcClientMITMContentReplacerUpdate(mitmVersion).on((replacers) => {
        const newRules = (replacers || []).map((ele) => ({ ...ele, Id: ele.Index }))
        const sortedRules = sortMitmRules(newRules)
        setLocalRules(sortedRules)
        setWhiteList(sortedRules?.[0]?.ExcludeSuffix || [])
      })
      return () => {
        grpcClientMITMContentReplacerUpdate(mitmVersion).remove()
      }
    }, [])
    const clearSelection = useMemoizedFn(() => {
      setSelectedRowKeys([])
      setIsAllSelect(false)
    })
    const onSelectAll = useMemoizedFn((_: string[], selected: MITMContentReplacerRule[], checked: boolean) => {
      const ids = checked ? selected.filter((row) => !row.Disabled).map((row) => row.Id) : []
      setSelectedRowKeys(ids)
      setIsAllSelect(ids.length > 0)
    })
    const onSelectChange = useMemoizedFn((checked: boolean, _: string, row: MITMContentReplacerRule) => {
      if (!checked) setIsAllSelect(false)
      setSelectedRowKeys((prev) => (checked ? [...prev, row.Id] : prev.filter((id) => id !== row.Id)))
    })
    const { run: onSetCurrentRow, cancel: cancelCurrentRow } = useDebounceFn(
      (rowDate: MITMContentReplacerRule) => {
        setCurrentItem(rowDate)
      },
      { wait: 200 },
    )
    const onRemove = useMemoizedFn((rowDate: MITMContentReplacerRule) => {
      if (editDisabled) return
      setRules(resetMitmRulesIndex(rules.filter((t) => t.Id !== rowDate.Id)))
    })

    const onOpenAddOrEdit = useMemoizedFn((rowDate?: MITMContentReplacerRule) => {
      if (editDisabled) return
      setModalVisible(true)
      setIsEdit(true)
      setCurrentItem(mergeRuleStages(rowDate))
    })
    const onBan = useMemoizedFn((rowDate: MITMContentReplacerRule) => {
      if (editDisabled) return
      if (!rowDate.Disabled && rowDate.Id === currentItem?.Id) {
        setCurrentItem(undefined)
      }
      const newRules = rules.map((item) =>
        item.Id === rowDate.Id ? { ...rowDate, Disabled: !rowDate.Disabled } : item,
      )
      setRules(sortMitmRules(newRules))
    })
    const onMoveToTop = useMemoizedFn((rowDate: MITMContentReplacerRule) => {
      if (editDisabled) return
      setRules(moveMitmRuleToTop(rules, rowDate))
    })

    const rulesRangeList = useCreation(() => {
      return [
        {
          label: t('MITMRule.request'),
          value: 'EnableForRequest',
        },
        {
          label: t('MITMRule.response'),
          value: 'EnableForResponse',
        },
        {
          label: 'URI',
          value: 'EnableForURI',
        },
        {
          label: 'Header',
          value: 'EnableForHeader',
        },
        {
          label: 'Body',
          value: 'EnableForBody',
        },
      ]
    }, [i18nRefresh])

    const columns: ColumnsTypeProps[] = useMemo<ColumnsTypeProps[]>(() => {
      const columnArr: ColumnsTypeProps[] = [
        {
          title: t('MITMRule.execution_order'),
          dataKey: 'Index',
          fixed: 'left',
          width: 150,
        },
        {
          title: t('MITMRule.rule_name'),
          dataKey: 'VerboseName',
          fixed: 'left',
          width: 150,
        },
        {
          title: t('MITMRule.rule_content'),
          dataKey: 'Rule',
          width: 240,
          render: (text, { SecondaryStages = [] }: MITMContentReplacerRule) => {
            let list = SecondaryStages.map(({ Regexp }) => Regexp)
            if (text) {
              list = [text, ...list]
            }
            const ruleText = list.length ? list.join(',') : '-'
            return <span title={ruleText}>{ruleText}</span>
          },
        },
        {
          title: t('MITMRule.replacement_result'),
          dataKey: 'NoReplace',
          width: 350,
          tip: t('MITMRule.http_header_cookie_priority_tip'),
          beforeIconExtra: <div className={styles['table-result-extra']}>{t('MITMRule.on_off')}</div>,
          filterProps: {
            filterKey: 'NoReplace',
            filtersType: 'select',
            filtersSelectAll: {
              isAll: true,
              textAll: t('MITMRule.all'),
            },
            filters: [
              { label: t('YakitButton.replace'), value: 'false' },
              { label: t('YakitButton.do_not_replace'), value: 'true' },
            ],
          },
          render: (_, i: MITMContentReplacerRule) => (
            <YakitSwitchMemo
              ExtraCookies={i.ExtraCookies}
              ExtraHeaders={i.ExtraHeaders}
              Result={i.Result}
              disabled={i.Disabled}
              checked={!i.NoReplace}
              onChange={(val) => onEdit(i, 'NoReplace', !val)}
            />
          ),
        },
        {
          title: t('MITMRule.discard_result'),
          dataKey: 'Drop',
          width: 110,
          tip: t('MITMRule.enable_substitute_then_discard_tip'),
          render: (_, i: MITMContentReplacerRule) => (
            <YakitProtoSwitch checked={i.Drop} disabled={i.Disabled} onChange={(val) => onEdit(i, 'Drop', val)} />
          ),
        },
        {
          title: t('MITMRule.auto_resend'),
          dataKey: 'ExtraRepeat',
          width: 110,
          tip: t('MITMRule.option_no_replace_request_tip'),
          render: (_, i: MITMContentReplacerRule) => (
            <YakitProtoSwitch
              disabled={i.Disabled}
              checked={i.ExtraRepeat}
              onChange={(val) => onEdit(i, 'ExtraRepeat', val)}
            />
          ),
        },
        {
          title: t('MITMRule.rule_scope'),
          dataKey: 'EnableForRequest',
          tip: t('MITMRule.select_request_or_response_header_body_tip'),
          width: 280,
          render: (_, record: MITMContentReplacerRule) => {
            return (
              <div>
                {rulesRangeList.map((item) => (
                  <YakitCheckableTag
                    key={item.value}
                    checked={record[item.value]}
                    onChange={(checked) => {
                      onEditRuleAction(checked, record, item)
                    }}
                    disable={record.Disabled}
                  >
                    {item.label}
                  </YakitCheckableTag>
                ))}
              </div>
            )
          },
        },
        {
          title: t('MITMRule.effective_url'),
          dataKey: 'EffectiveURL',
          width: 240,
        },
        {
          title: t('MITMRule.hit_color'),
          dataKey: 'Color',
          ellipsis: false,
          width: 100,
          render: (text, record: MITMContentReplacerRule) => (
            <div className={classNames(styles['table-hit-color-content'])}>
              <div className={classNames(styles['table-hit-color'], HitColor[text]?.className)} />
              {(HitColor[text]?.titleUi ? t(HitColor[text]?.titleUi) : HitColor[text]?.title) || '-'}
            </div>
          ),
          filterProps: {
            filterKey: 'Color',
            filtersType: 'select',
            filterMultiple: true,
            filters: [
              { label: t('YakitTable.noColor'), value: '' },
              ...Object.values(HitColor).map((item) => ({
                label: item.titleUi ? t(item.titleUi) : item.title,
                value: item.value,
              })),
            ],
            filterOptionRender: (d: { value: string; label: string }) => (
              <div className={classNames(styles['table-hit-color-content'])}>
                {HitColor[d.value] ? (
                  <div className={classNames(styles['table-hit-color'], HitColor[d.value].className)} />
                ) : (
                  <BanOutlined size={10} color="currentColor" style={{ marginRight: 5 }} />
                )}
                {d.label}
              </div>
            ),
          },
        },
        {
          title: t('MITMRule.append_tag'),
          dataKey: 'ExtraTag',
          minWidth: 120,
          render: (text, record: MITMContentReplacerRule) => (
            <div
              className={classNames({
                [styles['action-icon-edit-disabled']]: record.Disabled,
              })}
            >
              {text}
            </div>
          ),
        },
        {
          title: t('YakitTable.action'),
          dataKey: 'action',
          fixed: 'right',
          width: canSync && !isCloud ? 208 : 168,
          render: (_, record: MITMContentReplacerRule) => {
            const SyncIcon = isCloud ? CloudDownloadOutlined : CloudUploadOutlined
            return (
              <div className={styles['table-action-icon']}>
                <TrashOutlined
                  size={16}
                  className={styles['icon-trash']}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemove(record)
                  }}
                />
                <PencilAltOutlined
                  size={16}
                  className={classNames(styles['action-icon'], {
                    [styles['action-icon-edit-disabled']]: record.Disabled,
                  })}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (record.Disabled) {
                      return
                    }
                    onOpenAddOrEdit(record)
                  }}
                />
                <ArrowUpToLineOutlined
                  size={16}
                  className={classNames(styles['action-icon'], {
                    [styles['action-icon-edit-disabled']]: !canMoveMitmRuleToTop(record.Disabled, enableDrag),
                  })}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (canMoveMitmRuleToTop(record.Disabled, enableDrag)) {
                      onMoveToTop(record)
                    }
                  }}
                />
                {!isCloud && (
                  <BanOutlined
                    size={16}
                    className={classNames(styles['action-icon'], {
                      [styles['action-icon-ban-disabled']]: record.Disabled,
                    })}
                    onClick={(e) => {
                      e.stopPropagation()
                      onBan(record)
                    }}
                  />
                )}
                {canSync && (
                  <Tooltip title={syncLabel}>
                    <SyncIcon
                      size={16}
                      aria-label={syncLabel}
                      className={styles['action-icon']}
                      onClick={(e) => {
                        e.stopPropagation()
                        openSync([record])
                      }}
                    />
                  </Tooltip>
                )}
              </div>
            )
          },
        },
      ]

      try {
        const excludeColumnsKeyArr =
          JSONParseLog(excludeColumnsKey, { page: 'MITMRule', fun: 'excludeColumnsKey' }) || []
        return columnArr.filter((ele) => !excludeColumnsKeyArr.includes(ele.dataKey))
      } catch (error) {
        return columnArr
      }
    }, [excludeColumnsKey, i18nRefresh, enableDrag, canSync, isCloud, syncLabel])

    const onEditRuleAction = useMemoizedFn((checked: boolean, record: MITMContentReplacerRule, item) => {
      if (editDisabled) return
      record = { ...record, [item.value]: checked }
      const first = item.value === 'EnableForRequest' || item.value === 'EnableForResponse'
      const firstChecked = record['EnableForRequest'] || record['EnableForResponse']
      const second = item.value === 'EnableForHeader' || item.value === 'EnableForBody' || item.value === 'EnableForURI'
      const secondChecked = record['EnableForHeader'] || record['EnableForBody'] || record['EnableForURI']
      // 请求和响应其中一个为true,那么 Header和Body必须要选中一个
      // 请求和响应都为false,那么 Header和Body都为 false
      if (first) {
        if (firstChecked) {
          if (!secondChecked) {
            record['EnableForHeader'] = true
            record['EnableForBody'] = true
            record['EnableForURI'] = true
          }
        } else {
          record['EnableForHeader'] = false
          record['EnableForBody'] = false
          record['EnableForURI'] = false
        }
      }
      if (second) {
        if (secondChecked) {
          if (!firstChecked) {
            record['EnableForRequest'] = true
            record['EnableForResponse'] = true
          }
        } else {
          record['EnableForRequest'] = false
          record['EnableForResponse'] = false
        }
      }
      setRules(rules.map((item) => (item.Id === record.Id ? record : item)))
    })

    const onEdit = useMemoizedFn(
      (row: MITMContentReplacerRule, key: 'NoReplace' | 'Drop' | 'ExtraRepeat', value: boolean) => {
        if (editDisabled) return
        setRules(rules.map((item) => (item.Id === row.Id ? { ...item, [key]: value } : item)))
      },
    )
    const onMenuSelect = useMemoizedFn((key: string) => {
      if (editDisabled) return
      setBatchOpen(false)
      const selected = new Set(selectedRowKeys)
      if (!selected.size) return
      if (key === 'sync') return openSync(tableData.filter((item) => selected.has(item.Id)))
      if (key === 'remove') {
        setRules(resetMitmRulesIndex(rules.filter((item) => !selected.has(item.Id))))
        setIsRefresh((prev) => !prev)
      } else if (key === 'ban' || key === 'replace' || key === 'no-replace') {
        const change = key === 'ban' ? { Disabled: true } : { NoReplace: key === 'no-replace' }
        setRules(sortMitmRules(rules.map((item) => (selected.has(item.Id) ? { ...item, ...change } : item))))
      }
      clearSelection()
    })

    const onOpenOrCloseModal = useMemoizedFn((b: boolean) => {
      if (b) {
        if (editDisabled) return
        const index = rules.length + 1
        const defRowDate: MITMContentReplacerRule = {
          EffectiveURL: '',
          Color: '',
          EnableForRequest: false,
          EnableForResponse: true,
          EnableForBody: true,
          EnableForHeader: true,
          EnableForURI: false,
          Index: index,
          Drop: false,
          ExtraRepeat: false,
          Id: uuidv4(),
          NoReplace: false,
          Result: '',
          Rule: '',
          RegexpGroups: [],
          RegexpResultTemplate: '',
          ExtraTag: [],
          Disabled: false,
          VerboseName: 'RULE:' + randomString(10),
          ExtraCookies: [],
          ExtraHeaders: [],
          ExactMatch: false,
        }
        setCurrentItem(defRowDate)
      } else {
        setIsEdit(false)
      }
      setModalVisible(b)
    })

    const onSaveRules = useMemoizedFn((val: MITMContentReplacerRule) => {
      if (editDisabled) return
      const obj = splitRuleStages(val)
      if (ruleUse === 'historyAnalysis') {
        obj.NoReplace = true
        obj.Result = ''
        obj.ExtraHeaders = []
        obj.ExtraCookies = []
        obj.Drop = false
        obj.ExtraRepeat = false
      }
      if (isEdit) {
        const index = rules.findIndex((item) => item.Id === val.Id)
        if (index === -1) {
          failed(t('MITMRule.save_rule_not_found_tip'))
          return
        }
        setRules(rules.map((item) => (item.Id === val.Id ? obj : item)))
      } else {
        const newRules = [obj, ...rules]
        const sortedRules = sortMitmRules(newRules)
        setRules(sortedRules)
        setCurrentIndex(sortedRules.findIndex((item) => item.Id === obj.Id))
      }
      onOpenOrCloseModal(false)
    })
    const onRefreshCurrentRules = () => {
      if (ruleUse === 'mitm') {
        emiter.emit('onRefreshCurrentRules')
      }
    }
    const onSaveToDataBase = useMemoizedFn((saveOk?: () => void) => {
      if (cloudBusy) return
      if (!localReady) return warn(t('MITMRule.local_unavailable'))
      const newRules: MITMContentReplacerRule[] = localRules.map((item, index) => ({
        ...item,
        Index: index + 1,
        ExcludeSuffix: whiteList,
      }))
      if (status === 'idle') {
        // 劫持未开启
        ipcRenderer
          .invoke('SetCurrentRules', { Rules: newRules })
          .then((e) => {
            setVisible(false)
            if (saveOk) {
              saveOk()
            } else {
              success(t('YakitNotification.saved'))
            }

            if (ruleUse === 'mitm') {
              saveDisableTrafficGuard()
            }

            onRefreshCurrentRules()
          })
          .catch((e) => {
            failed(t('YakitNotification.saveFailed', { error: e + '' }))
          })
      } else {
        // 开启劫持
        const findOpenRepRule = newRules.find(
          (item) => !item.Disabled && (!item.NoReplace || item.Drop || item.ExtraRepeat),
        )
        if (ruleUse === 'mitm' && findOpenRepRule !== undefined) {
          Modal.confirm({
            title: t('YakitModal.friendlyReminder'),
            icon: <ExclamationCircleOutlined />,
            content: t('MITMRule.replace_rule_effect_warning'),
            okText: t('YakitButton.confirm'),
            cancelText: t('YakitButton.cancel'),
            closable: true,
            centered: true,
            closeIcon: (
              <div
                onClick={(e) => {
                  e.stopPropagation()
                  Modal.destroyAll()
                }}
                className="modal-remove-icon"
              >
                <XSolid size={12} />
              </div>
            ),
            cancelButtonProps: { size: 'small', className: 'modal-cancel-button' },
            okButtonProps: { size: 'small', className: 'modal-ok-button' },
            onOk: () => {
              const value: MITMContentReplacersRequest = {
                replacers: newRules,
                version: mitmVersion,
              }
              grpcMITMContentReplacers(value)
                .then((val) => {
                  emiter.emit('onRefreshRuleEvent', mitmVersion)
                  setVisible(false)
                  if (saveOk) {
                    saveOk()
                  } else {
                    success(t('YakitNotification.saved'))
                  }
                  saveDisableTrafficGuard()
                  hijackSendDisableTrafficGuard()
                  onRefreshCurrentRules()
                })
                .catch((e) => {
                  failed(t('YakitNotification.saveFailed', { error: e + '' }))
                })
            },
          })
        } else {
          const value: MITMContentReplacersRequest = {
            replacers: newRules,
            version: mitmVersion,
          }
          grpcMITMContentReplacers(value)
            .then((val) => {
              emiter.emit('onRefreshRuleEvent', mitmVersion)
              setVisible(false)
              if (saveOk) {
                saveOk()
              } else {
                success(t('YakitNotification.saved'))
              }

              if (ruleUse === 'mitm') {
                saveDisableTrafficGuard()
                hijackSendDisableTrafficGuard()
              }

              onRefreshCurrentRules()
            })
            .catch((e) => {
              failed(t('YakitNotification.saveFailed', { error: e + '' }))
            })
        }
      }
    })
    useEffect(() => {
      onSetRules?.(resetMitmRulesIndex(localRules))
    }, [localRules])

    const onAllBan = useMemoizedFn((checked: boolean) => {
      if (editDisabled) return
      setRules(sortMitmRules(rules.map((item) => ({ ...item, Disabled: checked }))))
      clearSelection()
    })
    const onAllNoReplace = useMemoizedFn((checked: boolean) => {
      if (editDisabled) return
      setRules(rules.map((item) => (item.Disabled ? item : { ...item, NoReplace: checked })))
      clearSelection()
    })

    const isAlowMoveRef = useRef<boolean>(true)
    const onMoveRow = useMemoizedFn((dragIndex: number, hoverIndex: number) => {
      if (editDisabled) return
      setRules((prevRules: MITMContentReplacerRule[]) => {
        // PS: 未屏蔽的规则仅能在未屏蔽的规则中进行拖拽 屏蔽的规则仅能在屏蔽的规则中进行拖拽
        if (prevRules[dragIndex].Disabled !== prevRules[hoverIndex].Disabled || !isAlowMoveRef.current) {
          if (isAlowMoveRef.current) {
            warn(t('MITMRule.drag_disabled_tip'))
          }
          isAlowMoveRef.current = false
          return prevRules
        }

        return update(prevRules, {
          $splice: [
            [dragIndex, 1],
            [hoverIndex, 0, prevRules[dragIndex]],
          ],
        })
      })
    })
    const onMoveRowEnd = useMemoizedFn(() => {
      isAlowMoveRef.current = true
      if (editDisabled) return
      setRules(resetMitmRulesIndex)
    })

    const onOkImport = useMemoizedFn(() => {
      clearSearch()
      localQuery.run()
    })

    const switchView = useMemoizedFn((cloud: boolean) => {
      cancelCurrentRow()
      setBatchOpen(false)
      setCurrentItem(undefined)
      setCurrentIndex(undefined)
      setSyncSource([])
      clearSearch()
      setCloudAccount(cloud ? account : '')
    })

    const onCloudImport = useMemoizedFn((list: MITMContentReplacerRule[]) => {
      if (cloudBusy) return
      setCloudRules(list)
      switchView(true)
    })

    const cloudQuery = useRequest<MITMContentReplacerRule[], [upload?: MITMContentReplacerRule[]]>(
      () => getCloudRules(),
      {
        manual: true,
        onSuccess: (list, [upload]) => {
          setCloudRules(list)
          if (upload) setSyncSource(upload)
          else switchView(true)
        },
        onError: (error) => failed(t('MITMRule.cloud_load_failed', { error: String(error) })),
      },
    )
    const checkCloudSnapshot = async () => {
      const latest = await getCloudRules()
      if (!isEqual(cloudQuery.data, latest) || token !== useStore.getState().userInfo.token) {
        throw new Error(t('MITMRule.rules_changed'))
      }
      return latest
    }
    const cloudSave = useRequest(
      async (list: MITMContentReplacerRule[]) => saveCloudRules(list, await checkCloudSnapshot()),
      {
        manual: true,
        onSuccess: (_, [list]) => {
          cloudQuery.mutate(list)
          cloudQuery.run()
          clearSelection()
          success(t('MITMRule.cloud_saved'))
        },
        onError: (error) => failed(t('YakitNotification.saveFailed', { error: String(error) })),
      },
    )
    const localDirty = () =>
      !isEqual(localRules, localQuery.data) || !isEqual(whiteList, localQuery.data?.[0]?.ExcludeSuffix ?? [])
    const sync = useRequest(
      async (overwrite: boolean) => {
        const ids = syncSource.map((rule) => rule.Id)
        if (!ids.length || ids.some((id) => !Number.isSafeInteger(id)) || localDirty())
          throw new Error(t('MITMRule.save_local_first'))
        // 预览期间其他窗口可能修改规则，位置变化后不能沿用旧的选择。
        await checkCloudSnapshot()
        if (!isEqual(localRules, await readLocalRules()) || !token || token !== useStore.getState().userInfo.token) {
          throw new Error(t('MITMRule.rules_changed'))
        }
        if (isCloud) {
          await ipcRenderer.invoke('DownloadMITMReplacerRules', {
            Token: token,
            Filter: { Ids: ids },
            Overwrite: overwrite,
          })
        } else {
          // 本地 Id 来自引擎原始 Index，表格 Index 已按启用状态重排。
          await ipcRenderer.invoke('UploadMITMReplacerRulesToOnline', { Token: token, Filter: { Indexes: ids } })
        }
      },
      {
        manual: true,
        onSuccess: () => {
          if (!isCloud) {
            setSyncSource([])
            clearSelection()
            return success(t('YakitNotification.uploaded'))
          }
          switchView(false)
          localQuery.run()
          onRefreshCurrentRules()
          success(t('MITMRule.downloaded'))
        },
        onError: (error) =>
          failed(
            t(isCloud ? 'YakitNotification.downloadFailed' : 'YakitNotification.uploadFailed', {
              error: String(error),
            }),
          ),
      },
    )
    const cloudBusy = cloudQuery.loading || cloudSave.loading || sync.loading
    const editDisabled = cloudBusy || (!isCloud && !localReady)

    useUpdateEffect(() => {
      if (ruleUse !== 'mitm') return
      cloudQuery.cancel()
      cloudSave.cancel()
      sync.cancel()
      setCloudRules([])
      // 登录状态变化只清理云端操作，保留正在编辑的本地规则。
      if (visible && !cloudAccount) {
        setSyncSource([])
        setBatchOpen(false)
        return
      }
      switchView(false)
      setModalVisible(false)
      setIsEdit(false)
    }, [account, visible])

    const openSync = useMemoizedFn((source: MITMContentReplacerRule[]) => {
      if (!canSync || !source.length || cloudBusy) return
      if (!localReady) return warn(t('MITMRule.local_unavailable'))
      if (localDirty()) return warn(t('MITMRule.save_local_first'))
      if (!isCloud) return cloudQuery.run(source)
      if (!isEqual(cloudRules, cloudQuery.data)) {
        warn(t('MITMRule.save_before_download'))
        return
      }
      setSyncSource(source)
    })

    const [cloudModal, cloudModalHolder] = Modal.useModal()
    const leaveCloud = useMemoizedFn((close: boolean) => {
      if (cloudBusy) return
      const leave = () => {
        switchView(false)
        if (close) closeLocal()
      }
      if (isEqual(cloudRules, cloudQuery.data)) return leave()
      cloudModal.confirm({
        title: t('MITMRule.discard_cloud'),
        content: t('MITMRule.discard_cloud_hint'),
        okText: t('YakitButton.doNotSave'),
        cancelText: t('YakitButton.cancel'),
        onOk: leave,
      })
    })

    const onClose = useMemoizedFn(() => {
      if (cloudBusy) return
      if (isCloud) leaveCloud(true)
      else closeLocal()
    })

    const closeLocal = useMemoizedFn(() => {
      if (localReady && localDirty()) {
        Modal.confirm({
          title: t('YakitModal.friendlyReminder'),
          icon: <ExclamationCircleOutlined />,
          content: t('MITMRule.save_rule_and_close_prompt'),
          okText: t('YakitButton.save'),
          cancelText: t('YakitButton.doNotSave'),
          closable: true,
          closeIcon: (
            <div
              onClick={(e) => {
                e.stopPropagation()
                Modal.destroyAll()
              }}
              className="modal-remove-icon"
            >
              <XSolid size={12} />
            </div>
          ),
          onOk: () => {
            onSaveToDataBase()
          },
          onCancel: () => {
            if (ruleUse === 'mitm') {
              disableTrafficGuardRef.current = disableTrafficGuard
            }
            setVisible(false)
          },
          cancelButtonProps: { size: 'small', className: 'modal-cancel-button' },
          okButtonProps: { size: 'small', className: 'modal-ok-button' },
        })
      } else {
        if (ruleUse === 'mitm') {
          disableTrafficGuardRef.current = disableTrafficGuard
        }
        setVisible(false)
      }
    })

    const title = () => {
      return <div className={styles['heard-title']}>{t('MITMRule.content_rule_configuration')}</div>
    }
    const extra = () => {
      return (
        <div className={styles['heard-right-operation']}>
          {!isCloud && (
            <>
              {ruleUse === 'mitm' && (
                <div className={styles['heard-right-operation-disableTrafficGuard']} key={visible + ''}>
                  <label>
                    {t('MITMRule.built_in_rules')}
                    <Tooltip destroyOnHidden title={t('MITMRule.built_in_rules_tip')} placement="top">
                      <QuestionMarkCircleOutlined color="currentColor" />
                    </Tooltip>
                    <YakitSwitch
                      defaultChecked={disableTrafficGuardRef.current}
                      disabled={editDisabled}
                      onChange={(checked) => {
                        disableTrafficGuardRef.current = checked
                      }}
                      size="middle"
                    />
                  </label>
                  <Divider type="vertical" className={styles['heard-right-operation_divider']} />
                </div>
              )}
              <YakitButton
                type="text"
                icon={<CogOutlined color="currentColor" />}
                disabled={editDisabled}
                onClick={() => setWhiteListVisible(true)}
              >
                {t('MITMRule.white_list')}
              </YakitButton>
              <Divider type="vertical" className={styles['heard-right-operation_divider']} />
              <YakitButton
                type="text"
                icon={<RefreshIcon />}
                disabled={editDisabled}
                onClick={() => {
                  setIsUseDefRules(true)
                  ruleButtonRef.current?.onSetImportVisible(true)
                }}
              >
                {t('MITMRule.default_Configuration')}
              </YakitButton>
              <Divider type="vertical" className={styles['heard-right-operation_divider']} />
            </>
          )}
          <RuleExportAndImportButton
            key={isCloud ? account : 'local'}
            ref={ruleButtonRef}
            disabled={editDisabled}
            onOkImport={onOkImport}
            isUseDefRules={isUseDefRules}
            setIsUseDefRules={setIsUseDefRules}
            cloud={isCloud ? { rules: cloudRules, onImport: onCloudImport } : undefined}
          />
          <YakitButton
            type="primary"
            className={styles['button-save']}
            loading={isCloud && cloudSave.loading}
            disabled={editDisabled}
            onClick={() => (isCloud ? cloudSave.run(cloudRules) : onSaveToDataBase())}
          >
            {t('YakitButton.save')}
          </YakitButton>
          {ruleUse === 'mitm' && (
            <>
              <Tooltip
                title={t('MITMRule.official_website')}
                placement="top"
                classNames={{ root: styles['question-tooltip'] }}
              >
                <YakitButton
                  type="outline2"
                  className={styles['button-question']}
                  onClick={() => openExternalWebsite(WebsiteGV.OfficialWebsite)}
                  icon={<QuestionMarkCircleOutlined size={16} />}
                ></YakitButton>
              </Tooltip>
              <div onClick={() => onClose()} className={styles['icon-remove']}>
                <XSolid size={12} />
              </div>
            </>
          )}
        </div>
      )
    }

    const onTableChange = useMemoizedFn((_page: number, _limit: number, _sorter: any, filters: any) => {
      const color = filters?.Color
      const noReplace = filters?.NoReplace
      setColorFilter(Array.isArray(color) ? [...color] : [])
      // NoReplace 为单选筛选，filters 里是字符串：'' 表示全部
      setNoReplaceFilter(typeof noReplace === 'string' && noReplace !== '' ? [noReplace] : [])
      // 筛选变化后可见行集合变化，清空选中，避免批量操作命中被筛选隐藏的行
      clearSelection()
      setIsRefresh((prev) => !prev)
    })
    const localSearch = useRequest(
      async (value: string) => {
        const result = await ipcRenderer.invoke('QueryMITMReplacerRules', { KeyWord: value })
        return new Set<number>(result.Rules.Rules.map((rule: MITMContentReplacerRule) => rule.Index))
      },
      {
        manual: true,
        onError: (error) => {
          setKeyword('')
          failed(t('YakitNotification.search_failed', { error: String(error) }))
        },
      },
    )
    const clearSearch = useMemoizedFn((keepFilters = false) => {
      localSearch.cancel()
      localSearch.mutate(undefined)
      if (!keepFilters) {
        setColorFilter([])
        setNoReplaceFilter([])
        setIsReset((prev) => !prev)
      }
      setValueSearch('')
      setKeyword('')
      clearSelection()
    })
    const onSearch = useMemoizedFn((searchValue?: string) => {
      const value = searchValue?.trim()
      if (!value) return clearSearch(true)
      setKeyword(value.toLowerCase())
      clearSelection()
      setIsRefresh((prev) => !prev)
      if (!isCloud) {
        localSearch.mutate(undefined)
        localSearch.run(value)
      }
    })
    const searchEle = useMemo(() => {
      return (
        <YakitInput.Search
          size="small"
          placeholder={t('YakitInput.searchKeyWordPlaceholder')}
          allowClear
          style={{ maxWidth: 200 }}
          value={valueSearch}
          onChange={(e) => {
            setValueSearch(e.target.value)
          }}
          onSearch={onSearch}
          onPressEnter={(e) => e.preventDefault()}
        />
      )
    }, [valueSearch, i18nRefresh])

    // 性能优化：rowSelection / pagination 用 useMemo 缓存，避免每次渲染创建新引用破坏 TableVirtualResize 的 props 稳定性
    const rowSelection = useMemo(
      () => ({
        isAll: isAllSelect,
        type: 'checkbox' as const,
        selectedRowKeys,
        onSelectAll,
        onChangeCheckboxSingle: onSelectChange,
      }),
      [isAllSelect, selectedRowKeys, onSelectAll, onSelectChange],
    )
    const tableData = useMemo(() => {
      if (!isCloud && !localReady) return []
      // 引擎只提供命中的 ID，表格始终显示当前草稿，避免重复维护搜索结果副本。
      const savedIds = keyword && !isCloud ? new Set(localQuery.data?.map((rule) => rule.Id)) : undefined
      const matches = keyword
        ? rules.filter((rule) => {
            if (savedIds?.has(rule.Id)) return localSearch.data?.has(rule.Id)
            const fields = [rule.VerboseName, rule.Rule]
            if (isCloud) {
              fields.push(rule.EffectiveURL, rule.Result, ...(rule.ExtraTag ?? []))
              rule.SecondaryStages?.forEach((stage) => fields.push(stage.Regexp))
            }
            return fields.some((field) => field?.toLowerCase().includes(keyword))
          })
        : rules
      return filterMitmRuleRows(rules, !!keyword, matches, colorFilter, noReplaceFilter)
    }, [rules, keyword, isCloud, localReady, localQuery.data, localSearch.data, colorFilter, noReplaceFilter])

    const batchItems = batchMenuData(excludeBatchMenuKey, t)
    if (canSync) batchItems.unshift({ key: 'sync', label: syncLabel })
    const pagination = useMemo(
      () => ({
        total: tableData.length,
        limit: 20,
        page: 1,
        onChange: () => {},
      }),
      [tableData.length],
    )

    const content = () => {
      return (
        <div className={styles['mitm-rule-table']}>
          <ReactResizeDetector
            onResize={(width, height) => {
              if (!width || !height) return
              setTableTitleBodyWidth(width)
            }}
            handleWidth={true}
            handleHeight={true}
            refreshMode={'debounce'}
            refreshRate={50}
          />
          <TableVirtualResize<MITMContentReplacerRule>
            key={isCloud ? 'cloud' : 'local'}
            currentIndex={currentIndex}
            isRefresh={isRefresh}
            isReset={isReset}
            titleHeight={42}
            title={
              <div className={styles['table-title-body']}>
                {canSync ? (
                  <YakitRadioButtons
                    buttonStyle="solid"
                    wrapClassName={styles['rule-tabs']}
                    value={isCloud ? 'cloud' : 'local'}
                    disabled={cloudBusy}
                    onChange={({ target }) => (target.value === 'cloud' ? cloudQuery.run() : leaveCloud(false))}
                    options={[
                      { label: t('MITMRule.local_rules'), value: 'local' },
                      { label: t('MITMRule.cloud_rules'), value: 'cloud' },
                    ]}
                  />
                ) : (
                  <div className={styles['table-title']}>{t('MITMRule.existing_mitm_content_rules')}</div>
                )}
                {!isCloud && localQuery.error ? (
                  <YakitButton
                    type="text"
                    icon={<RefreshIcon />}
                    loading={localQuery.loading}
                    disabled={cloudBusy}
                    onClick={() => localQuery.run()}
                  >
                    {t('YakitButton.retry')}
                  </YakitButton>
                ) : (
                  <div className={styles['table-total']}>
                    {t('MITMRule.total_rules_count', { count: rules.length })}
                  </div>
                )}
              </div>
            }
            extra={
              <div className={styles['table-title-body']}>
                <div className={styles['table-search']}>
                  <>{tableTitleBodyWidth >= 670 && searchEle}</>
                  <>
                    {tableTitleBodyWidth < 670 && (
                      <YakitPopover content={searchEle}>
                        <YakitButton
                          icon={<SearchOutlined color="currentColor" />}
                          size="small"
                          type="outline2"
                          isHover={searchFlag}
                        />
                      </YakitPopover>
                    )}
                  </>
                </div>
                {!isCloud && (
                  <div className={styles['table-switch']}>
                    <span className={styles['switch-text']}>{t('YakitButton.disable_all')}</span>
                    <YakitSwitch checked={isAllBan} disabled={editDisabled} onChange={(c) => onAllBan(c)} />
                  </div>
                )}
                {ruleUse === 'mitm' && (
                  <>
                    {!isCloud && <Divider type="vertical" style={{ margin: '0 16px' }} />}
                    <div className={styles['table-switch']}>
                      <span className={styles['switch-text']}>{t('MITMRule.no_replace_all')}</span>
                      <YakitSwitch checked={isNoReplace} disabled={editDisabled} onChange={(c) => onAllNoReplace(c)} />
                    </div>
                  </>
                )}
                <YakitPopover
                  open={batchOpen}
                  onOpenChange={setBatchOpen}
                  placement={'bottom'}
                  arrow={{ pointAtCenter: true }}
                  content={
                    <YakitMenu
                      data={isCloud ? batchItems.filter(({ key }) => key !== 'ban') : batchItems}
                      selectedKeys={[]}
                      width={canSync ? 150 : 92}
                      onSelect={({ key }) => onMenuSelect(key)}
                    />
                  }
                  trigger="hover"
                  classNames={{ root: classNames(styles['popover-remove']) }}
                >
                  <YakitButton
                    type="outline2"
                    disabled={editDisabled || selectedRowKeys.length === 0}
                    className={classNames(styles['button-batch-remove'])}
                  >
                    {t('YakitButton.batchOperation')}
                    <ChevronDownOutlined size={16} />
                  </YakitButton>
                </YakitPopover>
                <YakitButton type="primary" disabled={editDisabled} onClick={() => onOpenOrCloseModal(true)}>
                  <div className={styles['button-add-rule']}>
                    <PlusOutlined size={16} />
                    {t('MITMRule.add_rule')}
                  </div>
                </YakitButton>
                {ruleUse === 'historyAnalysis' && (
                  <YakitButton
                    style={{ marginLeft: 8 }}
                    type="text2"
                    icon={<RefreshIcon />}
                    onClick={() => {
                      onRefreshCom && onRefreshCom()
                    }}
                  />
                )}
              </div>
            }
            renderKey="Id"
            data={tableData}
            rowSelection={rowSelection}
            pagination={pagination}
            loading={cloudBusy || (!isCloud && (localQuery.loading || localSearch.loading))}
            columns={columns}
            currentSelectItem={currentItem}
            onRowClick={onSetCurrentRow}
            onMoveRow={onMoveRow}
            enableDragSort={enableDrag && !editDisabled}
            enableDrag={enableDrag && !editDisabled}
            inMouseEnterTable={inMouseEnterTable}
            onMoveRowEnd={onMoveRowEnd}
            onChange={onTableChange}
          />
        </div>
      )
    }

    return (
      <>
        {ruleUse === 'mitm' ? (
          <YakitDrawer
            placement="bottom"
            closable={false}
            onClose={() => onClose()}
            open={drawerOpen}
            getContainer={getContainer}
            mask={false}
            height={drawerOpen ? heightDrawer : 0}
            rootClassName={classNames(styles['mitm-rule-drawer'])}
            styles={{ wrapper: { boxShadow: '0px -2px 4px rgba(133, 137, 158, 0.2)' } }}
            title={title()}
            extra={extra()}
          >
            {content()}
          </YakitDrawer>
        ) : (
          <>
            <div className={styles['header']}>
              <>{title()}</>
              {extra()}
            </div>
            {content()}
          </>
        )}
        {isCloud && cloudModalHolder}
        {canSync && syncSource.length > 0 && (
          <RuleSyncModal
            open={drawerOpen}
            download={isCloud}
            source={syncSource}
            target={isCloud ? localRules : cloudRules}
            loading={cloudBusy}
            onCancel={() => setSyncSource([])}
            onConfirm={sync.run}
          />
        )}
        {modalVisible && (
          <MITMRuleFromModal
            ruleUse={ruleUse}
            rules={rules}
            modalVisible={modalVisible}
            isEdit={isEdit}
            onClose={() => onOpenOrCloseModal(false)}
            onSave={onSaveRules}
            currentItem={currentItem}
          />
        )}
        <MITMRuleWhiteListModal
          visible={whiteListVisible}
          setVisible={setWhiteListVisible}
          value={whiteList}
          onOk={setWhiteList}
        />
      </>
    )
  }),
)
export default MITMRule

interface MITMRuleWhiteListModalProps {
  visible: boolean
  setVisible: (visible: boolean) => void
  value: string[]
  onOk: (value: string[]) => void
}

const MITMRuleWhiteListModal: React.FC<MITMRuleWhiteListModalProps> = React.memo((props) => {
  const { visible, setVisible, value, onOk } = props
  const { t } = useI18nNamespaces(['mitm'])
  const [currentWhiteList, setCurrentWhiteList] = useState<string[]>([])

  useEffect(() => {
    if (!visible) return
    setCurrentWhiteList(value)
  }, [value, visible])

  return (
    <YakitModal
      title={t('MITMRule.white_list_modal_title')}
      open={visible}
      onCancel={() => setVisible(false)}
      onOk={() => {
        onOk(currentWhiteList)
        setVisible(false)
      }}
    >
      <Form labelCol={{ span: 5 }} wrapperCol={{ span: 16 }}>
        <Form.Item label={t('MITMRule.white_list_label')} help={t('MITMRule.white_list_tip')}>
          <YakitSelect mode="tags" value={currentWhiteList} onChange={setCurrentWhiteList} />
        </Form.Item>
      </Form>
    </YakitModal>
  )
})

export const RuleExportAndImportButton: React.FC<RuleExportAndImportButtonProps> = React.forwardRef((props, ref) => {
  const { onOkImport, onBeforeNode, isUseDefRules, setIsUseDefRules, cloud, disabled } = props
  const { t } = useI18nNamespaces(['mitm'])
  const [exportVisible, setExportVisible] = useState<boolean>(false)
  const [importVisible, setImportVisible] = useState<boolean>(false)
  const onOk = useMemoizedFn(() => {
    if (onOkImport) onOkImport()
    setImportVisible(false)
  })
  useImperativeHandle(
    ref,
    () => ({
      // 减少父组件获取的DOM元素属性,只暴露给父组件需要用到的方法
      // 导入
      onSetImportVisible: (newVal) => {
        setImportVisible(newVal)
      },
      // 导出
      onSetExportVisible: (newVal) => {
        setExportVisible(newVal)
      },
    }),
    [],
  )
  useEffect(() => {
    if (setIsUseDefRules && !importVisible) setIsUseDefRules(false)
  }, [importVisible])
  return (
    <>
      {onBeforeNode}
      <YakitButton
        type="text"
        icon={<SaveOutlined size={16} />}
        disabled={disabled}
        onClick={() => setImportVisible(true)}
      >
        {t('RuleExportAndImportButton.import_configuration')}
      </YakitButton>
      <Divider type="vertical" style={{ margin: '0 4px' }} />
      <YakitButton
        type="text"
        icon={<ExportOutlined size={16} />}
        disabled={disabled}
        className={styles['button-export']}
        onClick={() => {
          setExportVisible(true)
        }}
      >
        {t('RuleExportAndImportButton.export_configuration')}
      </YakitButton>
      {exportVisible && (
        <MITMRuleExport visible={exportVisible} setVisible={setExportVisible} cloudRules={cloud?.rules} />
      )}
      {importVisible && (
        <MITMRuleImport
          visible={importVisible}
          setVisible={setImportVisible}
          onOk={onOk}
          cloud={cloud}
          disabled={disabled}
          isUseDefRules={isUseDefRules}
        />
      )}
    </>
  )
})

const YakitSwitchMemo = React.memo<YakitSwitchMemoProps>(
  (props) => {
    let node: ReactNode = (
      <div className={styles['table-result-text']} title={props.Result}>
        {props.Result}
      </div>
    )
    if (
      (props.ExtraHeaders && props.ExtraHeaders.length > 0) ||
      (props.ExtraCookies && props.ExtraCookies.length > 0)
    ) {
      node = (
        <div>
          {props.ExtraHeaders.length > 0 && (
            <YakitTag size="small" color="purple" disable={props.disabled}>
              HTTP Header: {props.ExtraHeaders.length}
            </YakitTag>
          )}
          {props.ExtraCookies.length > 0 && (
            <YakitTag size="small" color="success" disable={props.disabled}>
              HTTP Cookie: {props.ExtraCookies.length}
            </YakitTag>
          )}
        </div>
      )
    }
    return (
      <div className={styles['table-result']}>
        {node}
        <YakitProtoSwitch disabled={props.disabled} checked={props.checked} onChange={props.onChange} />
        {/* <YakitSwitch size='small' disabled={props.disabled} checked={props.checked} onChange={props.onChange} /> */}
      </div>
    )
  },
  (preProps, nextProps) => {
    // return true; 	不渲染
    // return false;	渲染
    if (preProps.checked !== nextProps.checked) {
      return false
    }
    if (preProps.disabled !== nextProps.disabled) {
      return false
    }
    if (preProps.Result !== nextProps.Result) {
      return false
    }
    if (JSON.stringify(preProps.ExtraCookies) !== JSON.stringify(nextProps.ExtraCookies)) {
      return false
    }
    if (JSON.stringify(preProps.ExtraHeaders) !== JSON.stringify(nextProps.ExtraHeaders)) {
      return false
    }
    return true
  },
)
