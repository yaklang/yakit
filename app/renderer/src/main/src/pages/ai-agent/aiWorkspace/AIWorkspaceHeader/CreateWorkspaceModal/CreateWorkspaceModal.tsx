import { useEffect, useState, type FC } from 'react'
import { Form } from 'antd'
import { useMemoizedFn } from 'ahooks'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { FolderAddOutlined, FolderOutlined, TrashOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { mergeOnePath } from '@/pages/ai-agent/components/aiFileSystemList/utils'
import { onFileNotify } from '@/pages/ai-agent/components/aiFileSystemList/utils'
import styles from './CreateWorkspaceModal.module.scss'

export const WORKSPACE_NAME_MAX_LENGTH = 100

export interface CreateWorkspaceValue {
  name: string
  directories: string[]
}

interface CreateWorkspaceForm {
  name: string
  directories: string[]
}

const FolderSelect: FC<{ value?: string[]; onChange?: (value: string[]) => void }> = ({ value = [], onChange }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  const openDialog = useMemoizedFn(() => {
    handleOpenFileSystemDialog({
      title: t('AIWorkspace.selectFolder'),
      buttonLabel: t('AIWorkspace.selectFolder'),
      properties: ['openDirectory', 'multiSelections'],
    }).then(async ({ canceled, filePaths }) => {
      if (canceled || !filePaths.length) return
      let current = value.map((path) => ({ path, isFolder: true }))
      for (const path of filePaths) {
        const item = { path, isFolder: true }
        await onFileNotify({
          uniquePaths: current,
          incoming: item,
          label: t('AIWorkspace.directory'),
          path,
        })
        current = await mergeOnePath(current, item)
      }
      onChange?.(current.map((item) => item.path))
    })
  })

  return (
    <div>
      <div className={styles['folder-actions']}>
        <YakitButton type="outline2" icon={<FolderAddOutlined color="currentColor" />} onClick={openDialog}>
          {t('AIWorkspace.selectFolder')}
        </YakitButton>
        <div className={styles['folder-hint']}>{t('AIWorkspace.addFolderHint')}</div>
      </div>
      <div className={styles['folder-list']}>
        {value.map((dir) => (
          <div key={dir} className={styles['folder-item']}>
            <FolderOutlined size={16} />
            <span className={styles['folder-path']}>{dir}</span>
            <button
              type="button"
              className={styles['folder-remove']}
              aria-label={t('YakitButton.delete')}
              onClick={() => onChange?.(value.filter((item) => item !== dir))}
            >
              <TrashOutlined size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export interface CreateWorkspaceModalProps {
  open: boolean
  /** 传入时为编辑，名称会回填，文件夹保持原值 */
  workspace?: Pick<CreateWorkspaceValue, 'name' | 'directories'>
  /** 已有工作空间名称。编辑时当前名称除外。 */
  names?: string[]
  onCancel: () => void
  onCreate?: (value: CreateWorkspaceValue) => void | Promise<void>
}

const CreateWorkspaceModal: FC<CreateWorkspaceModalProps> = ({ open, workspace, names = [], onCancel, onCreate }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [form] = Form.useForm<CreateWorkspaceForm>()
  const [submitting, setSubmitting] = useState(false)
  const editing = !!workspace

  useEffect(() => {
    if (!open) return
    form.setFieldsValue({
      name: workspace?.name ?? '',
      directories: workspace?.directories ?? [],
    })
  }, [open, form, workspace])

  const handleOk = useMemoizedFn(() => {
    form
      .validateFields()
      .then(async ({ name, directories }) => {
        setSubmitting(true)
        try {
          await onCreate?.({
            name: name.trim(),
            directories: editing ? (workspace?.directories ?? []) : directories,
          })
          onCancel()
        } finally {
          setSubmitting(false)
        }
      })
      .catch(() => undefined)
  })

  return (
    <YakitModal
      type="white"
      title={t(editing ? 'AIWorkspace.editWorkspaceName' : 'AIWorkspace.addWorkspace')}
      width={480}
      centered
      maskClosable={false}
      destroyOnHidden
      open={open}
      okText={t(editing ? 'YakitButton.save' : 'AIWorkspace.create')}
      cancelText={t('YakitButton.cancel')}
      confirmLoading={submitting}
      onOk={handleOk}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical">
        <Form.Item
          label={editing ? undefined : t('AIWorkspace.name')}
          name="name"
          rules={[
            { required: true, whitespace: true, message: t('AIWorkspace.nameRequired') },
            { max: WORKSPACE_NAME_MAX_LENGTH, message: t('AIWorkspace.nameMaxLength') },
            {
              validator: (_, value: string) => {
                const name = value?.trim() ?? ''
                const duplicated = names.some((item) => item !== workspace?.name && item === name)
                return name && duplicated
                  ? Promise.reject(new Error(t('AIWorkspace.nameDuplicated')))
                  : Promise.resolve()
              },
            },
          ]}
        >
          <YakitInput
            placeholder={t('AIWorkspace.namePlaceholder')}
            allowClear
            showCount
            maxLength={WORKSPACE_NAME_MAX_LENGTH}
          />
        </Form.Item>
        {!editing && (
          <Form.Item
            required
            label={t('AIWorkspace.addFolder')}
            name="directories"
            rules={[
              {
                validator: (_, directories: string[]) =>
                  directories?.length
                    ? Promise.resolve()
                    : Promise.reject(new Error(t('AIWorkspace.directoryRequired'))),
              },
            ]}
          >
            <FolderSelect />
          </Form.Item>
        )}
      </Form>
    </YakitModal>
  )
}

export default CreateWorkspaceModal
