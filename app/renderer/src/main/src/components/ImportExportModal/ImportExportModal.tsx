import { memo, useEffect, useMemo, useRef } from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitModal, type YakitModalProp } from '@/components/yakitUI/YakitModal/YakitModal'
import { ImportAndExportStatusInfo, type LogListInfo } from '@/components/YakitUploadModal/YakitUploadModal'
import { yakitNotify } from '@/utils/notification'
import { randomString } from '@/utils/randomUtil'
import { useMemoizedFn, useSafeState } from 'ahooks'
import { Form, type FormInstance, type FormProps } from 'antd'
import styles from './ImportExportModal.module.scss'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

const { ipcRenderer } = window.require('electron')

const ImportExportModalSize = {
  export: {
    width: 520,
    labelCol: 5,
    wrapperCol: 18,
  },
  import: {
    width: 720,
    labelCol: 6,
    wrapperCol: 17,
  },
}

type IsProgressFinished<P> = (progress: P) => boolean
type GetProgressValue<P> = (progress: P) => number

export type ImportExportModalExtra = {
  hint: boolean
} & {
  title: string
  type: 'export' | 'import'
  apiKey: string
}
export interface ImportExportModalProps<F, R, P> {
  getContainer?: HTMLElement
  extra: ImportExportModalExtra
  hasDesc?: boolean
  descExtra?: React.ReactNode
  exportDesc?: React.ReactNode
  importDesc?: React.ReactNode
  modelProps?: YakitModalProp
  formProps?: FormProps
  renderForm: (form: FormInstance) => React.ReactNode
  onBeforeSubmit?: (values: F) => Promise<void> | void
  onSubmitForm: (values: F) => R
  getProgressValue: GetProgressValue<P>
  isProgressFinished: IsProgressFinished<P>
  getlogListInfo?: (stream: P[]) => LogListInfo[]
  onFinished: (result: boolean) => void
}
/**
 * 通用导入导出组件，参考ForgeName组件
 */
const ImportExportModalInner = <F, R, P>(props: ImportExportModalProps<F, R, P>) => {
  const {
    getContainer,
    extra,
    hasDesc = true,
    descExtra = null,
    exportDesc = null,
    importDesc = null,
    modelProps = {},
    formProps = {},
    renderForm,
    onBeforeSubmit,
    onSubmitForm,
    getProgressValue,
    isProgressFinished,
    getlogListInfo,
    onFinished,
  } = props
  const { t, i18nRefresh } = useI18nNamespaces(['components', 'yakitUi'])

  const [form] = Form.useForm()

  const token = useRef('')
  const [submitting, setSubmitting] = useSafeState(false)
  const [showProgressStream, setShowProgressStream] = useSafeState(false)
  const timeRef = useRef<ReturnType<typeof setTimeout>>()
  const importExportStreamRef = useRef<P[]>([])
  const [progressStream, setProgressStream] = useSafeState<P[]>([])
  const hasErrorRef = useRef(false)
  const finishedRef = useRef(false)
  const logListInfoRef = useRef<LogListInfo[]>([])

  const handleReset = useMemoizedFn(() => {
    token.current = ''
    setShowProgressStream(false)
    timeRef.current = undefined
    importExportStreamRef.current = []
    setProgressStream([])
    hasErrorRef.current = false
    finishedRef.current = false
    logListInfoRef.current = []
  })

  const onSubmit = useMemoizedFn(async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      const values = (await form.validateFields()) as F
      await onBeforeSubmit?.(values)
      if (finishedRef.current) return
      const params = onSubmitForm(values)
      token.current = randomString(40)
      handleListeners()
      await ipcRenderer.invoke(extra.apiKey, params, token.current)
      setShowProgressStream(true)
    } catch (e) {
      if (finishedRef.current || (e && typeof e === 'object' && 'errorFields' in e)) return
      yakitNotify('error', `[${extra.apiKey}] error:  ${e}`)
    } finally {
      setSubmitting(false)
    }
  })

  const onCancelStream = useMemoizedFn(() => {
    if (!token.current) return

    ipcRenderer.invoke(`cancel-${extra.apiKey}`, token.current)
    ipcRenderer.removeAllListeners(`${token.current}-data`)
    ipcRenderer.removeAllListeners(`${token.current}-error`)
    ipcRenderer.removeAllListeners(`${token.current}-end`)
    clearInterval(timeRef.current)
  })

  useEffect(() => {
    if (progressStream.length && isProgressFinished(progressStream[0]) && !hasErrorRef.current) {
      if (!finishedRef.current) {
        finishedRef.current = true
        onFinished(true)
      }
    }
  }, [progressStream.length])
  const streamData = useMemo(() => {
    return {
      Progress: progressStream.length ? getProgressValue(progressStream[0]) : 0,
    }
  }, [progressStream.length])
  const logListInfo = useMemo(() => {
    const list = getlogListInfo?.(progressStream) || []
    logListInfoRef.current = list
    return list
  }, [progressStream.length])
  const progressTitle = useMemo(() => {
    return extra.type === 'export'
      ? progressStream.length
        ? isProgressFinished(progressStream[0])
          ? t('ImportExportModal.exportDone')
          : t('ImportExportModal.exporting')
        : t('ImportExportModal.exporting')
      : progressStream.length
        ? isProgressFinished(progressStream[0])
          ? t('ImportExportModal.importDone')
          : t('ImportExportModal.importing')
        : t('ImportExportModal.importing')
  }, [extra.type, progressStream.length, i18nRefresh])

  const handleListeners = useMemoizedFn(() => {
    if (!token.current) {
      return
    }
    const typeTitle = extra.apiKey
    const updateImportExportHTTPFlowStream = () => {
      setProgressStream([...importExportStreamRef.current])
    }
    timeRef.current = setInterval(updateImportExportHTTPFlowStream, 500)
    ipcRenderer.on(`${token.current}-data`, async (_, data: P) => {
      importExportStreamRef.current.unshift(data)
    })
    ipcRenderer.on(`${token.current}-error`, (_, error) => {
      hasErrorRef.current = true
      if (logListInfoRef.current.length === 0 && !finishedRef.current) {
        finishedRef.current = true
        onFinished(false)
      }
      yakitNotify('error', `[${typeTitle}] error:  ${error}`)
    })
    ipcRenderer.on(`${token.current}-end`, () => {
      yakitNotify('info', `[${typeTitle}] finished`)
    })
  })

  const onCancel = useMemoizedFn(() => {
    if (!finishedRef.current) {
      finishedRef.current = true
      onFinished(false)
    }
  })

  // modal header 描述文字
  const exportDescribeMemoizedFn = useMemoizedFn((type) => {
    if (!hasDesc) return null
    switch (type) {
      case 'export':
        if (exportDesc) {
          return <div className={styles['export-hint']}>{exportDesc}</div>
        }
        return (
          <div className={styles['export-hint']}>
            {t('ImportExportModal.exportHint')}
            {descExtra}
          </div>
        )
      case 'import':
        if (importDesc) {
          return <div className={styles['import-hint']}>{importDesc}</div>
        }
        return (
          <div className={styles['import-hint']}>
            {t('ImportExportModal.importHint')}
            {descExtra}
          </div>
        )

      default:
        break
    }
  })

  useEffect(() => {
    if (extra.hint) {
      handleReset()
      form.resetFields()
      // 使用当前最新的 initialValues 填充表单，避免 resetFields 只回到 mount 时的旧快照
      if (formProps.initialValues) {
        form.setFieldsValue(formProps.initialValues)
      }
    }
    // 关闭时重置所有数据
    return () => {
      if (extra.hint) {
        finishedRef.current = true
        onCancelStream()
      }
    }
  }, [extra.hint])

  return (
    <>
      <YakitModal
        getContainer={getContainer}
        type="white"
        width={ImportExportModalSize[extra.type].width}
        centered={true}
        keyboard={false}
        maskClosable={false}
        open={extra.hint}
        title={extra.title}
        bodyStyle={{ padding: 0 }}
        {...modelProps}
        onCancel={() => {
          onCancelStream()
          onCancel()
        }}
        footerStyle={{ justifyContent: 'flex-end' }}
        footer={
          <>
            {!showProgressStream ? (
              <>
                {extra.type === 'export' && (
                  <YakitButton type={'outline2'} onClick={onCancel} style={{ marginRight: 8 }}>
                    {t('YakitButton.cancel')}
                  </YakitButton>
                )}
                <YakitButton loading={submitting} onClick={onSubmit}>
                  {extra.type === 'import' ? t('YakitButton.import') : t('YakitButton.ok')}
                </YakitButton>
              </>
            ) : (
              <YakitButton
                type={'outline2'}
                onClick={() => {
                  onCancelStream()
                  onCancel()
                }}
              >
                {progressStream.length
                  ? isProgressFinished(progressStream[0])
                    ? t('YakitButton.finish')
                    : t('YakitButton.cancel')
                  : t('YakitButton.cancel')}
              </YakitButton>
            )}
          </>
        }
      >
        {!showProgressStream ? (
          <div className={styles['import-export-modal']}>
            <Form
              form={form}
              layout={'horizontal'}
              labelCol={{ span: ImportExportModalSize[extra.type].labelCol }}
              wrapperCol={{ span: ImportExportModalSize[extra.type].wrapperCol }}
              {...formProps}
              onSubmitCapture={(e) => {
                e.preventDefault()
              }}
            >
              {exportDescribeMemoizedFn(extra.type)}
              {renderForm(form)}
            </Form>
          </div>
        ) : (
          <div style={{ padding: '0 16px' }}>
            <ImportAndExportStatusInfo
              title={progressTitle}
              showDownloadDetail={false}
              streamData={streamData}
              logListInfo={logListInfo}
            />
          </div>
        )}
      </YakitModal>
    </>
  )
}
const ImportExportModal = memo(<F, R, P>(props: ImportExportModalProps<F, R, P>) => (
  <ImportExportModalInner {...props} />
)) as <F, R, P>(props: ImportExportModalProps<F, R, P>) => JSX.Element

export default ImportExportModal
