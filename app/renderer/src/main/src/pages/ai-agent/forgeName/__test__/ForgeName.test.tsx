import { act, fireEvent, render, screen } from '@testing-library/react'
import type * as AhooksModule from 'ahooks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// ForgeName.tsx 模块顶层解构 window.require('electron')，必须在 import 被测模块之前挂上
vi.hoisted(() => {
  const w = window as unknown as { require: (id: string) => unknown }
  w.require = (id: string) => {
    if (id === 'electron') return { ipcRenderer: { invoke: vi.fn(), on: vi.fn(), removeAllListeners: vi.fn() } }
    throw new Error(`Unexpected require: ${id}`)
  }
})
// 捕获 ImportExportModal 收到的 props（extra / renderForm / formProps / onSubmitForm）
const modalPropsRef = vi.hoisted(() => ({ current: null as any }))
vi.mock('@/components/ImportExportModal/ImportExportModal', async () => {
  const { Form } = await import('antd')
  return {
    default: function MockImportExportModal(props: any) {
      const [form] = Form.useForm()
      modalPropsRef.current = { ...props, form }
      return (
        <Form form={form} {...props.formProps}>
          {props.renderForm(form)}
        </Form>
      )
    },
  }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/openWebsite', () => ({ openABSFileLocated: vi.fn() }))
vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof AhooksModule>()),
  useInViewport: () => [true],
}))
vi.mock('@/pages/pluginHub/pluginHubList/funcTemplate', () => ({
  HubGridList: ({ data, gridNode }: React.ComponentProps<typeof HubGridList<AIForge>>) =>
    data.map((item, index) => gridNode({ data: item, index })),
  HubGridOpt: ({ info, onCheck, checked }: React.ComponentProps<typeof HubGridOpt>) => (
    <button onClick={() => onCheck(info, !checked)}>{info.ForgeName}</button>
  ),
}))
vi.mock('../../grpc', () => ({
  grpcDeleteAIForge: vi.fn(),
  grpcGetAIForge: vi.fn(),
  grpcQueryAIForge: vi.fn(),
}))
const getToolList = vi.hoisted(() => vi.fn())
vi.mock('../../aiToolList/utils', () => ({ grpcGetAIToolList: getToolList }))
vi.mock('../../defaultConstant', () => ({
  AIForgeListDefaultPagination: { Page: 1, Limit: 20, OrderBy: 'created_at', Order: 'desc' },
  defaultExportAIForgeRequest: {
    ForgeNames: [],
    TargetPath: '',
    OutputName: '',
    ToolNames: [],
    Password: '',
    Filter: {},
  },
  ReActChatEventEnum: {},
}))
vi.mock('@/components/yakitUI/YakitForm/YakitForm', () => ({ YakitFormDragger: () => null }))
vi.mock('@/components/TableVirtualResize/YakitProtoCheckbox/YakitProtoCheckbox', () => ({
  YakitProtoCheckbox: () => null,
}))

import { BatchExportAIforge, ImportAIforge } from '../ForgeName'
import type { BatchExportAIforgeRef, ImportAIforgeRef } from '../type'
import AIForgePage from '@/pages/aiForge/AIForge'
import type { HubGridList, HubGridOpt } from '@/pages/pluginHub/pluginHubList/funcTemplate'
import type { AIForge } from '../../type/forge'
import { grpcQueryAIForge } from '../../grpc'
import { yakitNotify } from '@/utils/notification'

/** 从 renderForm() 的 JSX 树里按 Form.Item name / 组件特征取元素 */
const findFormItem = (name: string) => {
  const children = modalPropsRef.current.renderForm().props.children as any[]
  return children.find((c) => c?.props?.name === name || c?.props?.formItemProps?.name === name)
}

const renderExportModal = (isTool?: boolean) => {
  const ref: { current: BatchExportAIforgeRef | null } = { current: null }
  render(<BatchExportAIforge ref={ref} isTool={isTool} />)
  return ref
}

const renderImportModal = (isTool?: boolean, onSuccess?: () => void) => {
  const ref: { current: ImportAIforgeRef | null } = { current: null }
  render(<ImportAIforge ref={ref} isTool={isTool} onSuccess={onSuccess} />)
  return ref
}

describe('ForgeName 导入导出弹窗 isTool 分支', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }))
    vi.clearAllMocks()
    modalPropsRef.current = null
  })

  it('isTool 导出：apiKey/title 切到工具，且带入 ToolNames 时为必填', () => {
    const ref = renderExportModal(true)
    act(() => {
      ref.current?.open({ ToolNames: ['tool-a'], OutputName: 'x' })
    })
    const props = modalPropsRef.current
    expect(props.extra.apiKey).toBe('ExportAITool')
    expect(props.extra.type).toBe('export')
    expect(props.extra.title).toBe('ForgeName.exportTool')
    expect(props.formProps.initialValues.ToolNames).toEqual(['tool-a'])
    expect(props.getProgressValue({ Percent: 100, MessageType: 'info' })).toBe(1)

    const toolItem = findFormItem('ToolNames')
    expect(toolItem.props.rules[0].required).toBe(true)
  })

  it('isTool 全选入口（Filter）：ToolNames 非必填，提交参数保留 Filter', () => {
    const ref = renderExportModal(true)
    act(() => {
      ref.current?.open({ Filter: { Keyword: 'kw', OnlyFavorites: true } })
    })
    const props = modalPropsRef.current
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(props.extra.apiKey).toBe('ExportAITool')
    expect(props.formProps.initialValues.ToolNames).toEqual([])

    const toolItem = findFormItem('ToolNames')
    expect(toolItem.props.rules[0].required).toBe(false)

    const merged = props.onSubmitForm({ OutputName: 'n', ToolNames: [], Password: '' })
    expect(merged).toMatchObject({ OutputName: 'n', Filter: { Keyword: 'kw', OnlyFavorites: true } })
  })

  it('默认（技能）导出：apiKey/title 保持 Forge 语义，ToolNames 不强制', () => {
    const ref = renderExportModal()
    act(() => {
      ref.current?.open({ ForgeNames: ['f1'], ToolNames: ['t1'] })
    })
    const props = modalPropsRef.current
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(props.extra.apiKey).toBe('ExportAIForge')
    expect(props.extra.title).toBe('ForgeName.exportForge')
    expect(props.getProgressValue({ Percent: 50, MessageType: 'info' })).toBe(0.5)
    expect(props.getProgressValue({ Percent: 100, MessageType: 'info' })).toBe(0.99)
    expect(props.getProgressValue({ Percent: 200, MessageType: 'info' })).toBe(0.99)
    expect(props.getProgressValue({ Percent: 100, MessageType: 'success' })).toBe(1)

    const toolItem = findFormItem('ToolNames')
    expect(toolItem.props.rules[0].required).toBe(false)
  })

  it('技能库只选一个技能点击批量导出时，也能附带所有工具且不扩大技能范围', async () => {
    vi.mocked(grpcQueryAIForge).mockImplementation(async ({ Pagination }) => ({
      Pagination,
      Total: 2,
      Data: [
        { Id: 1, ForgeName: 'f1', ForgeType: 'skillmd' },
        { Id: 2, ForgeName: 'f2', ForgeType: 'skillmd' },
      ],
    }))
    render(<AIForgePage pageId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: 'f1' }))
    fireEvent.click(screen.getByRole('button', { name: '批量导出' }))
    const checkbox = screen.getByRole('checkbox', { name: 'ForgeName.exportAllTools' })
    expect(checkbox).not.toBeChecked()
    fireEvent.click(checkbox)
    getToolList.mockResolvedValueOnce({ Tools: [{ Name: 'a' }, { Name: 'b' }], Pagination: { Page: 1 }, Total: 2 })
    const values = { OutputName: 'skills' }
    await modalPropsRef.current.onBeforeSubmit(values)
    expect(modalPropsRef.current.onSubmitForm(values)).toMatchObject({ ForgeNames: ['f1'], ToolNames: ['a', 'b'] })
  })

  it('部分技能批量导出时取消勾选保留手选工具，重新打开默认不勾选', async () => {
    const ref = renderExportModal()
    const openBatch = () => act(() => ref.current?.open({ ForgeNames: ['f1', 'f2'] }, 'batch'))
    openBatch()
    const checkbox = screen.getByRole('checkbox', { name: 'ForgeName.exportAllTools' })
    expect(checkbox).not.toBeChecked()
    const { form } = modalPropsRef.current
    act(() => form.setFieldsValue({ OutputName: 'skills', ToolNames: ['a', 'b'] }))
    fireEvent.click(checkbox)
    expect(screen.getByRole('combobox')).toBeDisabled()
    fireEvent.click(checkbox)
    expect(screen.getByRole('combobox')).toBeEnabled()
    const values = form.getFieldsValue()
    await modalPropsRef.current.onBeforeSubmit(values)
    expect(modalPropsRef.current.onSubmitForm(values).ToolNames).toEqual(['a', 'b'])
    expect(modalPropsRef.current.getProgressValue({ Percent: 150, MessageType: 'info' })).toBe(0.99)
    expect(getToolList).not.toHaveBeenCalled()

    fireEvent.click(checkbox)
    act(() => modalPropsRef.current.onFinished(false))
    act(() => ref.current?.open({ ForgeNames: ['f1'] }))
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('combobox')).toBeEnabled()
    act(() => modalPropsRef.current.onFinished(false))
    openBatch()
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('搜索后全选技能，勾选时一次查询所有工具，仅覆盖本次提交', async () => {
    const ref = renderExportModal()
    act(() => ref.current?.open({ Filter: { Keyword: 'skill' } }, 'batch'))
    const { form } = modalPropsRef.current
    act(() => form.setFieldsValue({ OutputName: 'skills', ToolNames: ['a'] }))
    fireEvent.click(screen.getByRole('checkbox'))
    getToolList.mockResolvedValueOnce({
      Tools: [{ Name: 'a' }, { Name: 'b' }, { Name: 'c' }],
      Pagination: { Page: 1 },
      Total: '3',
    })
    const values = form.getFieldsValue()
    await modalPropsRef.current.onBeforeSubmit(values)
    expect(getToolList).toHaveBeenCalledTimes(1)
    expect(getToolList.mock.calls[0][0]).toMatchObject({
      Query: '',
      ToolName: '',
      OnlyFavorites: false,
      Pagination: { Page: 1, Limit: -1 },
    })
    expect(modalPropsRef.current.onSubmitForm(values)).toMatchObject({
      ToolNames: ['a', 'b', 'c'],
      Filter: { Keyword: 'skill' },
    })
    expect(form.getFieldValue('ToolNames')).toEqual(['a'])
    expect(modalPropsRef.current.getProgressValue({ Percent: 150, MessageType: 'info' })).toBe(0.99)
    expect(modalPropsRef.current.getProgressValue({ Percent: 100, MessageType: 'success' })).toBe(1)
  })

  it('工具库为空时仍可导出技能', async () => {
    const ref = renderExportModal()
    act(() => ref.current?.open({ Filter: {} }, 'batch'))
    fireEvent.click(screen.getByRole('checkbox'))
    getToolList.mockResolvedValueOnce({ Tools: [], Pagination: { Page: 1 }, Total: '0' })
    const values = { OutputName: 'skills' }
    await modalPropsRef.current.onBeforeSubmit(values)
    expect(modalPropsRef.current.onSubmitForm(values).ToolNames).toEqual([])
  })

  it.each([
    { Tools: [], Pagination: null, Total: 0 },
    { Tools: [{ Name: 'a' }], Pagination: { Page: 1 }, Total: 2 },
    { Tools: [{ Name: 'a' }, { Name: 'a' }], Pagination: { Page: 1 }, Total: 2 },
  ])('获取工具列表不完整时中止导出 %o', async (response) => {
    const ref = renderExportModal()
    act(() => ref.current?.open({ Filter: {} }, 'batch'))
    fireEvent.click(screen.getByRole('checkbox'))
    getToolList.mockResolvedValueOnce(response)
    await expect(modalPropsRef.current.onBeforeSubmit({ OutputName: 'skills' })).rejects.toThrow(
      'ForgeName.incompleteToolList',
    )
  })

  it('查询工具请求失败时中止导出，不重试分页查询', async () => {
    const ref = renderExportModal()
    act(() => ref.current?.open({ Filter: {} }, 'batch'))
    fireEvent.click(screen.getByRole('checkbox'))
    getToolList.mockRejectedValueOnce(new Error('query failed'))
    await expect(modalPropsRef.current.onBeforeSubmit({ OutputName: 'skills' })).rejects.toThrow('query failed')
    expect(getToolList).toHaveBeenCalledTimes(1)
  })

  it('isTool 导入：apiKey 切到工具，文件选择限定为文件', () => {
    const ref = renderImportModal(true)
    act(() => {
      ref.current?.open()
    })
    const props = modalPropsRef.current
    expect(props.extra.apiKey).toBe('ImportAITool')
    expect(props.extra.type).toBe('import')
    expect(props.extra.title).toBe('ForgeName.importTool')

    const dragger = findFormItem('InputPath')
    expect(dragger.props.selectType).toBe('file')
    expect(dragger.props.formItemProps.name).toBe('InputPath')
  })

  it('默认（技能）导入：apiKey 保持 Forge，文件选择为 all', () => {
    const ref = renderImportModal()
    act(() => {
      ref.current?.open()
    })
    const props = modalPropsRef.current
    expect(props.extra.apiKey).toBe('ImportAIForge')
    expect(props.extra.title).toBe('ForgeName.importForge')

    const dragger = findFormItem('InputPath')
    expect(dragger.props.selectType).toBe('all')
  })

  it('导入完成回调：成功时触发 onSuccess 并提示', () => {
    const onSuccess = vi.fn()
    const ref = renderImportModal(true, onSuccess)
    act(() => {
      ref.current?.open()
    })
    act(() => {
      modalPropsRef.current.onFinished(true)
    })
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(yakitNotify).toHaveBeenCalledWith('success', 'YakitNotification.imported')
  })
})
