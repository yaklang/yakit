import { Divider, Form, Tooltip } from 'antd'
import { useLatest, useMemoizedFn } from 'ahooks'
import React, { useEffect, useMemo, useState } from 'react'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import type { ColumnsTypeProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import {
  AdjustmentsOutlined,
  BanOutlined,
  ExportOutlined,
  ImportOutlined,
  PencilAltOutlined,
  PlusOutlined,
  QuestionMarkCircleOutlined,
  TrashOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { XSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { RefreshIcon } from '@yakit-libs/yakit-ui-icons/oldicon'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import useAIGlobalConfig from '@/pages/ai-re-act/hooks/useAIGlobalConfig'
import { RegexTester } from '@/pages/mitm/MITMRule/RegexTester'
import { IRifyApplySyntaxFlowRuleUpdate } from '@/pages/mitm/MITMServerHijacking/MITMPluginLocalList'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { yakitNotify } from '@/utils/notification'
import { yakitCache, yakitDialog, yakitFileSystem } from '@/services/electronBridge'
import mitmStyles from '@/pages/mitm/MITMRule/MITMRule.module.scss'
import mitmFormStyles from '@/pages/mitm/MITMRule/MITMRuleFromModal.module.scss'
import styles from './AIBashGuardRules.module.scss'

type AIBashGuardRuleFields = Pick<AIBashGuardRuleRow, 'name' | 'pattern' | 'action' | 'match' | 'description'>

interface AIBashGuardRulesProps {
  onClose: () => void
  busyRef: React.MutableRefObject<boolean>
}

const executionGuideRows = [
  { verdict: 'executionDeny', cells: ['executionDeny', 'executionDeny', 'executionDeny'], tone: 'deny' },
  { verdict: 'actionAsk', cells: ['executionAskYolo', 'executionAskAI', 'executionAskManual'], tone: 'ask' },
  { verdict: 'actionWarn', cells: ['executionWarn', 'executionWarn', 'executionWarn'], tone: 'warn' },
  { verdict: 'executionAllow', cells: ['executionRun', 'executionRun', 'executionRun'], tone: 'allow' },
] as const

const AIBashGuardExecutionGuide = () => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [open, setOpen] = useState(false)
  const label = t('AIBashGuardRules.executionGuide')

  return (
    <YakitPopover
      trigger="click"
      placement="bottomLeft"
      open={open}
      onOpenChange={setOpen}
      destroyOnHidden
      content={
        <div className={styles['execution-guide']}>
          <table aria-label={label}>
            <thead>
              <tr>
                <th scope="col">{t('AIBashGuardRules.executionVerdict')}</th>
                <th scope="col">{t('AIReviewRuleOptions.yoloLabel')}</th>
                <th scope="col">{t('AIReviewRuleOptions.aiLabel')}</th>
                <th scope="col">{t('AIReviewRuleOptions.manualLabel')}</th>
              </tr>
            </thead>
            <tbody>
              {executionGuideRows.map(({ verdict, cells, tone }) => (
                <tr key={verdict} className={styles[tone]}>
                  <th scope="row">{t(`AIBashGuardRules.${verdict}`)}</th>
                  {cells.map((cell, index) => (
                    <td key={index}>{t(`AIBashGuardRules.${cell}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
    >
      <YakitButton
        type="text"
        size="small"
        icon={<QuestionMarkCircleOutlined size={14} />}
        aria-expanded={open}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            event.stopPropagation()
            setOpen(false)
          }
        }}
      >
        {label}
      </YakitButton>
    </YakitPopover>
  )
}

export const AIBashGuardRules: React.FC<AIBashGuardRulesProps> = React.memo(({ onClose, busyRef }) => {
  const { t, i18nRefresh } = useI18nNamespaces(['aiAgent', 'mitm', 'yakitUi'])
  const [globalState, globalEvents] = useAIGlobalConfig({ isShowLoading: false })
  const [form] = Form.useForm<AIBashGuardRuleFields>()
  const [rows, setRows] = useState<AIBashGuardRuleRow[]>([])
  const rowsRef = useLatest(rows)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [savingGlobalConfig, setSavingGlobalConfig] = useState(false)
  const [ruleModalVisible, setRuleModalVisible] = useState(false)
  const [regexVisible, setRegexVisible] = useState(false)
  const [ruleUpdateVisible, setRuleUpdateVisible] = useState(false)
  const [editingUid, setEditingUid] = useState<string>()
  const [operation, setOperation] = useState<'rule' | 'save' | 'import'>()
  const busy = !!operation

  const startOperation = (name: 'rule' | 'save' | 'import') => {
    if (busyRef.current) return false
    busyRef.current = true
    setOperation(name)
    return true
  }

  const finishOperation = () => {
    busyRef.current = false
    setOperation(undefined)
  }

  const actionOptions = useMemo(
    () => [
      { label: t('AIBashGuardRules.actionDeny'), value: 'deny' },
      { label: t('AIBashGuardRules.actionAsk'), value: 'ask' },
      { label: t('AIBashGuardRules.actionWarn'), value: 'warn' },
    ],
    [t, i18nRefresh],
  )

  const matchOptions = useMemo(
    () => [
      { label: t('FileTreeSearch.regexp'), value: 'regex' },
      { label: t('AIBashGuardRules.matchExact'), value: 'exact' },
      { label: t('AIBashGuardRules.matchPrefix'), value: 'prefix' },
      { label: t('AIBashGuardRules.matchSuffix'), value: 'suffix' },
    ],
    [t, i18nRefresh],
  )

  const errorMessage = (error: AIBashGuardRuleValidationError) => {
    switch (error.code) {
      case 'patternRequired':
        return t('AIBashGuardRules.errorPatternRequired')
      case 'patternSyntax':
        return t('AIBashGuardRules.errorPatternSyntax', { error: error.message })
      case 'patternDuplicate':
        return t('AIBashGuardRules.errorPatternDuplicate', { pattern: error.pattern })
    }
  }

  useEffect(() => {
    let cancelled = false
    readRulesFromEngine().then(({ rows: loaded, error }) => {
      if (cancelled) return
      setRows(loaded)
      setLoadError(!!error)
      if (error) {
        const detail = error.startsWith('invalidRule:')
          ? t('AIBashGuardRules.invalidRule', { index: error.split(':')[1] })
          : error
        yakitNotify('error', t('AIBashGuardRules.loadFailed', { error: detail }))
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [t])

  const onOpenRuleModal = useMemoizedFn((row?: AIBashGuardRuleRow) => {
    if (busyRef.current) return
    setEditingUid(row?.uid)
    setRegexVisible(false)
    form.resetFields()
    form.setFieldsValue(
      row
        ? {
            name: row.name,
            pattern: row.pattern,
            match: row.match,
            action: row.action,
            description: row.description,
          }
        : { name: '', pattern: '', match: 'regex', action: 'deny', description: '' },
    )
    setRuleModalVisible(true)
  })

  const onSaveRule = useMemoizedFn(async () => {
    if (!startOperation('rule')) return
    try {
      let values: AIBashGuardRuleFields
      try {
        values = await form.validateFields()
      } catch {
        return
      }
      const currentRow = rows.find((row) => row.uid === editingUid)
      const nextRow = currentRow ? { ...currentRow, ...values } : createRuleRow({ ...values, id: getNextRuleId(rows) })
      const nextRows = currentRow ? rows.map((row) => (row.uid === editingUid ? nextRow : row)) : [...rows, nextRow]
      const [validationError] = await validateRuleRows(nextRows, nextRow.uid)
      if (validationError) {
        form.setFields([{ name: 'pattern', errors: [errorMessage(validationError)] }])
        return
      }
      setRows(nextRows)
      setRuleModalVisible(false)
    } catch (error) {
      yakitNotify('error', t('AIBashGuardRules.saveFailed', { error: `${error}` }))
    } finally {
      finishOperation()
    }
  })

  const onRemoveRule = useMemoizedFn((uid: string) => {
    if (busyRef.current) return
    setRows((currentRows) => currentRows.filter((row) => row.uid !== uid))
  })

  const onToggleRule = useMemoizedFn((uid: string) => {
    if (busyRef.current) return
    setRows((currentRows) => currentRows.map((row) => (row.uid === uid ? { ...row, disabled: !row.disabled } : row)))
  })

  const onSave = useMemoizedFn(async () => {
    if (loadError || !startOperation('save')) return
    try {
      const errors = await validateRuleRows(rows)
      if (errors.length > 0) {
        yakitNotify('error', t('AIBashGuardRules.errorFixRows', { count: errors.length }))
        return
      }
      await writeRulesToEngine(rows)
      yakitNotify('success', t('AIBashGuardRules.saveSuccess', { count: rows.filter((row) => !row.disabled).length }))
    } catch (error) {
      yakitNotify('error', t('AIBashGuardRules.saveFailed', { error: `${error}` }))
      return
    } finally {
      finishOperation()
    }
    onClose()
  })

  const onBuiltinRulesChange = useMemoizedFn(async (disabled: boolean) => {
    setSavingGlobalConfig(true)
    try {
      await globalEvents.setAIGlobalConfig({ DisableBuiltinSyntaxFlowRules: disabled })
    } catch (error) {
      yakitNotify('error', t('AIBashGuardRules.globalSaveFailed', { error: `${error}` }))
    } finally {
      setSavingGlobalConfig(false)
    }
  })

  const onImport = useMemoizedFn(async () => {
    if (!startOperation('import')) return
    try {
      const { canceled, filePaths } = await handleOpenFileSystemDialog({
        title: t('RuleExportAndImportButton.import_configuration'),
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (canceled) return
      if (!filePaths.length) throw new Error(t('YakitFormDragger.selectFile'))
      const content = await yakitFileSystem.fetchFileContent(filePaths[0])
      const { rows: importedRows, error } = parseImportedRules(content)
      if (error) {
        const [, index, field] = error.split(':')
        yakitNotify(
          'error',
          error.startsWith('invalidRule:')
            ? t('AIBashGuardRules.invalidRule', { index })
            : error.startsWith('invalidField:')
              ? t('AIBashGuardRules.invalidRuleField', { index, field })
              : t('AIBashGuardRules.importFailed', { error }),
        )
        return
      }
      const currentRows = rowsRef.current
      const nextId = getNextRuleId(currentRows)
      const nextRows = [...currentRows, ...importedRows.map((row, index) => ({ ...row, id: nextId + index }))]
      const errors = await validateRuleRows(nextRows)
      if (errors.length > 0) {
        yakitNotify('error', errorMessage(errors[0]))
        return
      }
      setRows(nextRows)
      yakitNotify('success', t('AIBashGuardRules.importSuccess', { count: importedRows.length }))
    } catch (error) {
      yakitNotify('error', t('AIBashGuardRules.importFailed', { error: `${error}` }))
    } finally {
      finishOperation()
    }
  })

  const onExport = useMemoizedFn(async () => {
    if (loadError || busyRef.current) return
    try {
      const { canceled, filePath } = await yakitDialog.showSaveDialog('ai-bash-guard-rules.json')
      if (canceled) return
      if (!filePath) throw new Error(t('YakitFormDragger.selectFile'))
      await yakitDialog.writeFile({ route: filePath, data: JSON.stringify(rowsToStoredRules(rows), null, 2) })
      yakitNotify('success', t('YakitNotification.downloadFinished'))
    } catch (error) {
      yakitNotify('error', `${t('YakitNotification.downloadFailedNoError')}: ${error}`)
    }
  })

  const columns = useMemo<ColumnsTypeProps[]>(
    () => [
      {
        title: t('AIBashGuardRules.ruleId'),
        dataKey: 'id',
        width: 60,
      },
      {
        title: t('MITMRule.rule_name'),
        dataKey: 'name',
        width: 140,
        render: (value: string) => value || '-',
      },
      {
        title: t('MITMRule.rule_content'),
        dataKey: 'pattern',
        width: 220,
      },
      {
        title: t('AIBashGuardRules.ruleMatch'),
        dataKey: 'match',
        width: 110,
        render: (value: AIBashGuardMatch) => matchOptions.find((option) => option.value === value)?.label,
      },
      {
        title: t('AIBashGuardRules.ruleAction'),
        dataKey: 'action',
        width: 90,
        render: (value: AIBashGuardAction) => actionOptions.find((option) => option.value === value)?.label,
      },
      {
        title: t('AIBashGuardRules.ruleDescription'),
        dataKey: 'description',
        render: (value: string) =>
          value ? (
            <Tooltip title={value} styles={{ root: { maxWidth: 480 } }}>
              <span className={styles['description-cell']}>{value}</span>
            </Tooltip>
          ) : (
            '-'
          ),
      },
      {
        title: t('YakitTable.action'),
        dataKey: 'operations',
        width: 128,
        align: 'center',
        render: (_: unknown, row: AIBashGuardRuleRow) => (
          <div className={mitmStyles['table-action-icon']}>
            <YakitPopconfirm
              placement="bottomRight"
              title={t('AIBashGuardRules.removeConfirm', {
                index: row.id,
                pattern: row.pattern,
              })}
              onConfirm={() => onRemoveRule(row.uid)}
            >
              <TrashOutlined
                size={16}
                className={mitmStyles['icon-trash']}
                onClick={(event) => event.stopPropagation()}
              />
            </YakitPopconfirm>
            <PencilAltOutlined
              size={16}
              className={mitmStyles['action-icon']}
              onClick={(event) => {
                event.stopPropagation()
                onOpenRuleModal(row)
              }}
            />
            <BanOutlined
              size={16}
              className={`${mitmStyles['action-icon']} ${row.disabled ? mitmStyles['action-icon-ban-disabled'] : ''}`}
              aria-label={t(row.disabled ? 'AIBashGuardRules.enableRule' : 'AIBashGuardRules.disableRule')}
              onClick={(event) => {
                event.stopPropagation()
                onToggleRule(row.uid)
              }}
            />
          </div>
        ),
      },
    ],
    [onOpenRuleModal, onRemoveRule, onToggleRule, t, i18nRefresh, matchOptions, actionOptions],
  )

  const globalConfigDisabled =
    globalState.queryLoading || globalState.updateLoading || !globalState.aiGlobalConfigRef.current
  const builtinRulesDisabled = globalState.aiGlobalConfig.DisableBuiltinSyntaxFlowRules ?? false

  return (
    <div className={styles['ai-bash-guard-rules']}>
      <div className={`${mitmStyles.header} ${styles['drawer-header']}`}>
        <div className={styles['drawer-title']}>
          <div className={mitmStyles['heard-title']}>{t('AIBashGuardRules.tableTitle')}</div>
          <AIBashGuardExecutionGuide />
        </div>
        <div className={mitmStyles['heard-right-operation']}>
          <YakitButton
            type="text"
            icon={<RefreshIcon />}
            disabled={loading || loadError || busy}
            onClick={() => !busyRef.current && setRuleUpdateVisible(true)}
          >
            {t('AIBashGuardRules.updateBuiltinRules')}
          </YakitButton>
          <div className={mitmStyles['heard-right-operation-disableTrafficGuard']}>
            <label>
              {t('AIBashGuardRules.disableBuiltinRules')}
              <Tooltip destroyOnHidden title={t('AIBashGuardRules.disableBuiltinRulesTip')} placement="top">
                <QuestionMarkCircleOutlined color="currentColor" />
              </Tooltip>
              <YakitSwitch
                checked={builtinRulesDisabled}
                disabled={globalConfigDisabled || savingGlobalConfig}
                onChange={onBuiltinRulesChange}
                size="middle"
              />
            </label>
          </div>
          <YakitButton
            type="text"
            icon={<ImportOutlined color="currentColor" />}
            disabled={loading || loadError || busy}
            loading={operation === 'import'}
            onClick={onImport}
          >
            {t('AIBashGuardRules.importRules')}
          </YakitButton>
          <YakitButton
            type="text"
            icon={<ExportOutlined color="currentColor" />}
            disabled={loading || loadError || busy}
            onClick={onExport}
          >
            {t('AIBashGuardRules.exportRules')}
          </YakitButton>
          <Divider type="vertical" className={mitmStyles['heard-right-operation_divider']} />
          <YakitButton
            type="outline2"
            icon={<PlusOutlined size={16} />}
            onClick={() => onOpenRuleModal()}
            disabled={loading || loadError || busy}
          >
            {t('MITMRule.add_rule')}
          </YakitButton>
          <YakitButton
            type="primary"
            onClick={onSave}
            loading={operation === 'save'}
            disabled={loading || loadError || busy}
          >
            {t('YakitButton.save')}
          </YakitButton>
          <div onClick={onClose} className={mitmStyles['icon-remove']} title={t('YakitButton.close')}>
            <XSolid size={12} />
          </div>
        </div>
      </div>

      <div
        className={mitmStyles['mitm-rule-table']}
        style={{
          height: 'auto',
          flex: 1,
          minHeight: 0,
          position: 'relative',
          pointerEvents: busy ? 'none' : undefined,
        }}
      >
        <TableVirtualResize<AIBashGuardRuleRow>
          key={i18nRefresh}
          containerClassName={styles['table']}
          renderKey="uid"
          data={rows}
          columns={columns}
          loading={loading}
          isRefresh={false}
          isShowTotal={false}
          isShowTitle={false}
        />
        {rows.length === 0 && !loading && !loadError ? (
          <div className={styles['empty']}>{t('AIBashGuardRules.empty')}</div>
        ) : null}
      </div>

      <YakitModal
        title={editingUid ? t('AIBashGuardRules.editRule') : t('MITMRule.add_rule')}
        open={ruleModalVisible}
        onCancel={() => !busyRef.current && setRuleModalVisible(false)}
        onOk={onSaveRule}
        confirmLoading={operation === 'rule'}
        cancelButtonProps={{ disabled: busy }}
        closable={!busy}
        maskClosable={!busy}
        keyboard={!busy}
        cancelText={t('YakitButton.cancel')}
        okText={editingUid ? t('YakitButton.save') : t('AIBashGuardRules.addRule')}
        width={750}
        bodyStyle={{ padding: 0 }}
      >
        <Form
          form={form}
          disabled={busy}
          labelCol={{ span: 5 }}
          wrapperCol={{ span: 16 }}
          className={mitmFormStyles['modal-from']}
        >
          <Form.Item label={t('MITMRule.rule_name')} name="name">
            <YakitInput placeholder={t('AIBashGuardRules.namePlaceholder')} />
          </Form.Item>
          <Form.Item
            label={t('MITMRule.rule_content')}
            name="pattern"
            rules={[{ required: true, message: t('AIBashGuardRules.errorPatternRequired') }]}
          >
            <YakitInput
              placeholder={t('RuleContent.use_right_tool_generate_regex')}
              spellCheck={false}
              addonAfter={
                <AdjustmentsOutlined
                  size={16}
                  className={mitmFormStyles['icon-adjustments']}
                  onClick={() => !busyRef.current && setRegexVisible(true)}
                />
              }
            />
          </Form.Item>
          <Form.Item label={t('AIBashGuardRules.ruleMatch')} name="match">
            <YakitSelect>
              {matchOptions.map((option) => (
                <YakitSelect.Option key={option.value} value={option.value}>
                  {option.label}
                </YakitSelect.Option>
              ))}
            </YakitSelect>
          </Form.Item>
          <Form.Item label={t('AIBashGuardRules.ruleAction')} name="action">
            <YakitSelect>
              {actionOptions.map((option) => (
                <YakitSelect.Option key={option.value} value={option.value}>
                  {option.label}
                </YakitSelect.Option>
              ))}
            </YakitSelect>
          </Form.Item>
          <Form.Item label={t('AIBashGuardRules.ruleDescription')} name="description">
            <YakitInput.TextArea rows={3} placeholder={t('AIBashGuardRules.descriptionPlaceholder')} />
          </Form.Item>
        </Form>
      </YakitModal>

      <YakitModal
        title={t('RuleContent.auto_extract_regex')}
        subTitle={t('RuleContent.select_in_editor_generate_regex')}
        open={regexVisible}
        onCancel={() => setRegexVisible(false)}
        width={840}
        footer={null}
        bodyStyle={{ padding: 0 }}
      >
        <RegexTester
          onSave={(pattern) => {
            if (!busyRef.current) form.setFieldValue('pattern', pattern)
          }}
          rule={form.getFieldValue('pattern') || ''}
        />
      </YakitModal>

      {ruleUpdateVisible && (
        <IRifyApplySyntaxFlowRuleUpdate
          title={t('AIBashGuardRules.rulesUpdating')}
          visible={ruleUpdateVisible}
          setVisible={setRuleUpdateVisible}
          wrapperClassName={styles['rule-update-hint']}
        />
      )}
    </div>
  )
})

export const AI_BASH_GUARD_REGEX_RULES_KEY = 'ai-bash-guard-regex-rules'

export type AIBashGuardAction = 'deny' | 'ask' | 'warn'
export type AIBashGuardMatch = 'regex' | 'exact' | 'prefix' | 'suffix'

export interface AIBashGuardRuleRow {
  uid: string
  id: number
  name: string
  pattern: string
  action: AIBashGuardAction
  match: AIBashGuardMatch
  description: string
  disabled: boolean
}

interface AIBashGuardStoredRule {
  name?: string
  pattern: string
  action: AIBashGuardAction
  match: AIBashGuardMatch
  description?: string
  disabled: boolean
}

type AIBashGuardRuleValidationError =
  | { code: 'patternRequired'; uid: string }
  | { code: 'patternSyntax'; uid: string; message: string }
  | { code: 'patternDuplicate'; uid: string; pattern: string }

let uidSeed = 0

export const createRuleRow = (row?: Partial<Omit<AIBashGuardRuleRow, 'uid'>>): AIBashGuardRuleRow => ({
  uid: `ai-bash-guard-rule-${Date.now()}-${uidSeed++}`,
  id: row?.id ?? 0,
  name: row?.name ?? '',
  pattern: row?.pattern ?? '',
  action: row?.action ?? 'deny',
  match: row?.match ?? 'regex',
  description: row?.description ?? '',
  disabled: row?.disabled ?? false,
})

const getNextRuleId = (rows: AIBashGuardRuleRow[]) => Math.max(0, ...rows.map((row) => row.id)) + 1

const parseAction = (value: unknown): AIBashGuardAction | undefined => {
  if (value === undefined) return 'deny'
  if (typeof value !== 'string') return undefined
  const text = value.trim().toLowerCase()
  if (text === 'deny') return 'deny'
  if (text === 'ask' || text === 'confirm') return 'ask'
  if (text === 'warn' || text === 'warning') return 'warn'
  return undefined
}

const parseMatch = (value: unknown): AIBashGuardMatch | undefined => {
  if (value === undefined) return 'regex'
  if (typeof value !== 'string') return undefined
  const text = value.trim().toLowerCase()
  if (text === 'regex' || text === 'exact' || text === 'prefix' || text === 'suffix') return text
  return undefined
}

const parseRules = (raw: string, strict: boolean): { rules: AIBashGuardStoredRule[]; error?: string } => {
  const text = raw.trim()
  if (!text) return { rules: [] }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { rules: [], error: `${error}` }
  }
  if (!Array.isArray(data)) return { rules: [], error: 'rootMustBeArray' }

  const rules: AIBashGuardStoredRule[] = []
  for (const [index, item] of data.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { rules: [], error: `invalidRule:${index + 1}` }
    }
    const record = item as Record<string, unknown>
    const pattern = typeof record.pattern === 'string' ? record.pattern : ''
    if (!pattern.trim()) return { rules: [], error: `invalidRule:${index + 1}` }
    const action = parseAction(record.action)
    if (strict && !action) return { rules: [], error: `invalidField:${index + 1}:action` }
    const match = parseMatch(record.match)
    if (strict && !match) return { rules: [], error: `invalidField:${index + 1}:match` }
    const name = typeof record.name === 'string' ? record.name : ''
    const description = typeof record.description === 'string' ? record.description : ''
    rules.push({
      pattern,
      action: action ?? 'deny',
      match: match ?? 'regex',
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
      // 引擎只有在 disabled 显式为 true 时才停用规则，缺省视为启用。
      disabled: record.disabled === true,
    })
  }
  return { rules }
}

export const parseStoredRules = (raw: string): { rules: AIBashGuardStoredRule[]; error?: string } =>
  parseRules(raw, false)

export const parseImportedRules = (raw: string): { rows: AIBashGuardRuleRow[]; error?: string } => {
  const { rules, error } = parseRules(raw, true)
  return { rows: rules.map((rule) => createRuleRow(rule)), ...(error ? { error } : {}) }
}

export const rowsToStoredRules = (rows: AIBashGuardRuleRow[]): AIBashGuardStoredRule[] =>
  rows.map((row) => {
    const name = row.name.trim()
    const description = row.description.trim()
    return {
      pattern: row.pattern.trim(),
      action: row.action,
      match: row.match,
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
      disabled: row.disabled,
    }
  })

const REGEX_VALIDATION_SCRIPT = `handle = func(input) {
  result = []
  for pattern in json.loads(input) {
    _, err = re.Compile(pattern)
    if err != nil {
      result = append(result, string(err))
    } else {
      result = append(result, "")
    }
  }
  return string(json.Marshal(result)~)
}`

const rulePatternKey = (row: AIBashGuardRuleRow) => `${row.match}\u0000${row.pattern.trim()}`

export const validateRuleRows = async (
  rows: AIBashGuardRuleRow[],
  uid?: string,
): Promise<AIBashGuardRuleValidationError[]> => {
  const rowsToValidate = uid === undefined ? rows : rows.filter((row) => row.uid === uid)
  const regexRows = rowsToValidate.filter((row) => row.match === 'regex' && row.pattern.trim())
  let syntaxErrors: string[] = []
  if (regexRows.length) {
    let timeout: ReturnType<typeof setTimeout>
    const response: { Result: string } = await Promise.race([
      window.require('electron').ipcRenderer.invoke('NewCodec', {
        Text: JSON.stringify(regexRows.map((row) => row.pattern.trim())),
        WorkFlow: [
          { CodecType: 'CustomCodecPlugin', Params: [{ Key: 'pluginContent', Value: REGEX_VALIDATION_SCRIPT }] },
        ],
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Regex validation timed out')), 20000)
      }),
    ]).finally(() => clearTimeout(timeout))
    const result: unknown = JSON.parse(response.Result)
    if (
      !Array.isArray(result) ||
      result.length !== regexRows.length ||
      result.some((item) => typeof item !== 'string')
    ) {
      throw new Error('Invalid regex validation response')
    }
    syntaxErrors = result
  }
  const errors: AIBashGuardRuleValidationError[] = []
  const seen = new Set(uid === undefined ? [] : rows.filter((row) => row.uid !== uid).map(rulePatternKey))
  let regexIndex = 0
  rowsToValidate.forEach((row) => {
    const pattern = row.pattern.trim()
    if (!pattern) {
      errors.push({ code: 'patternRequired', uid: row.uid })
      return
    }
    if (row.match === 'regex') {
      const message = syntaxErrors[regexIndex++]
      if (message) {
        errors.push({ code: 'patternSyntax', uid: row.uid, message })
        return
      }
    }
    const duplicateKey = rulePatternKey(row)
    if (seen.has(duplicateKey)) {
      errors.push({ code: 'patternDuplicate', uid: row.uid, pattern })
      return
    }
    seen.add(duplicateKey)
  })
  return errors
}

export const readRulesFromEngine = async (): Promise<{ rows: AIBashGuardRuleRow[]; error?: string }> => {
  try {
    const raw = await yakitCache.getRemoteKey(AI_BASH_GUARD_REGEX_RULES_KEY)
    if (typeof raw !== 'string') throw new Error('Invalid stored rules value')
    const parsed = parseStoredRules(raw)
    if (parsed.error) return { rows: [], error: parsed.error }
    return { rows: parsed.rules.map((rule, index) => createRuleRow({ ...rule, id: index + 1 })) }
  } catch (error) {
    return { rows: [], error: `${error}` }
  }
}

export const writeRulesToEngine = async (rows: AIBashGuardRuleRow[]): Promise<void> => {
  await yakitCache.setRemoteKey(AI_BASH_GUARD_REGEX_RULES_KEY, JSON.stringify(rowsToStoredRules(rows)))
}
