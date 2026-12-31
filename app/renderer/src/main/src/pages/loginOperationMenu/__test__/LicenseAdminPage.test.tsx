import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NetWorkApi, tokenOverdue } from '@/services/fetch'
import { yakitDialog, yakitShell, yakitUpload } from '@/services/electronBridge'
import { showYakitModal, YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { yakitNotify } from '@/utils/notification'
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
const upload = vi.mocked(yakitUpload.activateLicenseBatch)
const save = vi.mocked(yakitDialog.saveFileSystemDialog)
const write = vi.mocked(yakitDialog.writeFile)
const reveal = vi.mocked(yakitShell.openSpecifiedFile)

beforeEach(() => {
  vi.clearAllMocks()
  for (const mock of [upload, save, write, reveal]) mock.mockReset()
  Object.assign(userInfo, { isLogin: true, platform: 'online', role: 'licenseAdmin' })
  vi.mocked(NetWorkApi).mockImplementation(async ({ url }) => {
    if (url === 'license/activation') return 'example-response'
    return { data: [company, secondCompany], pagemeta: { page: 1, limit: 20, total: 2, total_page: 1 } }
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
  render(<LicenseAdminPage />)
  fireEvent.click(screen.getByText(entry))
  await select('LicenseAdminPage.companyName', company.company)
  await select('CreateLicense.version', 'CreateLicense.' + version)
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
    vi.mocked(NetWorkApi).mockResolvedValueOnce({
      data: [{ ...company, maxUser: 35 }],
      pagemeta: { page: 1, limit: 20, total: 1, total_page: 1 },
    })
    fireEvent.click(actions.querySelector('svg')!)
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
  await openForm('BatchLicense.title', version)
  const file = new File([original], 'demo.xlsx')
  file.arrayBuffer = async () => original.buffer
  chooseFile(file)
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
    const saveAgain = await screen.findByText('BatchLicense.saveAgain')
    expect(upload).toHaveBeenCalledWith({
      company: company.company,
      company_version: 'EnpriTraceAgent',
      fileName: 'demo.xlsx',
      file: original,
    })
    expect(write).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('dismiss'))
    expect(YakitModalConfirm).toHaveBeenCalledOnce()
    fireEvent.click(saveAgain)
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.saveFailed'))
    fireEvent.click(screen.getByText('BatchLicense.saveAgain'))
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2))
    expect(write).toHaveBeenLastCalledWith({ route: 'result.xlsx', data: result })
    expect(reveal).not.toHaveBeenCalled()
    expect(yakitNotify).toHaveBeenCalledWith('success', 'BatchLicense.saved')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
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

  it.each(['unauthorized', 'forbidden', 'unknown'] as const)('%s 时不保存或自动重试', async (status) => {
    await openBatch()
    upload.mockResolvedValueOnce({ status })
    vi.mocked(NetWorkApi).mockClear()
    fireEvent.click(screen.getByText('BatchLicense.submit'))
    await waitFor(() => {
      if (status === 'unauthorized') expect(tokenOverdue).toHaveBeenCalledWith({ userInfo })
      else expect(yakitNotify).toHaveBeenCalledWith('error', 'BatchLicense.' + status)
    })
    if (status === 'unknown') expect(NetWorkApi).toHaveBeenCalledOnce()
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
    expect(screen.getByText('BatchLicense.submit').closest('button')).toBeEnabled()
    fireEvent.click(screen.getByText('dismiss'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(upload).toHaveBeenCalledOnce()
  })
})
