import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NetWorkApi, tokenOverdue } from '@/services/fetch'
import { yakitDialog, yakitShell, yakitUpload } from '@/services/electronBridge'
import { showYakitModal, YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { yakitNotify } from '@/utils/notification'
import { SystemInfo } from '@/constants/hardware'
import { startShortcutKeyMonitor, stopShortcutKeyMonitor } from '@/utils/globalShortcutKey/utils'
import emiter from '@/utils/eventBus/eventBus'
import { LicenseAdminPage } from '../LicenseAdminPage'

vi.hoisted(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
})
const userInfo = vi.hoisted(() => ({ isLogin: true, platform: 'online', role: 'licenseAdmin' }))
const shortcuts = vi.hoisted(() => ({ removePage: { keys: ['ctrl-cmd', 'W'] } }))
vi.mock('@/utils/globalShortcutKey/events/pageMaps', () => ({
  pageEventMaps: { global: { getEvents: () => shortcuts } },
}))
vi.mock('@/constants/hardware', () => ({ SystemInfo: { system: 'Windows_NT' } }))
vi.mock('@/store', () => ({ useStore: (select) => select({ userInfo }) }))
vi.mock('@/services/fetch', () => ({ NetWorkApi: vi.fn(), tokenOverdue: vi.fn() }))
vi.mock('@/services/electronBridge', () => ({
  yakitUpload: { activateLicenseBatch: vi.fn() },
  yakitDialog: { saveFileSystemDialog: vi.fn(), writeFile: vi.fn() },
  yakitShell: { openSpecifiedFile: vi.fn() },
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', async () => {
  const { default: zh } = await import('@/locales/zh/admin.json')
  const t = (key: string, values?: Record<string, string | number>) => {
    if (!values && !key.startsWith('BatchLicense.template') && key !== 'BatchLicense.fileHint') return key
    const [group, name] = key.split('.')
    const message: string = zh[group]?.[name] ?? key
    return message.replace(/{{(\w+)}}/g, (_, field) => String(values?.[field]))
  }
  return { useI18nNamespaces: () => ({ t }) }
})
vi.mock('@/components/yakitUI/YakitInputNumber/YakitInputNumber', () => ({ YakitInputNumber: () => null }))
vi.mock('@/components/yakitUI/YakitDatePicker/YakitDatePicker', () => ({ YakitDatePicker: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: vi.fn(),
  YakitModalConfirm: vi.fn(),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: ({ open, children, onCancel }) =>
    open && (
      <div role="dialog">
        {children}
        <button onClick={onCancel}>dismiss</button>
      </div>
    ),
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  CopyComponents: ({ copyText }: { copyText: string }) => <button>copy {copyText}</button>,
}))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({ YakitEmpty: () => null }))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', async () => ({ YakitSelect: (await import('antd')).Select }))
vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: ({ extra, data, columns }) => (
    <>
      {extra}
      {data[0] && (
        <div data-testid="row-actions">{columns.find((c) => c.dataKey === 'action').render(null, data[0])}</div>
      )}
    </>
  ),
}))

const company = {
  id: 7,
  company: 'Demo Co',
  maxUser: 15,
  useActivationNum: 1,
  maxActivationNum: 10,
  durationDate: new Date(2030, 4, 17).getTime() / 1000,
}
const secondCompany = { ...company, id: 8, company: 'Second Co', useActivationNum: 0, maxActivationNum: 5, maxUser: 2 }
const companyList = { data: [company, secondCompany], pagemeta: { page: 1, limit: 20, total: 2, total_page: 1 } }
const upload = vi.mocked(yakitUpload.activateLicenseBatch)
const save = vi.mocked(yakitDialog.saveFileSystemDialog)
const write = vi.mocked(yakitDialog.writeFile)
const reveal = vi.mocked(yakitShell.openSpecifiedFile)
const confirm = vi.mocked(YakitModalConfirm)
const destroyConfirm = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  SystemInfo.system = 'Windows_NT'
  shortcuts.removePage.keys = ['ctrl-cmd', 'W']
  for (const mock of [upload, save, write, reveal, vi.mocked(NetWorkApi)]) mock.mockReset()
  confirm.mockReturnValue({ destroy: destroyConfirm })
  Object.assign(userInfo, { isLogin: true, platform: 'online', role: 'licenseAdmin' })
  vi.mocked(NetWorkApi).mockImplementation(async ({ url }) => {
    if (url === 'license/activation') return 'example-response'
    return companyList
  })
})

async function select(label: string, text: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }))
  const option = await screen.findByText(text, { selector: '.ant-select-item-option-content' })
  await act(async () => {
    fireEvent.click(option)
  })
}

async function openForm(entry: string, version: string) {
  const view = render(<LicenseAdminPage />)
  fireEvent.click(screen.getByText(entry))
  await select('LicenseAdminPage.companyName', company.company)
  await select('CreateLicense.version', 'CreateLicense.' + version)
  return view
}

function submitSingle() {
  fireEvent.change(screen.getByPlaceholderText('CreateLicense.inputApplicationCode'), { target: { value: 'sample' } })
  fireEvent.click(screen.getByRole('button', { name: 'YakitButton.confirm' }))
}

it.each(['LicenseAdminPage.generateLicense', 'BatchLicense.title'])('%s 切换企业时更新授权摘要', async (entry) => {
  render(<LicenseAdminPage />)
  fireEvent.click(screen.getByText(entry))
  expect(screen.queryByText(/License 已使用/)).not.toBeInTheDocument()
  await select('LicenseAdminPage.companyName', company.company)
  expect(screen.getByText('License 已使用 1 / 10 · 授权用户数 15 · 有效期至 2030-05-17')).toBeInTheDocument()
  await select('LicenseAdminPage.companyName', secondCompany.company)
  expect(screen.getByText('License 已使用 0 / 5 · 授权用户数 2 · 有效期至 2030-05-17')).toBeInTheDocument()
  expect(NetWorkApi).toHaveBeenCalledTimes(2)
})

describe('企业搜索与分页', () => {
  async function openCompanySearch() {
    render(<LicenseAdminPage />)
    fireEvent.click(screen.getByText('BatchLicense.title'))
    const input = screen.getByRole('combobox', { name: 'LicenseAdminPage.companyName' })
    fireEvent.mouseDown(input)
    await screen.findByText(company.company, { selector: '.ant-select-item-option-content' })
    vi.mocked(NetWorkApi).mockClear()
    return input
  }

  it('先前的搜索结果晚到时保留最新的企业列表', async () => {
    const input = await openCompanySearch()
    const earlier = Promise.withResolvers<{ data: (typeof company)[] }>()
    vi.mocked(NetWorkApi)
      .mockReturnValueOnce(earlier.promise)
      .mockResolvedValueOnce({ data: [secondCompany] })
    fireEvent.change(input, { target: { value: 'C' } })
    fireEvent.change(input, { target: { value: 'Co' } })
    expect(NetWorkApi).toHaveBeenCalledTimes(2)
    expect(NetWorkApi).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ keywords: 'Co', page: 1 }) }),
    )
    await waitFor(() => expect(screen.queryByText(company.company)).not.toBeInTheDocument())
    await act(async () => earlier.resolve({ data: [company] }))
    expect(screen.getByText(secondCompany.company, { selector: '.ant-select-item-option-content' })).toBeInTheDocument()
    expect(screen.queryByText(company.company)).not.toBeInTheDocument()
  })

  it('触底追加同一关键词的下一页，加载中和末页不重复请求', async () => {
    const input = await openCompanySearch()
    const pagemeta = { page: 1, limit: 20, total: 21, total_page: 2 }
    const next = Promise.withResolvers<{ data: (typeof company)[]; pagemeta: typeof pagemeta }>()
    vi.mocked(NetWorkApi)
      .mockResolvedValueOnce({ data: [company], pagemeta })
      .mockReturnValueOnce(next.promise)
    fireEvent.change(input, { target: { value: 'Co' } })
    await waitFor(() => expect(screen.queryByText(secondCompany.company)).not.toBeInTheDocument())
    const list = document.querySelector('.rc-virtual-list-holder')!
    Object.defineProperties(list, { offsetHeight: { value: 100 }, scrollHeight: { value: 300 } })
    fireEvent.scroll(list, { target: { scrollTop: 200 } })
    fireEvent.scroll(list)
    expect(NetWorkApi).toHaveBeenCalledTimes(2)
    expect(NetWorkApi).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ keywords: 'Co', page: 2, limit: 20 }) }),
    )
    await act(async () => next.resolve({ data: [secondCompany], pagemeta: { ...pagemeta, page: 2 } }))
    expect(screen.getByText(company.company, { selector: '.ant-select-item-option-content' })).toBeInTheDocument()
    expect(screen.getByText(secondCompany.company, { selector: '.ant-select-item-option-content' })).toBeInTheDocument()
    fireEvent.scroll(list, { target: { scrollTop: 200 } })
    expect(NetWorkApi).toHaveBeenCalledTimes(2)
  })
})

describe('单条生成 License', () => {
  it.each([
    ['enterpriseEdition', { company_version: 'EnpriTrace' }],
    ['portableEdition', { company_version: 'EnpriTraceAgent' }],
    ['distributed', { format: 'legion-v2', products: 'scan_center,ssa' }],
  ] as const)('顶部入口 %s 保留参数、复制结果并刷新', async (version, params) => {
    await openForm('LicenseAdminPage.generateLicense', version)
    if (version === 'distributed') {
      await select('CreateLicense.featureModule', 'CreateLicense.hostScan')
      fireEvent.click(
        await screen.findByText('CreateLicense.codeAudit', { selector: '.ant-select-item-option-content' }),
      )
    }
    submitSingle()
    await waitFor(() => expect(showYakitModal).toHaveBeenCalledOnce())
    expect(NetWorkApi).toHaveBeenCalledWith({
      method: 'post',
      url: 'license/activation',
      data: { company: company.company, maxUser: 15, license: 'sample', ...params },
    })
    expect(NetWorkApi).toHaveBeenLastCalledWith({
      method: 'get',
      url: 'company/license/config',
      params: expect.objectContaining({ page: 1 }),
    })
    render(<>{vi.mocked(showYakitModal).mock.calls[0][0].content as ReactNode}</>)
    expect(screen.getByRole('button', { name: 'copy example-response' })).toBeInTheDocument()
  })

  it('行内入口锁定企业并使用最新授权用户数', async () => {
    render(<LicenseAdminPage />)
    const actions = await screen.findByTestId('row-actions')
    const pending = Promise.withResolvers<{ data: (typeof company)[] }>()
    vi.mocked(NetWorkApi).mockReturnValueOnce(pending.promise)
    fireEvent.click(actions.querySelector('svg')!)
    expect(screen.getByRole('button', { name: 'YakitButton.confirm' })).toBeDisabled()
    expect(screen.queryByText(/授权用户数 15/)).not.toBeInTheDocument()
    await act(async () => pending.resolve({ data: [{ ...company, maxUser: 35 }] }))
    expect(await screen.findByText(company.company)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'LicenseAdminPage.companyName' })).toBeDisabled()
    expect(screen.getByText('License 已使用 1 / 10 · 授权用户数 35 · 有效期至 2030-05-17')).toBeInTheDocument()
    await select('CreateLicense.version', 'CreateLicense.enterpriseEdition')
    submitSingle()
    await waitFor(() => expect(showYakitModal).toHaveBeenCalledOnce())
    expect(NetWorkApi).toHaveBeenCalledWith({
      method: 'post',
      url: 'license/activation',
      data: expect.objectContaining({ company: company.company, maxUser: 35 }),
    })
  })

  it.each([
    { scenario: '未匹配到 ID', data: [secondCompany], total: 101 },
    { scenario: '空列表', data: [], total: 0 },
  ])('行内核验返回 $scenario 时沿用原企业，仅查询一次且不显示旧额度', async ({ data, total }) => {
    render(<LicenseAdminPage />)
    const actions = await screen.findByTestId('row-actions')
    vi.mocked(NetWorkApi)
      .mockClear()
      .mockResolvedValueOnce({ data, pagemeta: { page: 1, limit: 100, total, total_page: Math.ceil(total / 100) } })
    fireEvent.click(actions.querySelector('svg')!)
    expect(await screen.findByText('CreateLicense.configFallback')).toBeInTheDocument()
    expect(screen.queryByText(/License 已使用/)).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'LicenseAdminPage.companyName' })).toBeDisabled()
    expect(NetWorkApi).toHaveBeenCalledOnce()
    expect(NetWorkApi).toHaveBeenCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ keywords: company.company, page: 1, limit: 100 }) }),
    )
    await select('CreateLicense.version', 'CreateLicense.enterpriseEdition')
    submitSingle()
    await waitFor(() => expect(showYakitModal).toHaveBeenCalledOnce())
    expect(NetWorkApi).toHaveBeenCalledWith({
      method: 'post',
      url: 'license/activation',
      data: expect.objectContaining({ company: company.company, maxUser: company.maxUser }),
    })
  })

  it('行内核验同名不同 ID 时提示重新选择，不能向该企业生成 License', async () => {
    render(<LicenseAdminPage />)
    const actions = await screen.findByTestId('row-actions')
    vi.mocked(NetWorkApi)
      .mockClear()
      .mockResolvedValueOnce({ data: [{ ...secondCompany, company: company.company }] })
    fireEvent.click(actions.querySelector('svg')!)
    expect(await screen.findByText('CreateLicense.configConflict')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'YakitButton.confirm' })).toBeDisabled()
    expect(screen.queryByText(/License 已使用/)).not.toBeInTheDocument()
    expect(NetWorkApi).toHaveBeenCalledOnce()
  })

  it.each([{}, { data: null }, { ok: false, data: [] }, { data: [{}] }, { data: [{ ...company, maxUser: null }] }])(
    '行内核验响应异常时不按空列表处理 %#',
    async (response) => {
      render(<LicenseAdminPage />)
      const actions = await screen.findByTestId('row-actions')
      vi.mocked(NetWorkApi).mockResolvedValueOnce(response)
      fireEvent.click(actions.querySelector('svg')!)
      expect(await screen.findByText('YakitButton.retry')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'YakitButton.confirm' })).toBeDisabled()
      expect(screen.queryByText('CreateLicense.configFallback')).not.toBeInTheDocument()
    },
  )

  it('原记录不完整时即使核验返回空列表也不能提交', async () => {
    vi.mocked(NetWorkApi)
      .mockResolvedValueOnce({ ...companyList, data: [{ ...company, maxUser: null }] })
      .mockResolvedValueOnce({ data: [] })
    render(<LicenseAdminPage />)
    const actions = await screen.findByTestId('row-actions')
    fireEvent.click(actions.querySelector('svg')!)
    expect(await screen.findByText('YakitButton.retry')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'YakitButton.confirm' })).toBeDisabled()
  })

  it('行内核验请求失败时禁用提交，手动重试命中才恢复最新摘要', async () => {
    render(<LicenseAdminPage />)
    const actions = await screen.findByTestId('row-actions')
    vi.mocked(NetWorkApi)
      .mockClear()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: [{ ...company, maxUser: 35 }] })
    fireEvent.click(actions.querySelector('svg')!)
    const submit = screen.getByRole('button', { name: 'YakitButton.confirm' })
    const retry = await screen.findByText('YakitButton.retry')
    const firstPage = expect.objectContaining({
      params: expect.objectContaining({ keywords: company.company, page: 1, limit: 100 }),
    })
    expect(NetWorkApi).toHaveBeenCalledOnce()
    expect(NetWorkApi).toHaveBeenCalledWith(firstPage)
    expect(submit).toBeDisabled()
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String))
    expect(screen.queryByText(/License 已使用/)).not.toBeInTheDocument()
    fireEvent.click(retry)
    await waitFor(() => expect(submit).toBeEnabled())
    expect(NetWorkApi).toHaveBeenCalledTimes(2)
    expect(NetWorkApi).toHaveBeenLastCalledWith(firstPage)
    expect(screen.getByText(/授权用户数 35/)).toBeInTheDocument()
  })

  it('旧单条请求返回后保留新打开的批量弹窗', async () => {
    await openForm('LicenseAdminPage.generateLicense', 'enterpriseEdition')
    const pending = Promise.withResolvers<string>()
    vi.mocked(NetWorkApi).mockReturnValueOnce(pending.promise)
    submitSingle()
    await waitFor(() => expect(NetWorkApi).toHaveBeenCalledWith(expect.objectContaining({ url: 'license/activation' })))
    fireEvent.click(screen.getByText('dismiss'))
    fireEvent.click(screen.getByText('BatchLicense.title'))
    const input = screen.getByLabelText('BatchLicense.file')
    await act(async () => pending.resolve('delayed-response'))
    expect(input).toBeInTheDocument()
  })
})

describe('申请码模板', () => {
  const filePath = 'D:/测试目录/自定义名称.xlsx'

  async function openTemplate() {
    render(<LicenseAdminPage />)
    fireEvent.click(screen.getByText('BatchLicense.title'))
    const button = screen.getByRole('button', { name: 'BatchLicense.downloadTemplate' })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(save).toHaveBeenCalledOnce()
    return button
  }

  it('另存为后等待模板写入成功再定位用户指定的文件', async () => {
    save.mockResolvedValueOnce({ canceled: false, filePath })
    const writing = Promise.withResolvers<string>()
    write.mockReturnValueOnce(writing.promise)
    const button = await openTemplate()
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultPath: expect.stringMatching(/^License申请码模板_\d{8}_\d{6}\.xlsx$/),
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      }),
    )
    await waitFor(() => expect(write).toHaveBeenCalledWith({ route: filePath, data: expect.any(Uint8Array) }))
    fireEvent.click(button)
    expect(save).toHaveBeenCalledOnce()
    expect(reveal).not.toHaveBeenCalled()
    await act(async () => writing.resolve('success'))
    expect(reveal).toHaveBeenCalledExactlyOnceWith(filePath)
    expect(upload).not.toHaveBeenCalled()
  })

  it('取消另存为不写入、不定位', async () => {
    save.mockResolvedValueOnce({ canceled: true })
    await openTemplate()
    expect(write).not.toHaveBeenCalled()
    expect(reveal).not.toHaveBeenCalled()
  })

  it.each(['fail', 'throw'])('写入失败 %s 时不定位，可再次下载', async (failure) => {
    save.mockResolvedValueOnce({ canceled: false, filePath })
    if (failure === 'fail') write.mockResolvedValueOnce('fail')
    else write.mockRejectedValueOnce(new Error('disk full'))
    const button = await openTemplate()
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String)))
    expect(write).toHaveBeenCalledOnce()
    expect(reveal).not.toHaveBeenCalled()
    expect(button).toBeEnabled()
  })

  it('定位失败时保留保存结果并提示实际路径', async () => {
    save.mockResolvedValueOnce({ canceled: false, filePath })
    write.mockResolvedValueOnce('success')
    reveal.mockRejectedValueOnce(new Error('failed to reveal'))
    await openTemplate()
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('warning', expect.stringContaining(filePath)))
    expect(write).toHaveBeenCalledOnce()
    expect(reveal).toHaveBeenCalledExactlyOnceWith(filePath)
  })
})

const original = Uint8Array.of(0x50, 0x4b, 3, 4, 0xff)
const result = Uint8Array.of(0x50, 0x4b, 3, 4, 0x80, 0)

function chooseFile(...files: File[]) {
  fireEvent.change(screen.getByLabelText('BatchLicense.file'), { target: { files } })
}

async function openBatch(version = 'enterpriseEdition') {
  const view = await openForm('BatchLicense.title', version)
  const file = new File([original], 'demo.xlsx')
  file.arrayBuffer = async () => original.buffer
  chooseFile(file)
  return { file, view }
}

async function waitForSaveButton() {
  const button = (await screen.findByText('BatchLicense.saveAgain')).closest('button')!
  await waitFor(() => {
    expect(button).toBeEnabled()
    expect(button).not.toHaveClass('ant-btn-loading')
  })
  return button
}

function pressCloseShortcut() {
  return fireEvent.keyDown(document.body, { key: 'w', code: 'KeyW', ctrlKey: true })
}

describe('批量激活 License', () => {
  it.each([
    ['superAdmin', 'online', true, true],
    ['admin', 'online', true, false],
    ['licenseAdmin', 'company', true, false],
    ['licenseAdmin', 'online', false, false],
  ] as const)('按角色 %s、平台 %s 和登录状态 %s 限制入口', async (role, platform, isLogin, visible) => {
    Object.assign(userInfo, { role, platform, isLogin })
    render(<LicenseAdminPage />)
    await screen.findByTestId('row-actions')
    expect(!!screen.queryByText('BatchLicense.title')).toBe(visible)
  })

  it('移除底部额度及隐私提示，文件校验与移除均不会发起上传', async () => {
    await openBatch()
    expect(screen.queryByText('BatchLicense.quotaHint')).not.toBeInTheDocument()
    expect(screen.queryByText('BatchLicense.privacy')).not.toBeInTheDocument()
    expect(screen.getByText('最多 1000 条，文件不超过 10 MB。')).toBeInTheDocument()
    fireEvent.click(screen.getByText('YakitButton.remove'))
    const submit = screen.getByText('BatchLicense.submit').closest('button')
    expect(submit).toBeDisabled()
    const valid = new File(['a'], 'sample.XLSX')
    Object.defineProperty(valid, 'size', { value: 10 * 1024 * 1024 })
    const large = new File(['a'], 'large.xlsx')
    Object.defineProperty(large, 'size', { value: 10 * 1024 * 1024 + 1 })
    for (const files of [[new File([], 'empty.xlsx')], [new File(['x'], 'test.xls')], [large], [valid, valid]]) {
      chooseFile(...files)
      expect(submit).toBeDisabled()
    }
    expect(yakitNotify).toHaveBeenCalledTimes(4)
    fireEvent.drop(screen.getByLabelText('BatchLicense.file'), { dataTransfer: { files: [valid] } })
    expect(submit).toBeEnabled()
    expect(upload).not.toHaveBeenCalled()
  })

  it('选择或拖入非法文件名时清空原文件，重新选择合法文件后恢复提交', async () => {
    await openBatch()
    const submit = screen.getByText('BatchLicense.submit').closest('button')
    chooseFile(new File([original], '客户"A".xlsx'))
    expect(yakitNotify).toHaveBeenLastCalledWith('error', 'BatchLicense.invalidFileName')
    expect(screen.queryByText('demo.xlsx')).not.toBeInTheDocument()
    expect(submit).toBeDisabled()
    const valid = new File([original], '客户申请码.XLSX')
    chooseFile(valid)
    expect(submit).toBeEnabled()
    fireEvent.drop(screen.getByLabelText('BatchLicense.file'), {
      dataTransfer: { files: [new File([original], '客户\\A.xlsx')] },
    })
    expect(yakitNotify).toHaveBeenCalledTimes(2)
    expect(yakitNotify).toHaveBeenLastCalledWith('error', 'BatchLicense.invalidFileName')
    expect(submit).toBeDisabled()
    fireEvent.drop(screen.getByLabelText('BatchLicense.file'), { dataTransfer: { files: [valid] } })
    expect(screen.getByText(valid.name)).toBeInTheDocument()
    expect(submit).toBeEnabled()
    expect(upload).not.toHaveBeenCalled()
  })

  it('分布式切回便携版后清除模块，取消保存或写入失败均可再次保存，无需重新激活', async () => {
    await openBatch('distributed')
    expect(screen.getByText('BatchLicense.submit').closest('button')).toBeDisabled()
    await select('CreateLicense.featureModule', 'CreateLicense.hostScan')
    await select('CreateLicense.version', 'CreateLicense.portableEdition')
    upload.mockResolvedValueOnce({ status: 'success', file: result })
    save.mockResolvedValueOnce({ canceled: true }).mockResolvedValue({ canceled: false, filePath: 'result.xlsx' })
    write.mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce('success')
    vi.mocked(NetWorkApi).mockClear()
    const submit = screen.getByText('BatchLicense.submit')
    fireEvent.click(submit)
    fireEvent.click(submit)
    const saveAgain = await waitForSaveButton()
    expect(upload).toHaveBeenCalledWith({
      company: company.company,
      company_version: 'EnpriTraceAgent',
      fileName: 'demo.xlsx',
      file: original,
    })
    expect(write).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('dismiss'))
    expect(YakitModalConfirm).toHaveBeenCalledOnce()
    act(() => confirm.mock.calls[0][0].onCancel?.({}))
    fireEvent.click(saveAgain)
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.saveFailed'))
    fireEvent.click(await waitForSaveButton())
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2))
    expect(write).toHaveBeenLastCalledWith({ route: 'result.xlsx', data: result })
    expect(reveal).not.toHaveBeenCalled()
    expect(yakitNotify).toHaveBeenCalledWith('success', 'BatchLicense.saved')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(pressCloseShortcut()).toBe(true)
    expect(upload).toHaveBeenCalledOnce()
    expect(NetWorkApi).toHaveBeenCalledOnce()
    expect(NetWorkApi).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'company/license/config', params: expect.objectContaining({ page: 1 }) }),
    )
  })

  it('分布式批量只发送产品与格式，业务失败保留表单和服务端原因', async () => {
    await openBatch('distributed')
    await select('CreateLicense.featureModule', 'CreateLicense.codeAudit')
    upload.mockResolvedValueOnce({ status: 'failed', reason: '额度不足' })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', '额度不足'))
    expect(upload).toHaveBeenCalledWith({
      company: company.company,
      format: 'legion-v2',
      products: 'ssa',
      fileName: 'demo.xlsx',
      file: original,
    })
    expect(screen.getByText('demo.xlsx')).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('明确失败且原因为空时保留表单，重试无需核验额度或二次确认', async () => {
    await openBatch()
    vi.mocked(NetWorkApi).mockClear()
    upload.mockResolvedValueOnce({ status: 'failed', reason: '' }).mockResolvedValueOnce({ status: 'forbidden' })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.failed'))
    expect(screen.getByText('demo.xlsx')).toBeInTheDocument()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.forbidden'))
    expect(upload).toHaveBeenCalledTimes(2)
    expect(NetWorkApi).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('批量弹窗只拦截当前配置的关闭快捷键，关闭后恢复全局处理', async () => {
    const globalShortcut = vi.fn()
    emiter.on('onGlobalShortcutKey', globalShortcut)
    startShortcutKeyMonitor()
    try {
      await openBatch()
      shortcuts.removePage.keys = ['ctrl-cmd', 'K']
      SystemInfo.system = 'Darwin'
      expect(pressCloseShortcut()).toBe(true)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      const key = { key: 'k', code: 'KeyK', metaKey: true }
      expect(fireEvent.keyDown(document.body, { ...key, repeat: true })).toBe(false)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(fireEvent.keyDown(screen.getByLabelText('BatchLicense.file'), key)).toBe(false)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(confirm).not.toHaveBeenCalled()
      expect(globalShortcut).not.toHaveBeenCalled()
      expect(fireEvent.keyDown(document.body, key)).toBe(true)
      expect(globalShortcut).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('removePage'))
    } finally {
      stopShortcutKeyMonitor()
      emiter.off('onGlobalShortcutKey', globalShortcut)
    }
  })

  it('上传或保存中拦截关闭快捷键，未保存时只在确认放弃后关闭弹窗', async () => {
    const pending = Promise.withResolvers<LicenseBatchResult>()
    const dialog = Promise.withResolvers<{ canceled: boolean; filePath: string }>()
    upload.mockReturnValueOnce(pending.promise)
    save.mockReturnValueOnce(dialog.promise)
    await openBatch()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(upload).toHaveBeenCalledOnce())
    expect(pressCloseShortcut()).toBe(false)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await act(async () => pending.resolve({ status: 'success', file: result }))
    expect(save).toHaveBeenCalledOnce()
    expect(pressCloseShortcut()).toBe(false)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    await act(async () => dialog.resolve({ canceled: true, filePath: '' }))
    await waitForSaveButton()
    expect(pressCloseShortcut()).toBe(false)
    expect(pressCloseShortcut()).toBe(false)
    expect(confirm).toHaveBeenCalledOnce()
    act(() => confirm.mock.calls[0][0].onCancel?.({}))
    expect(screen.getByText('BatchLicense.saveAgain')).toBeInTheDocument()
    expect(pressCloseShortcut()).toBe(false)
    act(() => confirm.mock.calls[1][0].onOk?.({}))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pressCloseShortcut()).toBe(true)
    expect(upload).toHaveBeenCalledOnce()
  })

  it('退出登录后清理放弃确认和关页监听，过期确认不能影响新页面', async () => {
    upload.mockResolvedValueOnce({ status: 'success', file: result })
    save.mockResolvedValueOnce({ canceled: true })
    const { view } = await openBatch()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitForSaveButton()
    expect(pressCloseShortcut()).toBe(false)
    expect(confirm).toHaveBeenCalledOnce()
    userInfo.isLogin = false
    view.rerender(<LicenseAdminPage />)
    expect(destroyConfirm).toHaveBeenCalledOnce()
    expect(pressCloseShortcut()).toBe(true)
    userInfo.isLogin = true
    await act(async () => view.rerender(<LicenseAdminPage />))
    await act(async () => {
      fireEvent.click(screen.getByText('BatchLicense.title'))
    })
    act(() => confirm.mock.calls[0][0].onOk?.({}))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByText(/License 已使用/)).not.toBeInTheDocument()
  })

  it('旧 preload 或文件读取失败时不发请求，恢复后可以再次提交', async () => {
    const { file } = await openBatch()
    const button = screen.getByText('BatchLicense.submit').closest('button')!
    try {
      Reflect.deleteProperty(yakitUpload, 'activateLicenseBatch')
      fireEvent.click(button)
      await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.restartRequired'))
    } finally {
      yakitUpload.activateLicenseBatch = upload
    }
    file.arrayBuffer = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValueOnce(original.buffer)
    fireEvent.click(button)
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.readFailed'))
    expect(upload).not.toHaveBeenCalled()
    upload.mockResolvedValueOnce({ status: 'forbidden' })
    await waitFor(() => expect(screen.getByText('BatchLicense.submit').closest('button')).toBeEnabled())
    fireEvent.click(button)
    await waitFor(() => expect(upload).toHaveBeenCalledOnce())
  })

  it('结果未知时重新核对所选企业的额度，确认前不重复提交', async () => {
    await openBatch()
    const pending = Promise.withResolvers<{ data: (typeof company)[] }>()
    vi.mocked(NetWorkApi)
      .mockClear()
      .mockResolvedValueOnce({ data: [secondCompany], pagemeta: { page: 1, limit: 20, total: 1, total_page: 1 } })
      .mockReturnValueOnce(pending.promise)
    upload.mockResolvedValueOnce({ status: 'unknown' }).mockResolvedValueOnce({ status: 'forbidden' })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.unknown'))
    expect(NetWorkApi).toHaveBeenCalledTimes(2)
    expect(NetWorkApi).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ keywords: company.company, page: 1, limit: 100 }) }),
    )
    expect(screen.queryByText(/已使用 1 \/ 10/)).not.toBeInTheDocument()
    expect(screen.getByText('BatchLicense.submit').closest('button')).toBeDisabled()
    await act(async () => pending.resolve({ data: [{ ...company, useActivationNum: 2 }] }))
    expect(screen.getByText(/已使用 2 \/ 10/)).toBeInTheDocument()
    await select('LicenseAdminPage.companyName', secondCompany.company)
    await select('LicenseAdminPage.companyName', company.company)
    expect(screen.getByText(/已使用 2 \/ 10/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    act(() => confirm.mock.calls[0][0].onCancel?.({}))
    expect(upload).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
    await act(async () => confirm.mock.calls[1][0].onOk?.({}))
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2))
    expect(save).not.toHaveBeenCalled()
  })

  it('批量核验未命中时保留文件和重试确认，切换企业不会误显示原额度', async () => {
    await openBatch()
    vi.mocked(NetWorkApi)
      .mockClear()
      .mockResolvedValueOnce(companyList)
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce(companyList)
      .mockResolvedValueOnce({ data: [{ ...company, useActivationNum: 3 }] })
    upload.mockResolvedValueOnce({ status: 'unknown' }).mockResolvedValueOnce({ status: 'unknown' })
    const submit = screen.getByText('BatchLicense.submit').closest('button')!
    fireEvent.click(submit)
    expect(await screen.findByText('CreateLicense.configFallback')).toBeInTheDocument()
    expect(screen.getByText('demo.xlsx')).toBeInTheDocument()
    expect(screen.queryByText(/License 已使用/)).not.toBeInTheDocument()
    expect(NetWorkApi).toHaveBeenCalledTimes(2)
    expect(NetWorkApi).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        params: expect.objectContaining({ page: 1, limit: 20 }),
      }),
    )
    expect(NetWorkApi).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ keywords: company.company, page: 1, limit: 100 }) }),
    )
    expect(submit).toBeEnabled()
    await select('LicenseAdminPage.companyName', secondCompany.company)
    expect(screen.queryByText('CreateLicense.configFallback')).not.toBeInTheDocument()
    expect(screen.getByText(/授权用户数 2 /)).toBeInTheDocument()
    await select('LicenseAdminPage.companyName', company.company)
    expect(screen.getByText('CreateLicense.configFallback')).toBeInTheDocument()
    fireEvent.click(submit)
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    act(() => confirm.mock.calls[0][0].onCancel?.({}))
    expect(upload).toHaveBeenCalledOnce()
    fireEvent.click(submit)
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
    await act(async () => confirm.mock.calls[1][0].onOk?.({}))
    expect(upload).toHaveBeenCalledTimes(2)
    expect(upload.mock.calls[1][0]).toMatchObject({ company: company.company, file: original })
    expect(upload.mock.calls[1][0]).not.toHaveProperty('maxUser')
    expect(await screen.findByText(/License 已使用 3 /)).toBeInTheDocument()
    expect(screen.queryByText('CreateLicense.configFallback')).not.toBeInTheDocument()
  })

  it('批量核验同名不同 ID 时清除冲突项，保留文件并允许选择其他企业', async () => {
    await openBatch()
    vi.mocked(NetWorkApi)
      .mockResolvedValueOnce(companyList)
      .mockResolvedValueOnce({ data: [{ ...company, id: 99 }] })
    upload.mockResolvedValueOnce({ status: 'unknown' })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    expect(await screen.findByText('BatchLicense.configConflict')).toBeInTheDocument()
    expect(screen.getByText('BatchLicense.submit').closest('button')).toBeDisabled()
    expect(screen.getByText('demo.xlsx')).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'LicenseAdminPage.companyName' }))
    const other = await screen.findByText(secondCompany.company, { selector: '.ant-select-item-option-content' })
    expect(screen.queryByText(company.company, { selector: '.ant-select-item-option-content' })).not.toBeInTheDocument()
    fireEvent.click(other)
    expect(screen.queryByText('BatchLicense.configConflict')).not.toBeInTheDocument()
    expect(screen.getByText('BatchLicense.submit').closest('button')).toBeEnabled()
    expect(upload).toHaveBeenCalledOnce()
  })

  it('批量冲突后重新搜索并选择同名新企业仍需确认', async () => {
    await openBatch()
    const replacement = { ...company, id: 99, maxUser: 38 }
    vi.mocked(NetWorkApi)
      .mockResolvedValueOnce(companyList)
      .mockResolvedValueOnce({ data: [replacement] })
      .mockResolvedValueOnce({ ...companyList, data: [replacement] })
    upload.mockResolvedValueOnce({ status: 'unknown' })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await screen.findByText('BatchLicense.configConflict')
    const input = screen.getByRole('combobox', { name: 'LicenseAdminPage.companyName' })
    fireEvent.mouseDown(input)
    fireEvent.change(input, { target: { value: company.company } })
    fireEvent.click(await screen.findByText(company.company, { selector: '.ant-select-item-option-content' }))
    expect(await screen.findByText(/授权用户数 38 /)).toBeInTheDocument()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(upload).toHaveBeenCalledOnce()
  })

  it('批量核验匹配同一 ID 的新名称后仍需确认才能重试', async () => {
    await openBatch()
    vi.mocked(NetWorkApi)
      .mockResolvedValueOnce(companyList)
      .mockResolvedValueOnce({ data: [{ ...company, company: 'Renamed Co', maxUser: 25 }] })
    upload.mockResolvedValueOnce({ status: 'unknown' })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    expect(await screen.findByText(/授权用户数 25 /)).toBeInTheDocument()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(upload).toHaveBeenCalledOnce()
  })

  it.each(['unauthorized', 'forbidden'] as const)('%s 时不保存或自动重试', async (status) => {
    await openBatch()
    upload.mockResolvedValueOnce({ status })
    vi.mocked(NetWorkApi).mockClear()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => {
      if (status === 'unauthorized') expect(tokenOverdue).toHaveBeenCalledWith({ userInfo })
      else expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.' + status)
    })
    expect(upload).toHaveBeenCalledOnce()
    expect(save).not.toHaveBeenCalled()
  })

  it('IPC 同步抛错时解除提交锁定，允许关闭弹窗', async () => {
    await openBatch()
    upload.mockImplementationOnce(() => {
      throw new Error('IPC unavailable')
    })
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.unknown'))
    await waitFor(() => expect(screen.getByText('BatchLicense.submit').closest('button')).toBeEnabled())
    fireEvent.click(screen.getByText('dismiss'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(upload).toHaveBeenCalledOnce()
  })
})
