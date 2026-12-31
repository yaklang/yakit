import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import type { API } from '@/services/swagger/resposeType'
import { useDebounceFn, useLockFn, useMemoizedFn, useUnmountedRef, useUpdateEffect } from 'ahooks'
import type { ColumnsTypeProps, SortProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import { CopyComponents, YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import moment from 'moment'
import { getDateFromUnixTimestamp } from '@/utils/timeUtil'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import { NetWorkApi, tokenOverdue } from '@/services/fetch'
import { yakitDialog, yakitUpload } from '@/services/electronBridge'
import { useStore } from '@/store'
import { BatchLicenseFile } from './BatchLicenseFile'
import { convertKeyEventToKeyCombination, parseShortcutKeyEvent } from '@/utils/globalShortcutKey/utils'
import { yakitNotify } from '@/utils/notification'
import {
  InformationCircleOutlined,
  PencilAltOutlined,
  PlusCircleOutlined,
  SearchOutlined,
  TrashOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { Form, Tooltip, Typography } from 'antd'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitInputNumber } from '@/components/yakitUI/YakitInputNumber/YakitInputNumber'
import locale from 'antd/es/date-picker/locale/zh_CN'
import { YakitDatePicker } from '@/components/yakitUI/YakitDatePicker/YakitDatePicker'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import { showYakitModal, YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import styles from './LicenseAdminPage.module.scss'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
const { Paragraph } = Typography
interface LicenseAdminRequest {
  keywords: string
  status: number
  page: number
  limit: number
  orderBy: string
  order: string
}
export interface LicenseAdminPageProp {}
export const LicenseAdminPage: React.FC<LicenseAdminPageProp> = (props) => {
  const { t } = useI18nNamespaces(['admin', 'yakitUi'])
  const [isRefresh, setIsRefresh] = useState<boolean>(false)
  const isInitRequestRef = useRef<boolean>(true)
  const [query, setQuery] = useState<LicenseAdminRequest>({
    keywords: '',
    status: 0,
    page: 1,
    limit: 20,
    orderBy: 'updated_at',
    order: 'desc',
  })
  const [loading, setLoading] = useState(false)
  const [response, setResponse] = useState<API.CompanyLicenseConfigResponse>({
    data: [],
    pagemeta: {
      page: 1,
      limit: 20,
      total: 0,
      total_page: 0,
    },
  })
  const [enterprisesPopShow, setEnterprisesPopShow] = useState<boolean>(false)
  const editInfoRef = useRef<API.CompanyLicenseConfigList>()
  const [licenseDialog, setLicenseDialog] = useState<
    { mode: 'single'; company?: API.CompanyLicenseConfigList } | { mode: 'batch' }
  >()
  const userInfo = useStore((s) => s.userInfo)
  const canBatchActivate =
    userInfo.isLogin && userInfo.platform !== 'company' && ['superAdmin', 'licenseAdmin'].includes(userInfo.role || '')
  // 关闭后仍可能收到上一次单条请求的响应，不能误关后续弹窗。
  const closeLicenseDialog = () => setLicenseDialog((current) => (current === licenseDialog ? undefined : current))

  useEffect(() => {
    update(1)
  }, [])

  const countDay = (now, later) => {
    // 将时间戳相减获得差值（秒数）
    const differ = later - now
    const day = differ / 60 / 60 / 24
    if (day > 30) {
      return <YakitTag color="green">{t('LicenseAdminPage.normalUse')}</YakitTag>
    } else if (0 < day && day <= 30) {
      return <YakitTag color="yellow">{t('LicenseAdminPage.expiringSoon')}</YakitTag>
    } else {
      return <YakitTag color="danger">{t('LicenseAdminPage.expired')}</YakitTag>
    }
  }

  const columns: ColumnsTypeProps[] = [
    {
      title: t('LicenseAdminPage.companyName'),
      dataKey: 'company',
      filterProps: {
        filterKey: 'keywords',
        filtersType: 'input',
        filterIcon: <SearchOutlined className={styles['filter-icon']} color="currentColor" />,
      },
      fixed: 'left',
    },
    {
      title: t('LicenseAdminPage.status'),
      dataKey: 'status',
      render: (text, record) => countDay(record.currentTime, record.durationDate),
      filterProps: {
        filterKey: 'status',
        filtersType: 'select',
        filtersSelectAll: {
          isAll: true,
          textAll: t('LicenseAdminPage.all'),
        },
        filters: [
          {
            label: t('LicenseAdminPage.expired'),
            value: '1',
          },
          {
            label: t('LicenseAdminPage.expiringSoon'),
            value: '2',
          },
          {
            label: t('LicenseAdminPage.normalUse'),
            value: '3',
          },
        ],
      },
    },
    {
      title: t('LicenseAdminPage.validUntil'),
      dataKey: 'durationDate',
      render: (text) => moment.unix(text).format('YYYY-MM-DD'),
    },
    {
      title: t('LicenseAdminPage.licenseUsedTotal'),
      dataKey: 'useActivationNum',
      render: (text, record) => {
        return `${text} / ${record.maxActivationNum}`
      },
    },
    {
      title: t('LicenseAdminPage.totalUsers'),
      dataKey: 'maxUser',
    },
    {
      title: t('YakitTable.action'),
      dataKey: 'action',
      width: 130,
      fixed: 'right',
      render: (_, record: API.CompanyLicenseConfigList) => (
        <div className={styles['table-action-icon']}>
          <Tooltip title={t('LicenseAdminPage.generateLicense')}>
            <PlusCircleOutlined
              className={styles['action-icon']}
              onClick={() => setLicenseDialog({ mode: 'single', company: record })}
              color="currentColor"
            />
          </Tooltip>
          <PencilAltOutlined
            className={styles['action-icon']}
            onClick={() => {
              editInfoRef.current = record
              setEnterprisesPopShow(true)
            }}
            color="currentColor"
          />
          <YakitPopconfirm
            title={t('LicenseAdminPage.confirmDeleteCompany')}
            onConfirm={() => onRemoveSingle(record.id)}
            placement="right"
          >
            <TrashOutlined className={styles['del-icon']} color="currentColor" />
          </YakitPopconfirm>
        </div>
      ),
    },
  ]

  const queyChangeUpdateData = useDebounceFn(
    () => {
      // 初次不通过此处请求数据
      if (!isInitRequestRef.current) {
        update(1)
      }
    },
    { wait: 300 },
  ).run

  useUpdateEffect(() => {
    queyChangeUpdateData()
  }, [query])

  const onTableChange = useMemoizedFn((page: number, limit: number, newSort: SortProps, filter: any) => {
    setQuery((prevQuery) => ({ ...prevQuery, ...filter }))
  })

  const update = useMemoizedFn((page: number) => {
    const params: LicenseAdminRequest = {
      ...query,
      page,
    }
    const isInit = page === 1
    isInitRequestRef.current = false
    if (isInit) {
      setLoading(true)
    }
    NetWorkApi<LicenseAdminRequest, API.CompanyLicenseConfigResponse>({
      method: 'get',
      url: 'company/license/config',
      params: params,
    })
      .then((res) => {
        const data = res.data || []
        const d = isInit ? data : response.data.concat(data)
        setResponse({
          ...res,
          data: d,
        })
        if (isInit) {
          setIsRefresh((prevIsRefresh) => !prevIsRefresh)
        }
      })
      .catch((e) => {
        yakitNotify('error', t('LicenseAdminPage.viewLicenseFailed', { error: e }))
      })
      .finally(() => {
        setLoading(false)
      })
  })

  const onRemoveSingle = (id: number) => {
    NetWorkApi<any, API.NewUrmResponse>({
      method: 'delete',
      url: 'company/license/config',
      data: {
        id,
      },
    })
      .then((res) => {
        yakitNotify('success', t('LicenseAdminPage.deleteCompanySuccess'))
        setResponse((prevResponse) => {
          return {
            ...prevResponse,
            data: prevResponse.data.filter((item) => item.id !== id),
            pagemeta: {
              ...prevResponse.pagemeta,
              total: prevResponse.pagemeta.total - 1 > 0 ? prevResponse.pagemeta.total - 1 : 0,
            },
          }
        })
      })
      .catch((err) => {
        yakitNotify('error', t('LicenseAdminPage.deleteCompanyFailed', { error: err }))
      })
  }

  return (
    <div className={styles['licenseAdminPage']}>
      <TableVirtualResize<API.CompanyLicenseConfigList>
        loading={loading}
        query={query}
        isRefresh={isRefresh}
        titleHeight={42}
        title={
          <div className={styles['virtual-table-header-wrap']}>
            <div className={styles['virtual-table-heard-left']}>
              <div className={styles['virtual-table-heard-left-item']}>
                <span className={styles['virtual-table-heard-left-text']}>Total</span>
                <span className={styles['virtual-table-heard-left-number']}>{response.pagemeta.total}</span>
              </div>
            </div>
          </div>
        }
        extra={
          <div className={styles['licenseAdminPage-table-extra']}>
            <YakitButton size="small" onClick={() => setEnterprisesPopShow(true)}>
              {t('LicenseAdminPage.addCompany')}
            </YakitButton>
            <YakitButton size="small" onClick={() => setLicenseDialog({ mode: 'single' })}>
              {t('LicenseAdminPage.generateLicense')}
            </YakitButton>
            {canBatchActivate && (
              <YakitButton size="small" onClick={() => setLicenseDialog({ mode: 'batch' })}>
                {t('BatchLicense.title')}
              </YakitButton>
            )}
          </div>
        }
        data={response.data}
        enableDrag={false}
        renderKey="id"
        columns={columns}
        useUpAndDown
        pagination={{
          total: response.pagemeta.total,
          limit: response.pagemeta.limit,
          page: response.pagemeta.page,
          onChange: (page) => {
            update(page)
          },
        }}
        onChange={onTableChange}
      ></TableVirtualResize>
      <YakitModal
        open={enterprisesPopShow}
        title={editInfoRef.current ? t('LicenseAdminPage.editCompany') : t('LicenseAdminPage.createCompany')}
        destroyOnHidden={true}
        maskClosable={false}
        width={600}
        onCancel={() => {
          setEnterprisesPopShow(false)
          editInfoRef.current = undefined
        }}
        footer={null}
      >
        <LicenseForm
          editInfo={editInfoRef.current}
          onCancel={() => {
            setEnterprisesPopShow(false)
            editInfoRef.current = undefined
          }}
          refresh={() => {
            update(1)
          }}
        />
      </YakitModal>
      <YakitModal
        open={licenseDialog?.mode === 'single'}
        title={t('LicenseAdminPage.generateLicense')}
        destroyOnHidden={true}
        maskClosable={false}
        width={600}
        onCancel={closeLicenseDialog}
        footer={null}
      >
        <CreateLicense
          company={licenseDialog?.mode === 'single' ? licenseDialog.company : undefined}
          onCancel={closeLicenseDialog}
          refresh={() => update(1)}
        />
      </YakitModal>
      {canBatchActivate && licenseDialog?.mode === 'batch' && (
        <BatchLicenseModal key={userInfo.user_id} onCancel={closeLicenseDialog} refresh={() => update(1)} />
      )}
    </div>
  )
}

interface NewUrmRequest {
  id?: number
  company: string
  maxActivationNum: number
  maxUser: number
  durationDate: number
}
interface LicenseFormProps {
  onCancel: () => void
  refresh: () => void
  editInfo?: API.CompanyLicenseConfigList
}
const LicenseForm: React.FC<LicenseFormProps> = (props) => {
  const { t } = useI18nNamespaces(['admin', 'yakitUi'])
  const { onCancel, refresh, editInfo } = props
  const [form] = Form.useForm()
  const [loading, setLoading] = useState<boolean>(false)
  const [disabledSubmit, setDisabledSubmit] = useState<boolean>(!!editInfo)

  useEffect(() => {
    if (editInfo) {
      form.setFieldsValue({
        company: editInfo.company,
        maxActivationNum: editInfo.maxActivationNum,
        maxUser: editInfo.maxUser,
        durationDate: getDateFromUnixTimestamp(editInfo.durationDate),
      })
    }
  }, [])

  const requestFun = (params: NewUrmRequest) => {
    setLoading(true)
    NetWorkApi<NewUrmRequest, API.ActionSucceeded>({
      method: 'post',
      url: 'company/license/config',
      data: params,
    })
      .then((res) => {
        onCancel()
        refresh()
      })
      .catch((err) => {
        yakitNotify('error', t('LicenseForm.companyOperationFailed', { error: err }))
      })
      .finally(() => {
        setLoading(false)
      })
  }

  const onFinish = useMemoizedFn((values) => {
    const params: NewUrmRequest = {
      ...values,
      durationDate: values.durationDate.unix(),
    }
    if (editInfo?.id) params.id = editInfo.id
    if (editInfo && values.maxUser > editInfo.maxUser) {
      params.maxActivationNum = values.maxActivationNum + 1
      const m = YakitModalConfirm({
        width: 420,
        type: 'white',
        onCancelText: '取消',
        onOkText: '确认',
        icon: <ExclamationCircleOutlined />,
        onOk: () => {
          requestFun(params)
          m.destroy()
        },
        content: (modalT) => modalT('LicenseForm.changeUserCountWarning'),
      })
    } else {
      requestFun(params)
    }
  })

  return (
    <div style={{ marginTop: 24 }}>
      <Form labelCol={{ span: 5 }} wrapperCol={{ span: 16 }} form={form} onFinish={onFinish}>
        <Form.Item
          name="company"
          label={t('LicenseAdminPage.companyName')}
          rules={[{ required: true, message: t('YakitForm.requiredField') }]}
        >
          <YakitInput placeholder={t('LicenseForm.inputCompanyName')} allowClear={!editInfo} disabled={!!editInfo} />
        </Form.Item>
        <Form.Item
          name="maxActivationNum"
          label={t('LicenseForm.totalLicenses')}
          rules={[
            { required: true, message: t('YakitForm.requiredField') },
            {
              validator: (rule, value) => {
                if (editInfo && value && value < editInfo.maxActivationNum) {
                  return Promise.reject(t('LicenseForm.licenseCannotDecrease'))
                } else {
                  setDisabledSubmit(false)
                  return Promise.resolve()
                }
              },
            },
          ]}
        >
          <YakitInputNumber placeholder={t('LicenseForm.inputTotalLicenses')} min={0} />
        </Form.Item>
        <Form.Item
          name="maxUser"
          label={t('LicenseAdminPage.totalUsers')}
          tooltip={
            editInfo
              ? {
                  icon: <InformationCircleOutlined color="currentColor" />,
                  title: t('LicenseForm.changeUserCountTooltip'),
                }
              : null
          }
          rules={[
            { required: true, message: t('YakitForm.requiredField') },
            {
              validator: (rule, value) => {
                if (editInfo && value && value < editInfo.maxUser) {
                  return Promise.reject(t('LicenseForm.userCountCannotDecrease'))
                } else {
                  setDisabledSubmit(false)
                  return Promise.resolve()
                }
              },
            },
          ]}
        >
          <YakitInputNumber placeholder={t('LicenseForm.inputTotalUsers')} min={0} />
        </Form.Item>
        <Form.Item
          name="durationDate"
          label={t('LicenseForm.validityPeriod')}
          tooltip={
            editInfo
              ? {
                  icon: <InformationCircleOutlined color="currentColor" />,
                  title: t('LicenseForm.changeValidityPeriodTooltip'),
                }
              : null
          }
          rules={[
            { required: true, message: t('YakitForm.requiredField') },
            {
              validator: (rule, value) => {
                if (editInfo && value && value.unix() < editInfo.durationDate) {
                  return Promise.reject(t('LicenseForm.validityPeriodCannotShorten'))
                } else {
                  setDisabledSubmit(false)
                  return Promise.resolve()
                }
              },
            },
          ]}
        >
          <YakitDatePicker
            locale={locale}
            format="YYYY-MM-DD"
            placeholder={t('LicenseForm.clickToSetValidityPeriod')}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <div style={{ textAlign: 'center' }}>
          <YakitButton
            disabled={disabledSubmit}
            style={{ width: 200 }}
            type="primary"
            htmlType="submit"
            loading={loading}
          >
            {t('YakitButton.confirm')}
          </YakitButton>
        </div>
      </Form>
    </div>
  )
}

type LicenseCreateRequest = LicenseActivationConfig & {
  license: string
  maxUser: number
}

interface BatchActivation {
  id: number
  config: LicenseActivationConfig
  file: File
  onUnknown: () => void
}

const BatchLicenseModal: React.FC<Pick<CreateLicenseProps, 'onCancel' | 'refresh'>> = ({ onCancel, refresh }) => {
  const { t } = useI18nNamespaces(['admin', 'yakitUi'])
  const userInfo = useStore((s) => s.userInfo)
  const unmounted = useUnmountedRef()
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Uint8Array>()
  const confirmation = useRef<ReturnType<typeof YakitModalConfirm>>()
  // 核验可能返回企业的新名称，同时保留 ID 和上次实际提交的名称。
  const uncertainCompanies = useRef(new Set<number | string>())

  const confirmAction = (title: string, content: string, onOkText: string, proceed: () => void) => {
    if (confirmation.current) return
    const modal = YakitModalConfirm({
      title,
      content,
      onOkText,
      onCancel: () => {
        if (confirmation.current === modal) confirmation.current = undefined
      },
      onOk: () => {
        if (confirmation.current !== modal) return
        confirmation.current = undefined
        modal.destroy()
        proceed()
      },
    })
    confirmation.current = modal
  }

  const close = useMemoizedFn(() => {
    if (loading || confirmation.current) return
    if (!result) return onCancel()
    confirmAction(t('BatchLicense.discardTitle'), t('BatchLicense.discardHint'), t('YakitButton.doNotSave'), onCancel)
  })

  useEffect(() => {
    // 在全局关页监听之前拦截当前配置的快捷键，复用弹窗的未保存确认。
    const handleKeyDown = (event: KeyboardEvent) => {
      const keys = convertKeyEventToKeyCombination(event)
      if (!keys || parseShortcutKeyEvent(keys) !== 'removePage') return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) close()
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      confirmation.current?.destroy()
      confirmation.current = undefined
    }
  }, [close])

  // 保存失败或取消后，只重用本次响应，避免再次请求生成注册码。
  const save = useLockFn(async (data: Uint8Array) => {
    setLoading(true)
    try {
      const { canceled, filePath } = await yakitDialog.saveFileSystemDialog({
        defaultPath: `${t('BatchLicense.resultName')}_${moment().format('YYYYMMDD_HHmmss')}.xlsx`,
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      })
      if (unmounted.current || canceled || !filePath) return
      const status = await yakitDialog.writeFile({ route: filePath, data })
      if (unmounted.current) return
      if (status !== 'success') {
        yakitNotify('error', t('BatchLicense.saveFailed'))
        return
      }
      yakitNotify('success', t('BatchLicense.saved'))
      onCancel()
    } catch {
      if (!unmounted.current) yakitNotify('error', t('BatchLicense.saveFailed'))
    } finally {
      if (!unmounted.current) setLoading(false)
    }
  })

  const activate = useLockFn(async ({ id, config, file, onUnknown }: BatchActivation) => {
    if (!yakitUpload.activateLicenseBatch) {
      yakitNotify('error', t('BatchLicense.restartRequired'))
      return
    }
    setLoading(true)
    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await file.arrayBuffer())
    } catch {
      if (unmounted.current) return
      setLoading(false)
      yakitNotify('error', t('BatchLicense.readFailed'))
      return
    }
    if (unmounted.current) return
    let response: LicenseBatchResult
    try {
      response = await yakitUpload.activateLicenseBatch({ ...config, fileName: file.name, file: bytes })
    } catch {
      response = { status: 'unknown' }
    }
    if (unmounted.current) return
    if (response.status === 'success') {
      setResult(response.file)
      refresh()
      await save(response.file)
      return
    }
    setLoading(false)
    if (response.status === 'unauthorized') {
      onCancel()
      tokenOverdue({ userInfo })
    } else if (response.status === 'forbidden') {
      yakitNotify('error', t('BatchLicense.forbidden'))
    } else if (response.status === 'failed') {
      yakitNotify('error', response.reason || t('BatchLicense.failed'))
    } else {
      uncertainCompanies.current.add(id)
      uncertainCompanies.current.add(config.company)
      refresh()
      onUnknown()
      yakitNotify('error', t('BatchLicense.unknown'))
    }
  })

  const submit = (request: BatchActivation) => {
    const proceed = () => activate(request)
    const uncertain = uncertainCompanies.current
    if (!uncertain.has(request.id) && !uncertain.has(request.config.company)) return proceed()
    confirmAction(t('BatchLicense.retryTitle'), t('BatchLicense.retryHint'), t('YakitButton.confirm'), proceed)
  }

  return (
    <YakitModal
      open
      title={t('BatchLicense.title')}
      width={600}
      maskClosable={false}
      closable={!loading}
      onCancel={close}
      footer={null}
    >
      {result ? (
        <>
          <p className={styles['batch-result']}>{t('BatchLicense.completed')}</p>
          <div className={styles['batch-actions']}>
            <YakitButton type="outline2" disabled={loading} onClick={close}>
              {t('YakitButton.close')}
            </YakitButton>
            <YakitButton disabled={loading} loading={loading} onClick={() => save(result)}>
              {t('BatchLicense.saveAgain')}
            </YakitButton>
          </div>
        </>
      ) : (
        <CreateLicense onCancel={close} refresh={refresh} batch={{ loading, submit }} />
      )}
    </YakitModal>
  )
}

interface CreateLicenseProps {
  company?: API.CompanyLicenseConfigList
  onCancel: () => void
  refresh: () => void
  batch?: {
    loading: boolean
    submit: (request: BatchActivation) => void
  }
}

type CreateLicenseValues = { id: number; license?: string } & (
  | { company_version: 'EnpriTrace' | 'EnpriTraceAgent'; products?: never }
  | { company_version: 'Distributed'; products: string[] }
)

type CompanyOption = API.CompanyLicenseConfigList & { unverified?: boolean }

const isCompanyConfig = (item: API.CompanyLicenseConfigList) =>
  Number.isInteger(item?.id) &&
  typeof item.company === 'string' &&
  !!item.company.trim() &&
  [item.maxUser, item.durationDate, item.useActivationNum, item.maxActivationNum].every(Number.isInteger)

const CreateLicense: React.FC<CreateLicenseProps> = (props) => {
  const { t } = useI18nNamespaces(['admin', 'yakitUi'])
  const { company, onCancel, refresh, batch } = props
  const [form] = Form.useForm()
  const companyVersion = Form.useWatch<string>('company_version', form)
  const products = Form.useWatch<string[]>('products', form)
  const [file, setFile] = useState<File>()
  const [selection, setSelection] = useState<CompanyOption | undefined>(company)
  const [verification, setVerification] = useState<'ready' | 'checking' | 'failed' | 'conflict'>(
    company ? 'checking' : 'ready',
  )
  const [loading, setLoading] = useState<boolean>(false)
  const [selectLoading, setSelectLoading] = useState<boolean>(true)
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    order: 'desc',
    orderBy: 'updated_at',
  })
  const [response, setResponse] = useState<API.CompanyLicenseConfigResponse>({
    data: [],
    pagemeta: {
      page: 1,
      limit: 20,
      total: 0,
      total_page: 0,
    },
  })
  const options = company && selection ? [selection] : response.data
  const selectData = options.map((item) => ({ value: item.id, label: item.company }))
  const selectedCompany = verification === 'ready' ? selection : undefined
  const keywordsRef = useRef<string>(company?.company || '')
  const requestId = useRef(0)

  useEffect(() => {
    if (company) {
      form.setFieldsValue({
        id: company.id,
      })
    }
    update(1, company)
    return () => {
      requestId.current++
    }
  }, [])

  const update = (page: number, verify?: API.CompanyLicenseConfigList) => {
    const currentRequest = ++requestId.current
    if (verify) setVerification('checking')
    setSelectLoading(true)
    const paginationProps = {
      ...pagination,
      page: page,
      limit: verify ? 100 : pagination.limit,
    }
    const isInit = page === 1
    NetWorkApi<LicenseAdminRequest, API.CompanyLicenseConfigResponse>({
      method: 'get',
      url: 'company/license/config',
      params: {
        keywords: verify?.company ?? keywordsRef.current,
        status: 0,
        ...paginationProps,
      },
    })
      .then((res) => {
        if (currentRequest !== requestId.current) return
        if (verify) {
          if (!Array.isArray(res?.data) || ('ok' in res && res.ok === false) || !res.data.every(isCompanyConfig)) {
            setVerification('failed')
            return
          }
          const current = res.data.find((item) => item.id === verify.id)
          if (!current && !isCompanyConfig(verify)) {
            setVerification('failed')
            return
          }
          // 激活接口按名称提交，不能把同名的新企业当成原企业。
          if (!current && res.data.some((item) => item.company === verify.company)) {
            setVerification('conflict')
            if (batch) {
              form.setFieldsValue({ id: undefined })
              setSelection(undefined)
              setResponse((previous) => ({
                ...previous,
                data: previous.data.filter((item) => item.id !== verify.id),
              }))
            }
            return
          }
          // 只核验第一页。未命中时保留原选项，切回该企业时也不展示旧额度。
          const option = current ?? { ...verify, unverified: true }
          setSelection(option)
          setVerification('ready')
          setResponse((previous) => ({
            ...previous,
            data: previous.data.map((item) => (item.id === verify.id ? option : item)),
          }))
          return
        }
        const data = res.data || []
        setSelection((previous) => data.find((item) => item.id === previous?.id) ?? previous)
        setPagination((v) => ({ ...v, page }))
        const d = isInit ? data : response.data.concat(data)
        setResponse({
          ...res,
          data: d,
        })
      })
      .catch((err) => {
        if (currentRequest !== requestId.current) return
        if (verify) setVerification('failed')
        yakitNotify('error', t('LicenseAdminPage.viewLicenseFailed', { error: err }))
      })
      .finally(() => {
        if (currentRequest === requestId.current) setSelectLoading(false)
      })
  }

  const onFinish = useMemoizedFn((values: CreateLicenseValues) => {
    const { id, license, company_version, products } = values
    if (!selectedCompany || selectedCompany.id !== id) {
      yakitNotify('error', t('CreateLicense.selectCompanyName'))
      return
    }
    const { company, maxUser } = selectedCompany
    const config: LicenseActivationConfig =
      company_version === 'Distributed'
        ? { company, products: products.join(','), format: 'legion-v2' }
        : { company, company_version }
    if (batch) {
      if (file && !batch.loading) batch.submit({ id, config, file, onUnknown: () => update(1, selectedCompany) })
      return
    }
    if (!license) return
    setLoading(true)
    NetWorkApi<LicenseCreateRequest, string>({
      method: 'post',
      url: 'license/activation',
      data: { ...config, license, maxUser },
    })
      .then((text) => {
        onCancel()
        refresh()
        const m = showYakitModal({
          title: (modalT) => modalT('CreateLicense.generateSuccess'),
          content: (
            <div style={{ padding: 15 }}>
              <Paragraph>
                {text}
                <CopyComponents copyText={text} />
              </Paragraph>
            </div>
          ),
          maskClosable: false,
          footer: null,
        })
      })
      .catch((err) => {
        yakitNotify('error', t('LicenseForm.companyOperationFailed', { error: err }))
      })
      .finally(() => {
        setLoading(false)
      })
  })

  const selectDropdown = useMemoizedFn((originNode: React.ReactNode) => {
    return (
      <div>
        <YakitSpin spinning={selectLoading}>{originNode}</YakitSpin>
      </div>
    )
  })

  const companyInfo = () => {
    if (verification === 'conflict') return t(batch ? 'BatchLicense.configConflict' : 'CreateLicense.configConflict')
    if (verification === 'failed' && selection) {
      return (
        <>
          {t('CreateLicense.configUnavailable')}
          <YakitButton type="text" size="small" onClick={() => update(1, selection)}>
            {t('YakitButton.retry')}
          </YakitButton>
        </>
      )
    }
    if (!selectedCompany) return null
    if (selectedCompany.unverified) return t('CreateLicense.configFallback')
    return (
      <div className={styles['company-usage']}>
        {t('CreateLicense.usage', {
          used: selectedCompany.useActivationNum,
          total: selectedCompany.maxActivationNum,
          users: selectedCompany.maxUser,
          date: moment.unix(selectedCompany.durationDate).format('YYYY-MM-DD'),
        })}
      </div>
    )
  }

  return (
    <div style={{ marginTop: 24 }}>
      <Form labelCol={{ span: 5 }} wrapperCol={{ span: 16 }} form={form} onFinish={onFinish} disabled={batch?.loading}>
        <Form.Item
          name="id"
          label={t('LicenseAdminPage.companyName')}
          rules={[{ required: true, message: t('YakitForm.requiredField') }]}
          extra={companyInfo()}
        >
          <YakitSelect
            disabled={!!company || verification === 'checking' || verification === 'failed' || batch?.loading}
            onChange={(id) => {
              setSelection(response.data.find((item) => item.id === id))
              setVerification('ready')
            }}
            showSearch
            optionFilterProp="children"
            placeholder={t('CreateLicense.selectCompanyName')}
            filterOption={(input, option) => {
              const val = (option?.label ?? '') + ''
              return val.toLowerCase().includes(input.toLowerCase())
            }}
            options={selectData}
            onSearch={(value) => {
              keywordsRef.current = value
              update(1)
            }}
            onPopupScroll={(e) => {
              const { target } = e
              const ref: HTMLDivElement = target as unknown as HTMLDivElement
              if (
                ref.scrollTop + ref.offsetHeight + 20 >= ref.scrollHeight &&
                !selectLoading &&
                pagination.page < response.pagemeta.total_page
              ) {
                update(pagination.page + 1)
              }
            }}
            popupRender={(originNode: React.ReactNode) => selectDropdown(originNode)}
            notFoundContent={<YakitEmpty />}
          />
        </Form.Item>
        <Form.Item
          name="company_version"
          label={t('CreateLicense.version')}
          rules={[{ required: true, message: t('YakitForm.requiredField') }]}
        >
          <YakitSelect placeholder={t('CreateLicense.selectVersion')} allowClear>
            <YakitSelect.Option value="EnpriTrace">{t('CreateLicense.enterpriseEdition')}</YakitSelect.Option>
            <YakitSelect.Option value="EnpriTraceAgent">{t('CreateLicense.portableEdition')}</YakitSelect.Option>
            <YakitSelect.Option value="Distributed">{t('CreateLicense.distributed')}</YakitSelect.Option>
          </YakitSelect>
        </Form.Item>
        {companyVersion === 'Distributed' && (
          <Form.Item
            name="products"
            preserve={false}
            label={t('CreateLicense.featureModule')}
            rules={[{ required: true, message: t('YakitForm.requiredField') }]}
          >
            <YakitSelect
              allowClear
              options={[
                { label: t('CreateLicense.hostScan'), value: 'scan_center' },
                { label: t('CreateLicense.codeAudit'), value: 'ssa' },
                { label: t('CreateLicense.hids'), value: 'hids' },
                { label: t('CreateLicense.ai'), value: 'memfit' },
              ]}
              mode="tags"
              placeholder={t('CreateLicense.selectFeatureModule')}
            />
          </Form.Item>
        )}
        {batch ? (
          <>
            <Form.Item label={t('BatchLicense.file')} required>
              <BatchLicenseFile file={file} onChange={setFile} disabled={batch.loading} />
            </Form.Item>
            <div className={styles['batch-actions']}>
              <YakitButton type="outline2" disabled={batch.loading} onClick={onCancel}>
                {t('YakitButton.cancel')}
              </YakitButton>
              <YakitButton
                htmlType="submit"
                loading={batch.loading}
                disabled={
                  !selectedCompany ||
                  batch.loading ||
                  !companyVersion ||
                  !file ||
                  (companyVersion === 'Distributed' && !products?.length)
                }
              >
                {t(batch.loading ? 'BatchLicense.processing' : 'BatchLicense.submit')}
              </YakitButton>
            </div>
          </>
        ) : (
          <>
            <Form.Item
              name="license"
              label={t('CreateLicense.applicationCode')}
              rules={[{ required: true, message: t('YakitForm.requiredField') }]}
            >
              <YakitInput.TextArea placeholder={t('CreateLicense.inputApplicationCode')} allowClear rows={13} />
            </Form.Item>
            <div style={{ textAlign: 'center' }}>
              <YakitButton
                style={{ width: 200 }}
                type="primary"
                htmlType="submit"
                loading={loading}
                disabled={verification !== 'ready'}
              >
                {t('YakitButton.confirm')}
              </YakitButton>
            </div>
          </>
        )}
      </Form>
    </div>
  )
}
