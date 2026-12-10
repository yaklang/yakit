import type React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ColumnsTypeProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { yakitNotify } from '@/utils/notification'
import type * as ElectronBridge from '@/services/electronBridge'
import {
  AI_BASH_GUARD_REGEX_RULES_KEY,
  AIBashGuardRules,
  createRuleRow,
  parseImportedRules,
  parseStoredRules,
  rowsToStoredRules,
  validateRuleRows,
  type AIBashGuardRuleRow,
} from '../AIBashGuardRules'
import { openAIBashGuardRulesDrawer } from '../openAIBashGuardRulesDrawer'

const mocks = vi.hoisted(() => ({
  config: { DisableBuiltinSyntaxFlowRules: false, DisableCommandSecurityRules: false },
  save: vi.fn(),
  getRemoteKey: vi.fn(),
  setRemoteKey: vi.fn(),
  fetchFileContent: vi.fn(),
  showSaveDialog: vi.fn(),
  writeFile: vi.fn(),
  runFlow: vi.fn(),
  translate: vi.fn((key: string, _options?: Record<string, unknown>) => key),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: mocks.translate }) }))
vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: () => [
    {
      aiGlobalConfig: mocks.config,
      aiGlobalConfigRef: { current: mocks.config },
      queryLoading: false,
      updateLoading: false,
    },
    { setAIGlobalConfig: mocks.save },
  ],
}))
vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: ({ data, columns }: { data: AIBashGuardRuleRow[]; columns: ColumnsTypeProps[] }) => (
    <div>
      {data.map((row) => (
        <div key={row.uid} data-testid={`row-${row.id}`}>
          <span>{row.pattern}</span>
          <div data-testid={`operations-${row.id}`}>
            {columns.find((column) => column.dataKey === 'operations')?.render?.(undefined, row, 0)}
          </div>
        </div>
      ))}
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: ({
    open,
    onOk,
    okText,
    children,
  }: {
    open: boolean
    onOk?: () => void
    okText?: string
    children?: React.ReactNode
  }) =>
    open ? (
      <div data-testid="rule-modal">
        {children}
        {onOk && <button onClick={onOk}>{okText}</button>}
      </div>
    ) : null,
}))
vi.mock('@/components/yakitUI/YakitPopconfirm/YakitPopconfirm', () => ({
  YakitPopconfirm: ({ children, onConfirm }: { children: React.ReactNode; onConfirm: () => void }) => (
    <span>
      {children}
      <button onClick={onConfirm}>confirm</button>
    </span>
  ),
}))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => ({
  YakitSelect: Object.assign(({ children }: { children?: React.ReactNode }) => <div>{children}</div>, {
    Option: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  }),
}))
vi.mock('@/components/yakitUI/YakitInput/YakitInput', () => ({
  YakitInput: Object.assign(
    ({
      addonAfter: _addonAfter,
      ...props
    }: React.InputHTMLAttributes<HTMLInputElement> & { addonAfter?: React.ReactNode }) => <input {...props} />,
    { TextArea: (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} /> },
  ),
}))
vi.mock('@/pages/mitm/MITMRule/RegexTester', () => ({ RegexTester: () => null }))
vi.mock('../AIBashGuardRules.module.scss', () => ({ default: new Proxy({}, { get: (_target, key) => String(key) }) }))
vi.mock('@/pages/mitm/MITMServerHijacking/MITMPluginLocalList', () => ({
  IRifyApplySyntaxFlowRuleUpdate: ({
    visible,
    title,
    wrapperClassName,
  }: {
    visible: boolean
    title?: string
    wrapperClassName?: string
  }) =>
    visible ? (
      <div data-testid="rule-update-hint" data-wrapper-class={wrapperClassName}>
        {title}
      </div>
    ) : null,
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: vi.fn() }))
vi.mock('@/services/electronBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof ElectronBridge>()),
  yakitCache: { getRemoteKey: mocks.getRemoteKey, setRemoteKey: mocks.setRemoteKey },
  yakitFileSystem: { fetchFileContent: mocks.fetchFileContent },
  yakitDialog: { showSaveDialog: mocks.showSaveDialog, writeFile: mocks.writeFile },
}))

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

const renderRules = (onClose: () => void = () => undefined) =>
  render(<AIBashGuardRules onClose={onClose} busyRef={{ current: false }} />)
const waitSaveEnabled = () =>
  waitFor(() => expect(screen.getByRole('button', { name: 'YakitButton.save' })).toBeEnabled())

beforeEach(() => {
  const { ipcRenderer } = window.require('electron')
  vi.spyOn(window, 'require').mockReturnValue({ ipcRenderer: { ...ipcRenderer, invoke: mocks.runFlow } })
  mocks.runFlow.mockReset().mockImplementation((_channel: string, { Text }: { Text: string }) => {
    const patterns: string[] = JSON.parse(Text)
    return Promise.resolve({
      Result: JSON.stringify(
        patterns.map((pattern) => (['[', '(?=secret)', 'cat \\1', 'a{1001}'].includes(pattern) ? 'invalid' : '')),
      ),
    })
  })
})

afterEach(() => vi.restoreAllMocks())

describe('AIBashGuardRules built-in rules switch', () => {
  beforeEach(() => {
    mocks.config.DisableBuiltinSyntaxFlowRules = false
    mocks.config.DisableCommandSecurityRules = false
    mocks.save.mockReset().mockResolvedValue(undefined)
    mocks.getRemoteKey.mockReset().mockResolvedValue('')
  })

  afterEach(cleanup)

  it.each([false, true])('shows and saves the disabled value %s', async (disabled) => {
    mocks.config.DisableBuiltinSyntaxFlowRules = disabled
    renderRules()

    await screen.findByText('AIBashGuardRules.empty')
    const toggle = screen.getByRole('switch')
    expect(toggle.getAttribute('aria-checked')).toBe(String(disabled))
    fireEvent.click(toggle)
    await waitFor(() => {
      expect(mocks.save).toHaveBeenCalledWith({ DisableBuiltinSyntaxFlowRules: !disabled })
    })
  })

  it('stays editable while the master switch is off', async () => {
    mocks.config.DisableCommandSecurityRules = true
    renderRules()

    await screen.findByText('AIBashGuardRules.empty')
    const toggle = screen.getByRole('switch')
    expect(toggle.hasAttribute('disabled')).toBe(false)
    fireEvent.click(toggle)
    await waitFor(() => {
      expect(mocks.save).toHaveBeenCalledWith({ DisableBuiltinSyntaxFlowRules: true })
    })
  })

  it('opens the built-in rules update progress hint', async () => {
    renderRules()

    await screen.findByText('AIBashGuardRules.empty')
    expect(screen.queryByTestId('rule-update-hint')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.updateBuiltinRules' }))
    const hint = await screen.findByTestId('rule-update-hint')
    expect(hint.getAttribute('data-wrapper-class')).toBeTruthy()
    expect(hint).toHaveTextContent('AIBashGuardRules.rulesUpdating')
  })
})

describe('AIBashGuardRules 规则读写与导入导出', () => {
  beforeEach(() => {
    mocks.config.DisableBuiltinSyntaxFlowRules = false
    mocks.config.DisableCommandSecurityRules = false
    mocks.save.mockReset().mockResolvedValue(undefined)
    mocks.getRemoteKey.mockReset().mockResolvedValue('')
    mocks.setRemoteKey.mockReset().mockResolvedValue(undefined)
    mocks.fetchFileContent.mockReset()
    mocks.showSaveDialog.mockReset()
    mocks.writeFile.mockReset().mockResolvedValue(undefined)
    vi.mocked(yakitNotify).mockClear()
    vi.mocked(handleOpenFileSystemDialog).mockReset()
    mocks.translate.mockClear()
  })

  afterEach(cleanup)

  it('加载引擎规则后保存会写回同一条规则并关闭抽屉', async () => {
    const stored = [{ pattern: 'rm -rf', action: 'deny', match: 'exact', disabled: false }]
    mocks.getRemoteKey.mockResolvedValue(JSON.stringify(stored))
    const onClose = vi.fn()
    renderRules(onClose)
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.setRemoteKey).toHaveBeenCalledWith(AI_BASH_GUARD_REGEX_RULES_KEY, JSON.stringify(stored)),
    )
    expect(yakitNotify).toHaveBeenCalledWith('success', 'AIBashGuardRules.saveSuccess')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('保存失败时提示错误且不关闭抽屉', async () => {
    mocks.setRemoteKey.mockRejectedValue(new Error('write-failed'))
    const onClose = vi.fn()
    renderRules(onClose)
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.saveFailed'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('规则保存期间右上角、遮罩和 Esc 共用关闭限制', async () => {
    let finishSave!: () => void
    mocks.setRemoteKey.mockReturnValueOnce(new Promise<void>((resolve) => (finishSave = resolve)))
    await act(async () => openAIBashGuardRulesDrawer())
    await waitSaveEnabled()
    const dialog = screen.getByRole('dialog')
    const save = within(dialog).getByRole('button', { name: 'YakitButton.save' })
    fireEvent.click(save)
    await waitFor(() => expect(mocks.setRemoteKey).toHaveBeenCalledOnce())

    fireEvent.click(within(dialog).getByTitle('YakitButton.close'))
    fireEvent.click(document.querySelector('.ant-drawer-mask')!)
    fireEvent.keyDown(dialog, { key: 'Escape', keyCode: 27 })
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(save).toBeDisabled()

    await act(async () => finishSave())
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
  })

  it('读取规则失败时提示并禁用保存入口', async () => {
    mocks.getRemoteKey.mockRejectedValue(new Error('read-failed'))
    renderRules()

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.loadFailed'))
    expect(screen.getByRole('button', { name: 'YakitButton.save' })).toBeDisabled()
    expect(screen.queryByText('AIBashGuardRules.empty')).not.toBeInTheDocument()
  })

  it('已存规则包含异常条目时提示序号并阻止覆盖', async () => {
    const raw = JSON.stringify([{ pattern: 'rm' }, { name: 'missing pattern' }])
    mocks.getRemoteKey.mockResolvedValue(raw)
    renderRules()

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.loadFailed'))
    expect(mocks.translate).toHaveBeenCalledWith('AIBashGuardRules.invalidRule', { index: '2' })
    expect(mocks.translate).toHaveBeenCalledWith('AIBashGuardRules.loadFailed', {
      error: 'AIBashGuardRules.invalidRule',
    })
    const save = screen.getByRole('button', { name: 'YakitButton.save' })
    expect(save).toBeDisabled()
    const exportButton = screen.getByRole('button', { name: 'AIBashGuardRules.exportRules' })
    expect(exportButton).toBeDisabled()
    expect(screen.getByRole('button', { name: 'MITMRule.add_rule' })).toBeDisabled()
    fireEvent.click(save)
    fireEvent.click(exportButton)
    expect(mocks.setRemoteKey).not.toHaveBeenCalled()
    expect(mocks.showSaveDialog).not.toHaveBeenCalled()
    expect(mocks.writeFile).not.toHaveBeenCalled()
    expect(yakitNotify).not.toHaveBeenCalledWith('success', 'YakitNotification.downloadFinished')
    expect(screen.queryByText('AIBashGuardRules.empty')).not.toBeInTheDocument()
  })

  it('读取到非字符串配置时阻止保存', async () => {
    mocks.getRemoteKey.mockResolvedValue({ invalid: true })
    renderRules()

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.loadFailed'))
    expect(screen.getByRole('button', { name: 'YakitButton.save' })).toBeDisabled()
    expect(mocks.setRemoteKey).not.toHaveBeenCalled()
  })

  it('导入配置后追加规则并可保存', async () => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue(JSON.stringify([{ pattern: 'shutdown', action: 'ask', match: 'prefix' }]))
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('success', 'AIBashGuardRules.importSuccess'))
    await waitFor(() => expect(screen.queryByText('AIBashGuardRules.empty')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.setRemoteKey).toHaveBeenCalledWith(
        AI_BASH_GUARD_REGEX_RULES_KEY,
        JSON.stringify([{ pattern: 'shutdown', action: 'ask', match: 'prefix', disabled: false }]),
      ),
    )
  })

  it('导入非法 JSON 时提示失败', async () => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue('not-json')
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.importFailed'))
    expect(mocks.setRemoteKey).not.toHaveBeenCalled()
  })

  it('导入缺少规则内容时提示第几条无效', async () => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue(JSON.stringify([{ pattern: '' }]))
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.invalidRule'))
  })

  it.each([
    {
      name: '未知命中操作 warningg',
      rules: [{ pattern: 'rm' }, { pattern: 'ls', action: 'warningg', match: 'exact' }],
      index: '2',
      field: 'action',
    },
    {
      name: '未知匹配方式 exactt',
      rules: [{ pattern: 'rm', action: 'warn', match: 'exactt' }],
      index: '1',
      field: 'match',
    },
  ])('导入包含$name时提示规则序号与字段名并拒绝整批导入', async ({ rules, index, field }) => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue(JSON.stringify(rules))
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.invalidRuleField'))
    expect(mocks.translate).toHaveBeenCalledWith('AIBashGuardRules.invalidRuleField', { index, field })
    expect(screen.queryByTestId('row-1')).not.toBeInTheDocument()
    expect(mocks.runFlow).not.toHaveBeenCalled()
    expect(mocks.setRemoteKey).not.toHaveBeenCalled()
  })

  it('导入允许缺省字段和已有别名（warning/confirm）', async () => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue(
      JSON.stringify([
        { pattern: 'rm' },
        { pattern: 'curl', action: 'warning', match: 'PREFIX' },
        { pattern: 'sudo', action: 'CONFIRM', match: 'exact' },
      ]),
    )
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('success', 'AIBashGuardRules.importSuccess'))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.setRemoteKey).toHaveBeenCalledWith(
        AI_BASH_GUARD_REGEX_RULES_KEY,
        JSON.stringify([
          { pattern: 'rm', action: 'deny', match: 'regex', disabled: false },
          { pattern: 'curl', action: 'warn', match: 'prefix', disabled: false },
          { pattern: 'sudo', action: 'ask', match: 'exact', disabled: false },
        ]),
      ),
    )
  })

  it.each([
    { pattern: '(?i)hello', valid: true },
    { pattern: 'a{1001}', valid: false },
  ])('导入按引擎正则结果校验 $pattern', async ({ pattern, valid }) => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue(JSON.stringify([{ pattern, match: 'regex' }]))
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() =>
      expect(yakitNotify).toHaveBeenCalledWith(
        valid ? 'success' : 'error',
        valid ? 'AIBashGuardRules.importSuccess' : 'AIBashGuardRules.errorPatternSyntax',
      ),
    )
    expect(mocks.runFlow).toHaveBeenCalledWith('NewCodec', expect.objectContaining({ Text: JSON.stringify([pattern]) }))
    if (valid) {
      expect(screen.getByTestId('row-1')).toHaveTextContent(pattern)
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() => expect(mocks.setRemoteKey).toHaveBeenCalled())
    } else {
      expect(screen.queryByTestId('row-1')).not.toBeInTheDocument()
      expect(mocks.setRemoteKey).not.toHaveBeenCalled()
    }
  })

  it('引擎校验失败时不导入或写入规则', async () => {
    vi.mocked(handleOpenFileSystemDialog).mockResolvedValue({ canceled: false, filePaths: ['/rules.json'] })
    mocks.fetchFileContent.mockResolvedValue(JSON.stringify([{ pattern: 'hello' }]))
    mocks.runFlow.mockRejectedValue(new Error('engine unavailable'))
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.importRules' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.importFailed'))
    expect(screen.queryByTestId('row-1')).not.toBeInTheDocument()
    expect(mocks.setRemoteKey).not.toHaveBeenCalled()
  })

  it('保存时校验失败不覆盖配置，且允许重试', async () => {
    mocks.getRemoteKey.mockResolvedValue(JSON.stringify([{ pattern: 'hello', match: 'regex' }]))
    mocks.runFlow.mockRejectedValue(new Error('engine unavailable'))
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.saveFailed'))
    expect(mocks.setRemoteKey).not.toHaveBeenCalled()
    await waitSaveEnabled()
  })

  it('校验期间防止重复保存和修改规则', async () => {
    mocks.getRemoteKey.mockResolvedValue(JSON.stringify([{ pattern: 'hello', match: 'regex' }]))
    let finishValidation: (value: { Result: string }) => void = () => undefined
    mocks.runFlow.mockReturnValue(
      new Promise((resolve) => {
        finishValidation = resolve
      }),
    )
    renderRules()
    await waitSaveEnabled()

    const save = screen.getByRole('button', { name: 'YakitButton.save' })
    fireEvent.click(save)
    await waitFor(() => expect(mocks.runFlow).toHaveBeenCalledTimes(1))
    expect(save).toBeDisabled()
    expect(screen.getByRole('button', { name: 'MITMRule.add_rule' })).toBeDisabled()
    fireEvent.click(within(screen.getByTestId('operations-1')).getByRole('button', { name: 'confirm' }))
    fireEvent.click(save)
    expect(mocks.runFlow).toHaveBeenCalledTimes(1)
    finishValidation({ Result: '[""]' })
    await waitFor(() =>
      expect(mocks.setRemoteKey).toHaveBeenCalledWith(
        AI_BASH_GUARD_REGEX_RULES_KEY,
        JSON.stringify([{ pattern: 'hello', action: 'deny', match: 'regex', disabled: false }]),
      ),
    )
  })

  it('导出配置写入保存文件', async () => {
    const stored = [{ pattern: 'rm -rf', action: 'deny', match: 'regex', disabled: true }]
    mocks.getRemoteKey.mockResolvedValue(JSON.stringify(stored))
    mocks.showSaveDialog.mockResolvedValue({ canceled: false, filePath: '/out.json' })
    renderRules()
    await waitSaveEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'AIBashGuardRules.exportRules' }))
    await waitFor(() =>
      expect(mocks.writeFile).toHaveBeenCalledWith({ route: '/out.json', data: JSON.stringify(stored, null, 2) }),
    )
    expect(yakitNotify).toHaveBeenCalledWith('success', 'YakitNotification.downloadFinished')
  })
})

describe('AIBashGuardRules 规则解析与校验', () => {
  it('createRuleRow 使用默认匹配与命中操作并生成唯一 uid', () => {
    const first = createRuleRow()
    const second = createRuleRow({ pattern: 'ls' })
    expect(first).toMatchObject({ action: 'deny', match: 'regex', disabled: false, pattern: '' })
    expect(second.pattern).toBe('ls')
    expect(first.uid).not.toBe(second.uid)
  })

  describe('AIBashGuardRules 规则行操作', () => {
    const stored = [{ pattern: 'rm -rf', action: 'deny', match: 'exact', disabled: false }]

    beforeEach(() => {
      mocks.config.DisableBuiltinSyntaxFlowRules = false
      mocks.config.DisableCommandSecurityRules = false
      mocks.getRemoteKey.mockReset().mockResolvedValue(JSON.stringify(stored))
      mocks.setRemoteKey.mockReset().mockResolvedValue(undefined)
    })

    afterEach(cleanup)

    it('新增规则后保存追加规则并分配下一个编号', async () => {
      renderRules()
      await waitSaveEnabled()
      fireEvent.click(screen.getByRole('button', { name: 'MITMRule.add_rule' }))
      const modal = screen.getByTestId('rule-modal')
      fireEvent.change(within(modal).getByPlaceholderText('RuleContent.use_right_tool_generate_regex'), {
        target: { value: 'shutdown' },
      })
      fireEvent.click(within(modal).getByRole('button', { name: 'AIBashGuardRules.addRule' }))
      await waitFor(() => expect(screen.queryByTestId('rule-modal')).not.toBeInTheDocument())
      expect(screen.getByTestId('row-2')).toHaveTextContent('shutdown')
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() =>
        expect(mocks.setRemoteKey).toHaveBeenCalledWith(
          AI_BASH_GUARD_REGEX_RULES_KEY,
          JSON.stringify([...stored, { pattern: 'shutdown', action: 'deny', match: 'regex', disabled: false }]),
        ),
      )
    })

    it.each([
      { pattern: '(?i)hello', valid: true },
      { pattern: 'a{1001}', valid: false },
    ])('新增及保存按引擎正则结果校验 $pattern', async ({ pattern, valid }) => {
      renderRules()
      await waitSaveEnabled()
      fireEvent.click(screen.getByRole('button', { name: 'MITMRule.add_rule' }))
      const modal = screen.getByTestId('rule-modal')
      fireEvent.change(within(modal).getByPlaceholderText('RuleContent.use_right_tool_generate_regex'), {
        target: { value: pattern },
      })
      fireEvent.click(within(modal).getByRole('button', { name: 'AIBashGuardRules.addRule' }))
      if (!valid) {
        await within(modal).findByText('AIBashGuardRules.errorPatternSyntax')
        expect(mocks.setRemoteKey).not.toHaveBeenCalled()
        return
      }
      await waitFor(() => expect(screen.queryByTestId('rule-modal')).not.toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() =>
        expect(mocks.setRemoteKey).toHaveBeenCalledWith(
          AI_BASH_GUARD_REGEX_RULES_KEY,
          JSON.stringify([...stored, { pattern, action: 'deny', match: 'regex', disabled: false }]),
        ),
      )
      expect(mocks.runFlow).toHaveBeenCalledTimes(2)
    })

    it('编辑规则后保存更新内容', async () => {
      renderRules()
      await waitSaveEnabled()
      fireEvent.click(screen.getByTestId('operations-1').querySelectorAll('svg')[1]!)
      const modal = screen.getByTestId('rule-modal')
      const pattern = within(modal).getByPlaceholderText('RuleContent.use_right_tool_generate_regex')
      expect(pattern).toHaveValue('rm -rf')
      fireEvent.change(pattern, { target: { value: 'shutdown' } })
      fireEvent.click(within(modal).getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() => expect(screen.queryByTestId('rule-modal')).not.toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() =>
        expect(mocks.setRemoteKey).toHaveBeenCalledWith(
          AI_BASH_GUARD_REGEX_RULES_KEY,
          JSON.stringify([{ ...stored[0], pattern: 'shutdown' }]),
        ),
      )
    })

    it('已存的无效正则可以逐条修复，编辑时仍检查重复', async () => {
      const rules = ['[', 'a{1001}', 'hello'].map((pattern) => ({ ...stored[0], match: 'regex', pattern }))
      mocks.getRemoteKey.mockResolvedValue(JSON.stringify(rules))
      renderRules()
      await waitSaveEnabled()

      const edit = (id: number) => {
        fireEvent.click(screen.getByTestId(`operations-${id}`).querySelectorAll('svg')[1]!)
        const modal = within(screen.getByTestId('rule-modal'))
        return (value: string) => {
          fireEvent.change(modal.getByPlaceholderText('RuleContent.use_right_tool_generate_regex'), {
            target: { value },
          })
          fireEvent.click(modal.getByRole('button', { name: 'YakitButton.save' }))
        }
      }
      const editFirst = edit(1)
      editFirst('hello')
      await screen.findByText('AIBashGuardRules.errorPatternDuplicate')
      editFirst('first')
      await waitFor(() => expect(screen.queryByTestId('rule-modal')).not.toBeInTheDocument())
      expect(screen.getByTestId('row-1')).toHaveTextContent('first')

      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.errorFixRows'))
      expect(mocks.setRemoteKey).not.toHaveBeenCalled()

      edit(2)('second')
      await waitFor(() => expect(screen.queryByTestId('rule-modal')).not.toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() => expect(mocks.setRemoteKey).toHaveBeenCalledOnce())
    })

    it('删除规则后保存移除该规则', async () => {
      renderRules()
      await waitSaveEnabled()
      fireEvent.click(within(screen.getByTestId('operations-1')).getByRole('button', { name: 'confirm' }))
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() => expect(mocks.setRemoteKey).toHaveBeenCalledWith(AI_BASH_GUARD_REGEX_RULES_KEY, '[]'))
    })

    it.each([false, true])('切换规则禁用状态 %s 后保存', async (disabled) => {
      mocks.getRemoteKey.mockResolvedValue(JSON.stringify([{ ...stored[0], disabled }]))
      renderRules()
      await waitSaveEnabled()
      fireEvent.click(screen.getByTestId('operations-1').querySelectorAll('svg')[2]!)
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
      await waitFor(() =>
        expect(mocks.setRemoteKey).toHaveBeenCalledWith(
          AI_BASH_GUARD_REGEX_RULES_KEY,
          JSON.stringify([{ ...stored[0], disabled: !disabled }]),
        ),
      )
    })
  })

  it('validateRuleRows 覆盖空值及引擎拒绝的正则语法', async () => {
    const rows = [
      createRuleRow({ pattern: '' }),
      createRuleRow({ pattern: '[' }),
      createRuleRow({ pattern: '(?=secret)' }),
      createRuleRow({ pattern: 'cat \\1' }),
    ]
    expect((await validateRuleRows(rows)).map((error) => error.code)).toEqual([
      'patternRequired',
      'patternSyntax',
      'patternSyntax',
      'patternSyntax',
    ])
  })

  it('validateRuleRows 仅对正则匹配方式做语法校验，并按匹配方式判重', async () => {
    expect(await validateRuleRows([createRuleRow({ pattern: '[', match: 'exact' })])).toEqual([])
    expect(mocks.runFlow).not.toHaveBeenCalled()

    const samePattern = [
      createRuleRow({ pattern: 'rm', match: 'prefix' }),
      createRuleRow({ pattern: 'rm', match: 'prefix' }),
    ]
    expect((await validateRuleRows(samePattern)).map((error) => error.code)).toEqual(['patternDuplicate'])

    const differentMatch = [
      createRuleRow({ pattern: 'rm', match: 'prefix' }),
      createRuleRow({ pattern: 'rm', match: 'suffix' }),
    ]
    expect(await validateRuleRows(differentMatch)).toEqual([])
  })

  it('拒绝不符合协议的引擎校验响应', async () => {
    mocks.runFlow.mockResolvedValue({ Result: '[]' })
    await expect(validateRuleRows([createRuleRow({ pattern: 'hello' })])).rejects.toThrow(
      'Invalid regex validation response',
    )
  })

  it('引擎校验超时后允许调用方处理错误', async () => {
    vi.useFakeTimers()
    try {
      mocks.runFlow.mockReturnValue(new Promise(() => undefined))
      const result = validateRuleRows([createRuleRow({ pattern: 'hello' })])
      const assertion = expect(result).rejects.toThrow('Regex validation timed out')
      await vi.advanceTimersByTimeAsync(20000)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('parseStoredRules 解析空串、非法 JSON 与非数组', () => {
    expect(parseStoredRules('   ')).toEqual({ rules: [] })
    expect(parseStoredRules('not-json').error).toBeTruthy()
    expect(parseStoredRules('{}')).toEqual({ rules: [], error: 'rootMustBeArray' })
  })

  it('parseStoredRules 规范化命中操作和匹配方式', () => {
    const raw = JSON.stringify([
      { pattern: 'rm', action: 'CONFIRM', match: 'PREFIX', disabled: false },
      { pattern: 'ls', action: 'warning', match: 'unknown', name: 'ls 规则', description: '说明' },
    ])
    expect(parseStoredRules(raw)).toEqual({
      rules: [
        { pattern: 'rm', action: 'ask', match: 'prefix', disabled: false },
        { pattern: 'ls', action: 'warn', match: 'regex', name: 'ls 规则', description: '说明', disabled: false },
      ],
    })
  })

  it.each([
    { invalid: null },
    { invalid: [] },
    { invalid: 3 },
    { invalid: 'invalid' },
    { invalid: {} },
    { invalid: { pattern: null } },
    { invalid: { pattern: '   ' } },
  ])('parseStoredRules 拒绝异常条目并返回其序号：$invalid', ({ invalid }) => {
    expect(parseStoredRules(JSON.stringify([{ pattern: 'rm' }, invalid, { pattern: 'ls' }]))).toEqual({
      rules: [],
      error: 'invalidRule:2',
    })
  })

  it('parseImportedRules 拒绝非法 JSON 与缺少规则内容的条目', () => {
    expect(parseImportedRules('not-json').error).toBeTruthy()
    expect(parseImportedRules('[]')).toEqual({ rows: [] })
    expect(parseImportedRules('[1]')).toEqual({ rows: [], error: 'invalidRule:1' })
    expect(parseImportedRules(JSON.stringify([{ pattern: 'rm' }, { pattern: '' }]))).toEqual({
      rows: [],
      error: 'invalidRule:2',
    })
  })

  it('parseImportedRules 生成带默认值的可编辑规则行，并保留合法别名', () => {
    const { rows } = parseImportedRules(
      JSON.stringify([
        { pattern: 'rm' },
        { pattern: 'ls', action: 'warning', match: 'EXACT' },
        { pattern: 'sudo', action: 'confirm', match: 'prefix' },
      ]),
    )
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ pattern: 'rm', action: 'deny', match: 'regex', disabled: false })
    expect(rows[1]).toMatchObject({ pattern: 'ls', action: 'warn', match: 'exact', disabled: false })
    expect(rows[2]).toMatchObject({ pattern: 'sudo', action: 'ask', match: 'prefix', disabled: false })
  })

  it.each([
    { rule: { pattern: 'rm', action: 'warningg' }, error: 'invalidField:2:action' },
    { rule: { pattern: 'rm', action: '' }, error: 'invalidField:2:action' },
    { rule: { pattern: 'rm', action: null }, error: 'invalidField:2:action' },
    { rule: { pattern: 'rm', match: 'exactt' }, error: 'invalidField:2:match' },
    { rule: { pattern: 'rm', match: '' }, error: 'invalidField:2:match' },
    { rule: { pattern: 'rm', match: 123 }, error: 'invalidField:2:match' },
  ])('parseImportedRules 拒绝显式未知枚举并指明序号和字段：$error', ({ rule, error }) => {
    expect(parseImportedRules(JSON.stringify([{ pattern: 'ok' }, rule]))).toEqual({ rows: [], error })
  })

  it('rowsToStoredRules 裁剪空白并省略空的可选字段', () => {
    const row = createRuleRow({ pattern: '  rm -rf  ', match: 'exact', name: '  ', description: '  危险  ' })
    expect(rowsToStoredRules([row])).toEqual([
      { pattern: 'rm -rf', action: 'deny', match: 'exact', description: '危险', disabled: false },
    ])
  })
})
