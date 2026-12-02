import { useEffect, type FC } from 'react'
import { Form } from 'antd'
import { useMemoizedFn } from 'ahooks'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

export interface CreateWorkspaceModalProps {
  open: boolean
  onCancel: () => void
  onCreate?: (name: string) => void
}

const CreateWorkspaceModal: FC<CreateWorkspaceModalProps> = ({ open, onCancel, onCreate }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [form] = Form.useForm<{ name: string }>()

  useEffect(() => {
    if (!open) return
    form.resetFields()
  }, [open, form])

  const handleOk = useMemoizedFn(() => {
    form.validateFields().then(({ name }) => {
      onCreate?.(name.trim())
      onCancel()
    })
  })

  return (
    <YakitModal
      type="white"
      title={t('AIWorkspace.addWorkspace')}
      width={400}
      centered
      maskClosable={false}
      destroyOnHidden
      open={open}
      okText={t('AIWorkspace.create')}
      cancelText={t('YakitButton.cancel')}
      onOk={handleOk}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical">
        <Form.Item
          label={t('AIWorkspace.name')}
          name="name"
          rules={[{ required: true, whitespace: true, message: t('AIWorkspace.nameRequired') }]}
        >
          <YakitInput placeholder={t('AIWorkspace.namePlaceholder')} allowClear />
        </Form.Item>
      </Form>
    </YakitModal>
  )
}

export default CreateWorkspaceModal
