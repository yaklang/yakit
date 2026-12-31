import '@ant-design/v5-patch-for-react-19'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Modal } from 'antd'
import { failed, info, success, warn } from '@/utils/notification'
import { saveABSFileToOpen } from '@/utils/openWebsite'
import { useStore } from '@/store'
import { grpcMITMContentReplacers } from '../../MITMHacker/utils'
import * as cloud from '../mitmRuleCloud'
import type { MITMContentReplacerRule } from '../MITMRuleType'
import MITMRule from '../MITMRule'

const { ipcInvoke } = vi.hoisted(() => ({ ipcInvoke: vi.fn() }))
// MITMRule.tsx 模块顶层执行 window.require('electron')，必须在模块导入前就位
vi.hoisted(() => {
  const w = window as any
  w.require = (name: string) => (name === 'electron' ? { ipcRenderer: { invoke: ipcInvoke } } : {})
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
    i18nRefresh: 0,
  }),
}))
vi.mock('../../MITMHacker/utils', () => ({
  grpcClientMITMContentReplacerUpdate: () => ({ on: vi.fn(), remove: vi.fn() }),
  grpcDisableTrafficGuard: vi.fn(),
  grpcMITMContentReplacers: vi.fn(async () => ({})),
}))
vi.mock('@/utils/notification', () => ({ failed: vi.fn(), success: vi.fn(), warn: vi.fn(), info: vi.fn() }))
vi.mock('@/utils/openWebsite', () => ({ openExternalWebsite: vi.fn(), saveABSFileToOpen: vi.fn() }))
vi.mock('@/utils/kv', () => ({ setRemoteValue: vi.fn(async () => {}), getRemoteValue: vi.fn(async () => '') }))
vi.mock('../MITMRuleFromModal', () => ({
  MITMRuleFromModal: (props: any) =>
    props.modalVisible ? (
      <div>
        <span data-testid="fake-rule-modal-open" />
        <button
          data-testid="fake-rule-modal-save"
          onClick={() => props.onSave({ ...props.currentItem, ExtraHeaders: [] })}
        >
          fake-save
        </button>
      </div>
    ) : null,
}))
vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({
  YakitEditor: ({ value, setValue, readOnly }) => (
    <textarea data-testid="config-json" value={value} readOnly={readOnly} onChange={(e) => setValue(e.target.value)} />
  ),
}))
// 用轻量假表格驱动交互：暴露全选、列筛选回调，回显筛选/搜索后的可见行
vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: (props: any) => {
    // 通过 action 列拿到真实的编辑/删除回调，覆盖弹窗打开后规则被移除的保存场景
    const actionColumn = props.columns?.find((column: any) => column.dataKey === 'action')
    const firstRow = props.data?.[0]
    const actionNode = actionColumn && firstRow ? actionColumn.render(undefined, firstRow) : undefined
    const actionIcons = actionNode?.props?.children
    const deleteIcon = actionIcons?.[0]
    const editIcon = actionIcons?.[1]
    return (
      <div>
        {actionIcons?.[4]}
        <span data-testid="fake-table-is-all">{`${props.rowSelection?.isAll ?? false}`}</span>
        <span data-testid="fake-table-rows">{props.data.map((r: any) => `${r.Id}:${r.VerboseName}`).join(',')}</span>
        <button
          data-testid="fake-select-all"
          onClick={() =>
            props.rowSelection?.onSelectAll(
              props.data.map((r: any) => `${r.Id}`),
              props.data,
              true,
            )
          }
        >
          fake-select-all
        </button>
        <button
          data-testid="fake-filter-red"
          onClick={() => props.onChange(1, 20, {}, { Color: ['red'], NoReplace: '' })}
        >
          fake-filter-red
        </button>
        <button data-testid="fake-filter-clear" onClick={() => props.onChange(1, 20, {}, { Color: [], NoReplace: '' })}>
          fake-filter-clear
        </button>
        {editIcon && (
          <button data-testid="fake-edit-rule" onClick={() => editIcon.props.onClick({ stopPropagation: () => {} })}>
            fake-edit-rule
          </button>
        )}
        {deleteIcon && (
          <button
            data-testid="fake-delete-rule"
            onClick={() => deleteIcon.props.onClick({ stopPropagation: () => {} })}
          >
            fake-delete-rule
          </button>
        )}
        {props.title}
        {props.extra}
      </div>
    )
  },
}))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => {
  const YakitSelect = ({ value = [], onChange }: any) => (
    <input
      data-testid="white-list-input"
      value={Array.isArray(value) ? value.join(',') : ''}
      onChange={(e) => onChange?.(e.target.value ? e.target.value.split(',') : [])}
    />
  )
  return { YakitSelect: Object.assign(YakitSelect, { Option: () => null }) }
})
vi.mock('@/components/yakitUI/YakitInput/YakitInput', () => ({
  YakitInput: Object.assign(() => null, {
    Search: (props: any) => (
      <input
        data-testid="rule-search"
        value={props.value ?? ''}
        onChange={(e: any) => props.onChange(e)}
        onKeyDown={(e: any) => {
          if (e.key === 'Enter') {
            props.onPressEnter?.(e)
            props.onSearch?.(e.currentTarget.value)
          }
        }}
      />
    ),
  }),
}))

const makeRule = (
  index: number,
  name: string,
  color: MITMContentReplacerRule['Color'],
  noReplace: boolean,
): MITMContentReplacerRule => ({
  Id: index,
  Index: index,
  VerboseName: name,
  Rule: `rule-${name}`,
  Color: color,
  NoReplace: noReplace,
  Disabled: false,
  ExactMatch: false,
  RegexpGroups: [],
  Result: '',
  EffectiveURL: '',
  EnableForRequest: false,
  EnableForResponse: true,
  EnableForBody: true,
  EnableForHeader: true,
  EnableForURI: false,
  ExtraRepeat: false,
  Drop: false,
  ExtraTag: [],
  ExtraHeaders: [],
  ExtraCookies: [],
})

const baseRules = [
  makeRule(1, 'R1', 'red', false),
  makeRule(2, 'R2', 'blue', false),
  makeRule(3, 'R3', 'red', true),
  makeRule(4, 'R4', 'blue', true),
]

const guest = useStore.getState().userInfo
const member = { ...guest, isLogin: true, platform: 'github', user_id: 42, token: 'test-token' }

beforeEach(() => {
  useStore.setState({ userInfo: member })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        // 宽度 >= 670 时表头才内联渲染搜索框
        this.callback(
          [{ target, contentRect: { width: 800, height: 300 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        )
      }
      unobserve() {}
      disconnect() {}
    },
  )
  ipcInvoke.mockImplementation((channel: string) => {
    if (channel === 'GetCurrentRules') return Promise.resolve({ Rules: baseRules })
    if (channel === 'QueryMITMReplacerRules') {
      // 关键词搜索仅命中 R2/R3
      return Promise.resolve({ Rules: { Rules: [baseRules[1], baseRules[2]] } })
    }
    return Promise.resolve({})
  })
})

afterEach(() => {
  cleanup()
  useStore.setState({ userInfo: guest })
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  ipcInvoke.mockReset()
})

const renderRuleTable = async () => {
  // ruleUse=historyAnalysis 走无 Drawer 的纯 div 渲染分支，便于 jsdom 断言
  render(<MITMRule ruleUse="historyAnalysis" visible status={'ok' as any} />)
  const rows = await screen.findByTestId('fake-table-rows')
  await waitFor(() => expect(rows).toHaveTextContent('1:R1,2:R2,3:R3,4:R4'))
  return {
    rows: () => screen.getByTestId('fake-table-rows').textContent ?? '',
    isAll: () => screen.getByTestId('fake-table-is-all').textContent ?? '',
    batchButton: () => screen.getByText('YakitButton.batchOperation').closest('button') as HTMLButtonElement,
    selectAll: () => fireEvent.click(screen.getByTestId('fake-select-all')),
    filterRed: () => fireEvent.click(screen.getByTestId('fake-filter-red')),
  }
}

const openBatchMenuAndClick = async (label: string) => {
  fireEvent.mouseEnter(screen.getByText('YakitButton.batchOperation'))
  const item = await screen.findByText(label)
  fireEvent.click(item)
}

describe('MITMRule 云端同步', () => {
  const renderDrawer = async (setVisible = vi.fn()) => {
    const onSetRules = vi.fn()
    vi.spyOn(cloud, 'getCloudRules').mockResolvedValue([makeRule(1, 'Cloud', 'blue', true)])
    vi.spyOn(cloud, 'saveCloudRules').mockResolvedValue()
    render(<MITMRule visible status="idle" onSetRules={onSetRules} setVisible={setVisible} />)
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    return onSetRules
  }

  const search = async (value: string) => {
    const input = await screen.findByTestId('rule-search')
    fireEvent.change(input, { target: { value } })
    fireEvent.keyDown(input, { key: 'Enter' })
  }

  it('未登录时保留本地标题和工具栏，隐藏页签、单条与批量同步', async () => {
    useStore.setState({ userInfo: guest })
    await renderDrawer()
    expect(screen.getByText('MITMRule.existing_mitm_content_rules')).toBeInTheDocument()
    expect(screen.queryByText('MITMRule.local_rules')).toBeNull()
    expect(screen.queryByText('MITMRule.cloud_rules')).toBeNull()
    expect(screen.queryByLabelText('MITMRule.upload')).toBeNull()
    fireEvent.click(screen.getByTestId('fake-select-all'))
    fireEvent.mouseEnter(screen.getByText('YakitButton.batchOperation'))
    await screen.findByText('YakitButton.disable')
    expect(screen.queryByText('MITMRule.upload')).toBeNull()
    expect(screen.getByText('RuleExportAndImportButton.import_configuration')).toBeInTheDocument()
    expect(screen.getByText('RuleExportAndImportButton.export_configuration')).toBeInTheDocument()
    expect(cloud.getCloudRules).not.toHaveBeenCalled()
  })

  it('未登录时导入导出沿用原引擎接口', async () => {
    useStore.setState({ userInfo: guest })
    await renderDrawer()
    const data = Buffer.from(JSON.stringify([{ Rule: 'local', Index: 1 }]))
    ipcInvoke.mockResolvedValueOnce({ JsonRaw: data })
    fireEvent.click(screen.getByText('RuleExportAndImportButton.export_configuration'))
    await screen.findByDisplayValue(data.toString())
    expect(ipcInvoke).toHaveBeenCalledWith('ExportMITMReplacerRules', {})
    fireEvent.click(screen.getByText('YakitButton.cancel'))
    fireEvent.click(screen.getByText('RuleExportAndImportButton.import_configuration'))
    fireEvent.change(await screen.findByTestId('config-json'), { target: { value: data.toString() } })
    fireEvent.click(screen.getByText('YakitButton.import'))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith('ImportMITMReplacerRules', {
        JsonRaw: data,
        ReplaceAll: false,
      }),
    )
    expect(cloud.getCloudRules).not.toHaveBeenCalled()
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
  })

  it('登录状态变更保留打开的本地编辑器，切换账号关闭云端编辑器', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByTestId('fake-edit-rule'))
    act(() => useStore.setState({ userInfo: guest }))
    expect(screen.getByTestId('fake-rule-modal-open')).toBeInTheDocument()
    expect(screen.queryByLabelText('MITMRule.upload')).toBeNull()
    fireEvent.click(screen.getByTestId('fake-rule-modal-save'))
    act(() => useStore.setState({ userInfo: member }))
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByTestId('fake-edit-rule'))
    expect(screen.getByTestId('fake-rule-modal-open')).toBeInTheDocument()
    act(() => useStore.setState({ userInfo: { ...member, user_id: 43 } }))
    expect(screen.queryByTestId('fake-rule-modal-open')).toBeNull()
    expect(screen.queryByText('1:Cloud')).toBeNull()
  })

  it('登出立即关闭云端导出并返回原本地草稿，重新登录按新账号读取', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByText('RuleExportAndImportButton.export_configuration'))
    await screen.findByTestId('config-json')
    act(() => useStore.setState({ userInfo: guest }))
    await screen.findByText('2:R2,3:R3,4:R4')
    expect(screen.queryByTestId('config-json')).toBeNull()
    expect(screen.queryByText('MITMRule.cloud_rules')).toBeNull()
    act(() => useStore.setState({ userInfo: { ...member, user_id: 43 } }))
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await waitFor(() => expect(cloud.getCloudRules).toHaveBeenCalledTimes(2))
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
  })

  it('退出登录时一并关闭云端放弃修改确认框', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByText('MITMRule.local_rules'))
    await screen.findByText('MITMRule.discard_cloud_hint')
    act(() => useStore.setState({ userInfo: guest }))
    expect(screen.queryByText('MITMRule.discard_cloud_hint')).toBeNull()
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
  })

  it('离开工作台页签只隐藏抽屉，返回后保留两端草稿和放弃确认', async () => {
    vi.spyOn(cloud, 'getCloudRules').mockResolvedValue(baseRules)
    const view = render(<MITMRule visible inViewport status="idle" />)
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByLabelText('MITMRule.download')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await screen.findByText('3:R3,4:R4')

    view.rerender(<MITMRule visible inViewport={false} status="idle" />)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    view.rerender(<MITMRule visible inViewport status="idle" />)
    await screen.findByRole('dialog')
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('3:R3,4:R4')
    expect(cloud.getCloudRules).toHaveBeenCalledOnce()
    expect(ipcInvoke).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByText('MITMRule.local_rules'))
    await screen.findByText('MITMRule.discard_cloud_hint')
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.doNotSave' }))
    await screen.findByText('2:R2,3:R3,4:R4')
  })

  it('切走后收到上传预览数据，等回到 MITM 才展示', async () => {
    let resolveCloud!: (rules: MITMContentReplacerRule[]) => void
    vi.spyOn(cloud, 'getCloudRules').mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCloud = resolve
      }),
    )
    const view = render(<MITMRule visible inViewport status="idle" />)
    fireEvent.click(await screen.findByLabelText('MITMRule.upload'))
    view.rerender(<MITMRule visible inViewport={false} status="idle" />)
    await act(async () => resolveCloud([]))
    expect(screen.queryByText('MITMRule.upload_title')).toBeNull()
    view.rerender(<MITMRule visible inViewport status="idle" />)
    await screen.findByText('MITMRule.upload_title')
    expect(cloud.getCloudRules).toHaveBeenCalledOnce()
  })

  it('确认放弃云端草稿后返回本地并保留未保存的本地修改', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await screen.findByText('2:R2,3:R3,4:R4')
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByText('MITMRule.local_rules'))
    await screen.findByText('MITMRule.discard_cloud_hint')
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.doNotSave' }))
    await screen.findByText('2:R2,3:R3,4:R4')
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
    expect(ipcInvoke).not.toHaveBeenCalledWith('SetCurrentRules', expect.anything())
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    expect(cloud.getCloudRules).toHaveBeenCalledTimes(2)
  })

  it('关闭云端脏草稿时仍需二次确认本地脏数据', async () => {
    const setVisible = vi.fn()
    const localConfirm = vi.spyOn(Modal, 'confirm')
    await renderDrawer(setVisible)
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await screen.findByText('2:R2,3:R3,4:R4')
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape', keyCode: 27 })
    await screen.findByText('MITMRule.discard_cloud_hint')
    expect(setVisible).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.doNotSave' }))
    expect(localConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'MITMRule.save_rule_and_close_prompt' }),
    )
    const prompt = await screen.findByText('MITMRule.save_rule_and_close_prompt')
    expect(setVisible).not.toHaveBeenCalled()
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('2:R2,3:R3,4:R4')
    const confirmation = within(prompt.closest('[role="dialog"]') as HTMLElement)
    fireEvent.click(confirmation.getByRole('button', { name: 'YakitButton.doNotSave' }))
    expect(setVisible).toHaveBeenCalledWith(false)
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
    expect(ipcInvoke).not.toHaveBeenCalledWith('SetCurrentRules', expect.anything())
  })

  it('退出登录后忽略迟到的云端结果，不显示上个账号的规则', async () => {
    await renderDrawer()
    let resolveCloud!: (rules: MITMContentReplacerRule[]) => void
    vi.mocked(cloud.getCloudRules).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCloud = resolve
      }),
    )
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    expect(cloud.getCloudRules).toHaveBeenCalledOnce()
    act(() => useStore.setState({ userInfo: guest }))
    await act(async () => resolveCloud([makeRule(1, 'Previous', 'blue', true)]))
    expect(screen.queryByText('MITMRule.cloud_rules')).toBeNull()
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('1:R1,2:R2,3:R3,4:R4')
  })

  it('云端导入追加到草稿，导出使用完整草稿，仅点击保存才写入云端', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    ipcInvoke.mockClear()
    fireEvent.click(screen.getByText('RuleExportAndImportButton.import_configuration'))
    const json = await screen.findByTestId('config-json')
    expect(screen.getByText('MITMRuleImport.copy_json_into_box_tip')).toBeInTheDocument()
    const rule = { Rule: 'demo', VerboseName: 'Imported', Id: 1, Disabled: true, ExcludeSuffix: ['.local'] }
    fireEvent.change(json, { target: { value: JSON.stringify([rule]) } })
    fireEvent.click(screen.getByText('YakitButton.import'))
    await screen.findByText('1:Cloud,2:Imported')
    expect(info).toHaveBeenCalledWith('YakitNotification.imported')
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
    await search('Imported')
    fireEvent.click(screen.getByText('RuleExportAndImportButton.export_configuration'))
    await screen.findByTestId('config-json')
    fireEvent.click(screen.getByText('YakitButton.save_as'))
    const data = vi.mocked(saveABSFileToOpen).mock.calls[0][1]
    const exported = JSON.parse(Buffer.from(data!).toString())
    expect(exported.map((item) => item.VerboseName)).toEqual(['Cloud', 'Imported'])
    expect(exported[1]).not.toHaveProperty('ExcludeSuffix')
    expect(exported[1]).not.toHaveProperty('Disabled')
    expect(exported[1]).not.toHaveProperty('Id')
    fireEvent.click(screen.getByText('YakitButton.cancel'))
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() =>
      expect(cloud.saveCloudRules).toHaveBeenCalledWith(
        [
          expect.objectContaining({ VerboseName: 'Cloud' }),
          expect.objectContaining({ VerboseName: 'Imported', Id: 2, Index: 2, Disabled: false }),
        ],
        expect.any(Array),
      ),
    )
    expect(ipcInvoke).not.toHaveBeenCalled()
    expect(grpcMITMContentReplacers).not.toHaveBeenCalled()
  })

  it('云端覆盖先验证全部 JSON，错误时保留原规则和输入', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByText('RuleExportAndImportButton.import_configuration'))
    const json = await screen.findByTestId('config-json')
    fireEvent.click(screen.getByText('MITMRuleImport.overwrite_existing_rules').parentElement!.querySelector('button')!)
    fireEvent.change(json, { target: { value: '[{"Rule":"ok"},{"Rule":""}]' } })
    fireEvent.click(screen.getByText('YakitButton.import'))
    expect(failed).toHaveBeenCalledWith('YakitNotification.importFailedNoError')
    expect(screen.getByText('1:Cloud')).toBeInTheDocument()
    fireEvent.change(json, { target: { value: '[{"Rule":"new","VerboseName":"New"}]' } })
    fireEvent.click(screen.getByText('YakitButton.import'))
    await screen.findByText('1:New')
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
    expect(ipcInvoke.mock.calls.map(([key]) => key)).toEqual(['GetCurrentRules'])
  })

  it('本地继续使用引擎搜索，切到云端后搜索独立且不查询引擎', async () => {
    await renderDrawer()
    ipcInvoke.mockClear()
    await search('keyword')
    await screen.findByText('2:R2,3:R3')
    expect(ipcInvoke).toHaveBeenCalledOnce()
    expect(ipcInvoke).toHaveBeenCalledWith('QueryMITMReplacerRules', { KeyWord: 'keyword' })
    ipcInvoke.mockClear()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    await search('missing')
    expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement()
    await search('cloud')
    await screen.findByText('1:Cloud')
    expect(ipcInvoke).not.toHaveBeenCalled()
  })

  it('本地搜索会匹配未保存的新增草稿规则', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.add_rule'))
    fireEvent.click(screen.getByTestId('fake-rule-modal-save'))
    await search('rule:')
    await waitFor(() => expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('2:R2,3:R3'))
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('RULE:')

    ipcInvoke.mockImplementationOnce((channel: string) => {
      if (channel === 'QueryMITMReplacerRules') return Promise.resolve({ Rules: { Rules: [] } })
      return Promise.resolve({})
    })
    await search('does-not-match')
    await waitFor(() => expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement())
  })

  it('云端搜索匹配替换结果、生效地址、标签和多阶段正则', async () => {
    await renderDrawer()
    vi.mocked(cloud.getCloudRules).mockResolvedValue([
      {
        ...makeRule(1, 'Cloud Rich', 'blue', true),
        Result: 'replace-token',
        EffectiveURL: 'https://effective-url-token.example',
        ExtraTag: ['extra-tag-token'],
        SecondaryStages: [{ Regexp: 'stage-regexp-token', ResultTemplate: '', Joiner: '' }],
      },
    ])
    ipcInvoke.mockClear()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud Rich')

    for (const keyword of ['replace-token', 'effective-url-token', 'extra-tag-token', 'stage-regexp-token']) {
      await search(keyword)
      await waitFor(() => expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('1:Cloud Rich'))
    }
    await search('missing')
    expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement()
    expect(ipcInvoke).not.toHaveBeenCalled()
  })

  it('本地搜索失败后可重试，删除草稿后不再搜出已删除的规则', async () => {
    await renderDrawer()
    ipcInvoke.mockRejectedValueOnce(new Error('offline'))
    await search('keyword')
    await waitFor(() => expect(failed).toHaveBeenCalledWith('YakitNotification.search_failed'))
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    await search('keyword')
    await screen.findByText('2:R2,3:R3')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await search('keyword')
    await screen.findByText('3:R3')
  })

  it('新搜索不显示旧命中，迟到和取消的请求不覆盖当前列表', async () => {
    await renderDrawer()
    await search('first')
    await screen.findByText('2:R2,3:R3')
    type SearchResult = { Rules: { Rules: MITMContentReplacerRule[] } }
    let resolveSecond!: (value: SearchResult) => void
    let resolveThird!: (value: SearchResult) => void
    ipcInvoke.mockReturnValueOnce(
      new Promise<SearchResult>((resolve) => {
        resolveSecond = resolve
      }),
    )
    await search('second')
    expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement()
    ipcInvoke.mockReturnValueOnce(
      new Promise<SearchResult>((resolve) => {
        resolveThird = resolve
      }),
    )
    await search('third')
    await act(async () => resolveThird({ Rules: { Rules: [baseRules[3]] } }))
    await screen.findByText('4:R4')
    await act(async () => resolveSecond({ Rules: { Rules: [baseRules[0]] } }))
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('4:R4')
    let resolveCancelled!: (value: SearchResult) => void
    ipcInvoke.mockReturnValueOnce(
      new Promise<SearchResult>((resolve) => {
        resolveCancelled = resolve
      }),
    )
    await search('cancelled')
    expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement()
    await search('')
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    await act(async () => resolveCancelled({ Rules: { Rules: [baseRules[0]] } }))
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('1:R1,2:R2,3:R3,4:R4')
    ipcInvoke.mockReturnValueOnce(new Promise<SearchResult>(() => {}))
    await search('next')
    expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement()
  })

  it('读取云端失败时保留本地表格并允许重试', async () => {
    await renderDrawer()
    vi.mocked(cloud.getCloudRules).mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await waitFor(() => expect(failed).toHaveBeenCalledWith('MITMRule.cloud_load_failed'))
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('1:R1,2:R2,3:R3,4:R4')
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
  })

  it('本地草稿与云端互不影响，云端保存不写入引擎或触发本地回调', async () => {
    const onSetRules = await renderDrawer()
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await screen.findByText('2:R2,3:R3,4:R4')
    onSetRules.mockClear()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(success).toHaveBeenCalledWith('MITMRule.cloud_saved'))
    expect(cloud.saveCloudRules).toHaveBeenCalledWith([], expect.any(Array))
    fireEvent.click(screen.getByText('MITMRule.local_rules'))
    await screen.findByText('2:R2,3:R3,4:R4')
    expect(onSetRules).not.toHaveBeenCalled()
    expect(grpcMITMContentReplacers).not.toHaveBeenCalled()
    expect(ipcInvoke.mock.calls.map(([key]) => key)).toEqual(['GetCurrentRules'])
  })

  it('250 条云端规则保存及回读期间禁止改变草稿，完成后恢复编辑', async () => {
    await renderDrawer()
    const initial = Array.from({ length: 250 }, (_, index) =>
      makeRule(index + 1, 'QA-Review-' + (index + 1), 'blue', true),
    )
    vi.mocked(cloud.getCloudRules).mockResolvedValue(initial)
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    const rows = () => screen.getByTestId('fake-table-rows')
    await waitFor(() => expect(rows().textContent?.split(',')).toHaveLength(250))
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await waitFor(() => expect(rows().textContent?.split(',')).toHaveLength(249))
    let finishSave!: () => void
    vi.mocked(cloud.saveCloudRules).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve
      }),
    )
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(cloud.saveCloudRules).toHaveBeenCalledOnce())
    const add = screen.getByText('MITMRule.add_rule').closest('button')!
    const importButton = screen.getByText('RuleExportAndImportButton.import_configuration').closest('button')!
    const noReplace = screen.getByText('MITMRule.no_replace_all').parentElement!.querySelector('button')!
    const batch = screen.getByText('YakitButton.batchOperation').closest('button')!
    fireEvent.click(screen.getByTestId('fake-select-all'))
    for (const button of [add, importButton, noReplace, batch]) expect(button).toBeDisabled()
    fireEvent.click(add)
    fireEvent.click(importButton)
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    expect(screen.queryByTestId('fake-rule-modal-open')).toBeNull()
    expect(screen.queryByTestId('config-json')).toBeNull()
    expect(rows().textContent?.split(',')).toHaveLength(249)
    let finishRead!: (rules: MITMContentReplacerRule[]) => void
    vi.mocked(cloud.getCloudRules).mockReturnValueOnce(
      new Promise((resolve) => {
        finishRead = resolve
      }),
    )
    await act(async () => finishSave())
    await waitFor(() => expect(cloud.getCloudRules).toHaveBeenCalledTimes(3))
    expect(add).toBeDisabled()
    expect(importButton).toBeDisabled()
    await act(async () =>
      finishRead(initial.slice(1).map((rule, index) => ({ ...rule, Id: index + 1, Index: index + 1 }))),
    )
    await waitFor(() => expect(add).toBeEnabled())
    expect(importButton).toBeEnabled()
    fireEvent.click(add)
    fireEvent.click(screen.getByTestId('fake-rule-modal-save'))
    expect(rows()).toHaveTextContent('RULE:')
    expect(rows().textContent?.split(',')).toHaveLength(250)
  })

  it('上传预览后云端规则变化，拒绝沿用旧预览提交', async () => {
    await renderDrawer()
    vi.mocked(cloud.getCloudRules).mockResolvedValue([])
    fireEvent.click(screen.getByLabelText('MITMRule.upload'))
    const confirm = await screen.findByRole('button', { name: 'MITMRule.confirm_upload' })
    vi.mocked(cloud.getCloudRules).mockResolvedValue([{ ...baseRules[0], EnableForHeader: false }])
    fireEvent.click(confirm)
    await waitFor(() => expect(failed).toHaveBeenCalledWith('YakitNotification.uploadFailed'))
    expect(cloud.getCloudRules).toHaveBeenCalledTimes(2)
    expect(ipcInvoke).not.toHaveBeenCalledWith('UploadMITMReplacerRulesToOnline', expect.anything())
  })

  it('筛选后批量上传仅合并选中项，不改本地', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByTestId('fake-filter-red'))
    fireEvent.click(screen.getByTestId('fake-select-all'))
    await openBatchMenuAndClick('MITMRule.upload')
    expect(await screen.findByText('MITMRule.upload_title')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    fireEvent.click(await screen.findByRole('button', { name: 'MITMRule.confirm_upload' }))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith('UploadMITMReplacerRulesToOnline', {
        Token: 'test-token',
        Filter: { Indexes: [1, 3] },
      }),
    )
    expect(cloud.saveCloudRules).not.toHaveBeenCalled()
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('1:R1,3:R3')
  })

  it('同键冲突的批量下载显示警告并禁止合并或覆盖提交', async () => {
    await renderDrawer()
    vi.mocked(cloud.getCloudRules).mockResolvedValue([
      makeRule(1, 'Conflict', 'red', true),
      makeRule(2, 'Conflict', 'blue', true),
    ])
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Conflict,2:Conflict')
    fireEvent.click(screen.getByTestId('fake-select-all'))
    await openBatchMenuAndClick('MITMRule.download')
    expect(await screen.findByText('MITMRule.conflict_hint')).toBeInTheDocument()
    const confirm = screen.getByRole('button', { name: 'MITMRule.download' })
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    fireEvent.click(screen.getByText('MITMRule.overwrite'))
    expect(screen.getByText('MITMRule.conflict_hint')).toBeInTheDocument()
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    expect(ipcInvoke).not.toHaveBeenCalledWith('DownloadMITMReplacerRules', expect.anything())
  })

  it('单条下载可取消覆盖，确认后由引擎写入并重读', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    fireEvent.click(screen.getByText('MITMRule.overwrite'))
    expect(screen.getByText('MITMRule.overwrite_hint')).toBeInTheDocument()
    fireEvent.click(screen.getByText('YakitButton.cancel'))
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    fireEvent.click(await screen.findByRole('button', { name: 'MITMRule.download' }))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith('DownloadMITMReplacerRules', {
        Token: 'test-token',
        Filter: { Ids: [1] },
        Overwrite: false,
      }),
    )
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    expect(ipcInvoke.mock.calls.map(([key]) => key)).toEqual([
      'GetCurrentRules',
      'GetCurrentRules',
      'DownloadMITMReplacerRules',
      'GetCurrentRules',
    ])
    expect(ipcInvoke).not.toHaveBeenCalledWith('SetCurrentRules', expect.anything())
  })

  it('上传预览后引擎规则发生变化，不上传原序号下的新规则', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByLabelText('MITMRule.upload'))
    const confirm = await screen.findByRole('button', { name: 'MITMRule.confirm_upload' })
    ipcInvoke.mockResolvedValueOnce({ Rules: baseRules.slice(1) })
    fireEvent.click(confirm)
    await waitFor(() => expect(failed).toHaveBeenCalledWith('YakitNotification.uploadFailed'))
    expect(ipcInvoke).not.toHaveBeenCalledWith('UploadMITMReplacerRulesToOnline', expect.anything())
  })

  it('确认下载时云端位置已变化，阻止下载其他规则', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    vi.mocked(cloud.getCloudRules).mockResolvedValueOnce([])
    fireEvent.click(await screen.findByRole('button', { name: 'MITMRule.download' }))
    await waitFor(() => expect(failed).toHaveBeenCalledWith('YakitNotification.downloadFailed'))
    expect(ipcInvoke).not.toHaveBeenCalledWith('DownloadMITMReplacerRules', expect.anything())
  })

  it('本地草稿未保存时不按旧位置上传或下载', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    fireEvent.click(screen.getByLabelText('MITMRule.upload'))
    expect(warn).toHaveBeenCalledWith('MITMRule.save_local_first')
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    expect(warn).toHaveBeenCalledTimes(2)
    expect(ipcInvoke).toHaveBeenCalledTimes(1)
  })

  it('仅修改白名单也阻止上传和下载，保存后重新读取恢复正常', async () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    })
    const setVisible = vi.fn()
    let stored: MITMContentReplacerRule[] = baseRules
    ipcInvoke.mockImplementation((channel: string, params?: any) => {
      if (channel === 'GetCurrentRules') return Promise.resolve({ Rules: stored })
      if (channel === 'SetCurrentRules') {
        stored = params.Rules
        return Promise.resolve({})
      }
      return Promise.resolve({})
    })
    vi.spyOn(cloud, 'getCloudRules').mockResolvedValue([{ ...baseRules[0], ExcludeSuffix: ['.txt'] }])
    const view = render(<MITMRule visible status="idle" setVisible={setVisible} />)
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')

    fireEvent.click(screen.getByText('MITMRule.white_list'))
    fireEvent.change(await screen.findByTestId('white-list-input'), { target: { value: '.txt,.jpg' } })
    fireEvent.click(screen.getByText('YakitButton.ok'))

    fireEvent.click(screen.getByLabelText('MITMRule.upload'))
    expect(warn).toHaveBeenCalledWith('MITMRule.save_local_first')
    expect(cloud.getCloudRules).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:R1')
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    expect(warn).toHaveBeenCalledTimes(2)
    expect(ipcInvoke).not.toHaveBeenCalledWith('UploadMITMReplacerRulesToOnline', expect.anything())
    expect(ipcInvoke).not.toHaveBeenCalledWith('DownloadMITMReplacerRules', expect.anything())

    fireEvent.click(screen.getByText('MITMRule.local_rules'))
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(setVisible).toHaveBeenCalledWith(false))
    const saved = ipcInvoke.mock.calls.find(([channel]) => channel === 'SetCurrentRules')?.[1].Rules
    expect(saved[0].ExcludeSuffix).toEqual(['.txt', '.jpg'])

    view.rerender(<MITMRule visible={false} status="idle" setVisible={setVisible} />)
    view.rerender(<MITMRule visible status="idle" setVisible={setVisible} />)
    await waitFor(() =>
      expect(ipcInvoke.mock.calls.filter(([channel]) => channel === 'GetCurrentRules')).toHaveLength(2),
    )
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    vi.mocked(warn).mockClear()
    fireEvent.click(screen.getByLabelText('MITMRule.upload'))
    await screen.findByText('MITMRule.upload_title')
    expect(warn).not.toHaveBeenCalledWith('MITMRule.save_local_first')
    expect(screen.getByText('MITMRule.sync_update')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'MITMRule.confirm_upload' }))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith('UploadMITMReplacerRulesToOnline', {
        Token: member.token,
        Filter: { Indexes: [1] },
      }),
    )
  })

  it('覆盖下载从确认到请求结束一直锁定模式，失败后允许重新选择', async () => {
    await renderDrawer()
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    fireEvent.click(screen.getByText('MITMRule.overwrite'))
    let rejectDownload!: (error: Error) => void
    ipcInvoke.mockResolvedValueOnce({ Rules: baseRules }).mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectDownload = reject
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'MITMRule.download' }))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith('DownloadMITMReplacerRules', expect.objectContaining({ Overwrite: true })),
    )
    const merge = screen.getByRole('radio', { name: 'MITMRule.merge' })
    expect(merge).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'MITMRule.overwrite' })).toBeDisabled()
    await act(async () => rejectDownload(new Error('offline')))
    expect(merge).toBeEnabled()
    fireEvent.click(screen.getByText('MITMRule.merge'))
    await screen.findByText('MITMRule.download_hint')
    expect(screen.getByRole('radio', { name: 'MITMRule.merge' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'MITMRule.download' }))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith(
        'DownloadMITMReplacerRules',
        expect.objectContaining({ Overwrite: false }),
      ),
    )
  })

  it('批量覆盖只保留所选云端规则，运行中也不自动应用', async () => {
    vi.spyOn(cloud, 'getCloudRules').mockResolvedValue([
      makeRule(1, 'Cloud Red', 'red', true),
      makeRule(2, 'Cloud Blue', 'blue', true),
    ])
    render(<MITMRule visible status="hijacked" />)
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud Red,2:Cloud Blue')
    fireEvent.click(screen.getByTestId('fake-filter-red'))
    fireEvent.click(screen.getByTestId('fake-select-all'))
    await openBatchMenuAndClick('MITMRule.download')
    fireEvent.click(screen.getByText('MITMRule.overwrite'))
    fireEvent.click(screen.getByRole('button', { name: 'MITMRule.download' }))
    await waitFor(() =>
      expect(ipcInvoke).toHaveBeenCalledWith('DownloadMITMReplacerRules', {
        Token: 'test-token',
        Filter: { Ids: [1] },
        Overwrite: true,
      }),
    )
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    expect(grpcMITMContentReplacers).not.toHaveBeenCalled()
  })

  it('重新打开后读取失败时隐藏旧行并禁用修改，重试成功后恢复编辑', async () => {
    const view = render(<MITMRule visible status="idle" />)
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    view.rerender(<MITMRule visible={false} status="idle" />)
    ipcInvoke.mockRejectedValueOnce(new Error('offline'))
    view.rerender(<MITMRule visible status="idle" />)
    await waitFor(() => expect(failed).toHaveBeenCalledWith('MITMRule.local_unavailable'))
    expect(screen.getByTestId('fake-table-rows')).toBeEmptyDOMElement()
    expect(screen.queryByTestId('fake-edit-rule')).toBeNull()
    const add = screen.getByText('MITMRule.add_rule').closest('button')!
    expect(add).toBeDisabled()
    expect(screen.getByText('MITMRule.white_list').closest('button')).toBeDisabled()
    expect(screen.getByText('RuleExportAndImportButton.import_configuration').closest('button')).toBeDisabled()
    expect(screen.getByText('YakitButton.save').closest('button')).toBeDisabled()
    fireEvent.click(screen.getByText('YakitButton.retry'))
    await screen.findByText('1:R1,2:R2,3:R3,4:R4')
    expect(add).toBeEnabled()
    fireEvent.click(add)
    expect(screen.getByTestId('fake-rule-modal-open')).toBeInTheDocument()
  })

  it('本地读取未完成时阻止下载，迟到的本地结果不替换云端表格', async () => {
    let resolveLocal!: (value: { Rules: MITMContentReplacerRule[] }) => void
    ipcInvoke.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLocal = resolve
      }),
    )
    vi.spyOn(cloud, 'getCloudRules').mockResolvedValue([makeRule(1, 'Cloud', 'blue', true)])
    render(<MITMRule visible status="idle" />)
    expect((await screen.findByText('MITMRule.add_rule')).closest('button')).toBeDisabled()
    fireEvent.click(await screen.findByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    expect(screen.getByText('MITMRule.add_rule').closest('button')).toBeEnabled()
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    expect(warn).toHaveBeenCalledWith('MITMRule.local_unavailable')
    await act(async () => resolveLocal({ Rules: baseRules }))
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    expect(await screen.findByText('MITMRule.merge')).toBeInTheDocument()
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('1:Cloud')
  })

  it('云端保存失败时保留编辑并阻止误下载', async () => {
    await renderDrawer()
    vi.mocked(cloud.saveCloudRules).mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByText('MITMRule.cloud_rules'))
    await screen.findByText('1:Cloud')
    fireEvent.click(screen.getByText('MITMRule.add_rule'))
    fireEvent.click(screen.getByTestId('fake-rule-modal-save'))
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(failed).toHaveBeenCalled())
    fireEvent.click(screen.getByLabelText('MITMRule.download'))
    expect(warn).toHaveBeenCalledWith('MITMRule.save_before_download')
    expect(screen.getByTestId('fake-table-rows')).toHaveTextContent('RULE:')
  })
})

describe('MITMRule 表格状态联动', () => {
  it('切换颜色筛选后清空全选与选中，批量删除只作用于可见行', async () => {
    const table = await renderRuleTable()
    expect(screen.queryByText('MITMRule.cloud_rules')).not.toBeInTheDocument()
    expect(table.batchButton()).toBeDisabled()

    table.selectAll()
    await waitFor(() => expect(table.isAll()).toBe('true'))
    expect(table.batchButton()).toBeEnabled()

    // 全选后切换筛选：选中与全选必须被清空（否则批量操作会命中被隐藏的行）
    table.filterRed()
    await waitFor(() => expect(table.rows()).toBe('1:R1,3:R3'))
    expect(table.isAll()).toBe('false')
    expect(table.batchButton()).toBeDisabled()

    // 在筛选后的可见行上重新全选，批量删除仅删除可见的红色规则
    table.selectAll()
    await waitFor(() => expect(table.batchButton()).toBeEnabled())
    await openBatchMenuAndClick('YakitButton.delete')
    // 红色筛选仍生效时可见行为空（红色规则已删除）
    await waitFor(() => expect(table.rows()).toBe(''))
    // 清除筛选后确认隐藏的蓝色规则未被批量删除
    fireEvent.click(screen.getByTestId('fake-filter-clear'))
    await waitFor(() => expect(table.rows()).toBe('2:R2,4:R4'))
  })

  it('切换筛选后批量禁用只作用于可见行', async () => {
    const table = await renderRuleTable()

    table.filterRed()
    await waitFor(() => expect(table.rows()).toBe('1:R1,3:R3'))
    table.selectAll()
    await waitFor(() => expect(table.batchButton()).toBeEnabled())

    await openBatchMenuAndClick('YakitButton.disable')
    // 清除筛选后可见全量：被禁用的红色规则沉底，隐藏的蓝色规则不受影响
    fireEvent.click(screen.getByTestId('fake-filter-clear'))
    await waitFor(() => expect(table.rows()).toBe('2:R2,4:R4,1:R1,3:R3'))
  })

  it('清空搜索关键词后保留颜色列筛选', async () => {
    const table = await renderRuleTable()

    table.filterRed()
    await waitFor(() => expect(table.rows()).toBe('1:R1,3:R3'))

    // 搜索命中 R2/R3，叠加红色筛选后仅剩 R3（搜索框需等待防抖 resize 后渲染）
    const search = await screen.findByTestId('rule-search')
    fireEvent.change(search, { target: { value: 'keyword' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => expect(table.rows()).toBe('3:R3'))

    // 清空关键词：搜索态退出，但颜色筛选保留
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => expect(table.rows()).toBe('1:R1,3:R3'))
    expect((screen.getByTestId('rule-search') as HTMLInputElement).value).toBe('')
  })

  it('编辑中的规则被移除后保存：提示规则已变化、列表不变且弹窗保持打开', async () => {
    const table = await renderRuleTable()

    fireEvent.click(screen.getByTestId('fake-edit-rule'))
    expect(screen.getByTestId('fake-rule-modal-open')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('fake-delete-rule'))
    await waitFor(() => expect(table.rows()).toBe('2:R2,3:R3,4:R4'))

    fireEvent.click(screen.getByTestId('fake-rule-modal-save'))
    await waitFor(() => expect(failed).toHaveBeenCalledWith('MITMRule.save_rule_not_found_tip'))

    expect(table.rows()).toBe('2:R2,3:R3,4:R4')
    expect(screen.getByTestId('fake-rule-modal-open')).toBeInTheDocument()
  })
})
