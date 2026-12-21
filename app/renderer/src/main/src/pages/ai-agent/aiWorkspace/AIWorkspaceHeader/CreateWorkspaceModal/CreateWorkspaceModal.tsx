import { useEffect, useRef, useState, type DragEvent, type FC } from 'react'
import { useMemoizedFn } from 'ahooks'
import { Alert } from 'antd'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { getPathBaseName } from '@/utils/str'
import { appendWorkspaceDirectories } from '../../workspaceSelection'
import SourceFolderField from './SourceFolderField/SourceFolderField'
import styles from './CreateWorkspaceModal.module.scss'

export const WORKSPACE_NAME_MAX_LENGTH = 100

export interface CreateWorkspaceValue {
  name: string
  directories: string[]
}

export interface CreateWorkspaceModalProps {
  open: boolean
  initialName?: string
  requireDirectory?: boolean
  /** 编辑时回填名称及有序目录列表。 */
  workspace?: Pick<CreateWorkspaceValue, 'name' | 'directories'>
  initialDroppedPaths?: string[]
  /** 已有工作空间名称。编辑时当前名称除外。 */
  names?: string[]
  onCancel: () => void
  onCreate?: (value: CreateWorkspaceValue) => void | Promise<void>
}

const WorkspaceEditor: FC<Omit<CreateWorkspaceModalProps, 'open'>> = ({
  workspace,
  initialName,
  initialDroppedPaths,
  names = [],
  requireDirectory = false,
  onCancel,
  onCreate,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [name, setName] = useState(workspace?.name ?? initialName ?? '')
  const [paths, setPaths] = useState<string[]>(() => [...(workspace?.directories ?? [])])
  const [saving, setSaving] = useState(false)
  const [readingFolders, setReadingFolders] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const dragDepth = useRef(0)
  const operationPending = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const busy = saving || readingFolders
  const primaryPath = paths[0] ?? ''
  const defaultName = Array.from((getPathBaseName(primaryPath.replace(/[\\/]+$/, '')) || primaryPath).trim())
    .slice(0, WORKSPACE_NAME_MAX_LENGTH)
    .join('')
  const appendPaths = (incoming: string[]) => setPaths((current) => appendWorkspaceDirectories(current, incoming))
  const addDroppedPaths = useMemoizedFn(async (incoming: string[]) => {
    if (operationPending.current) return
    const paths = [...new Set(incoming)]
    if (!paths.length) return
    operationPending.current = true
    setReadingFolders(true)
    setError('')
    try {
      const { ipcRenderer } = window.require('electron')
      const directories = await Promise.all(
        paths.map(async (path) => (path && (await ipcRenderer.invoke('fetch-file-is-dir-by-path', path)) ? path : '')),
      )
      if (!alive.current) return
      appendPaths(directories.filter(Boolean))
      if (directories.some((path) => !path)) setError(t('AIWorkspace.dropFoldersOnly'))
    } catch (err) {
      if (alive.current) setError(String(err))
    } finally {
      operationPending.current = false
      if (alive.current) setReadingFolders(false)
    }
  })

  useEffect(() => {
    if (initialDroppedPaths?.length) void addDroppedPaths(initialDroppedPaths)
  }, [addDroppedPaths, initialDroppedPaths])

  const handleOk = async () => {
    if (operationPending.current) return
    if (requireDirectory && !paths.length) return
    const effectiveName = name.trim() || defaultName
    if (!effectiveName) {
      setError(t('AIWorkspace.nameRequired'))
      return
    }
    if (Array.from(effectiveName).length > WORKSPACE_NAME_MAX_LENGTH) {
      setError(t('AIWorkspace.nameMaxLength'))
      return
    }
    if (names.some((item) => item !== workspace?.name && item === effectiveName)) {
      setError(t('AIWorkspace.nameDuplicated'))
      return
    }
    operationPending.current = true
    setSaving(true)
    setError('')
    try {
      await onCreate?.({ name: effectiveName, directories: paths })
      if (alive.current) onCancel()
    } catch (err) {
      if (alive.current) setError(String(err))
    } finally {
      operationPending.current = false
      if (alive.current) setSaving(false)
    }
  }

  const chooseFolders = async () => {
    if (operationPending.current) return
    operationPending.current = true
    setReadingFolders(true)
    setError('')
    try {
      const { canceled, filePaths } = await handleOpenFileSystemDialog({
        title: t('AIWorkspace.selectFolder'),
        buttonLabel: t('AIWorkspace.selectFolder'),
        properties: ['openDirectory', 'multiSelections'],
      })
      if (alive.current && !canceled && filePaths.length) appendPaths(filePaths)
    } catch (err) {
      if (alive.current) setError(String(err))
    } finally {
      operationPending.current = false
      if (alive.current) setReadingFolders(false)
    }
  }

  const dropFolders = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepth.current = 0
    setDragging(false)
    if (operationPending.current) return
    // Native paths must be read while the drop event still owns the data store.
    const files = Array.from(event.dataTransfer.files)
    if (!files.length) return
    const incoming = files.map((file) => (file as File & { path?: string }).path || '')
    void addDroppedPaths(incoming)
  }

  return (
    <YakitModal
      open
      type="white"
      size="large"
      title={
        <span className={styles.title}>{t(workspace ? 'AIWorkspace.editWorkspace' : 'AIWorkspace.addWorkspace')}</span>
      }
      width={480}
      centered
      maskClosable={false}
      className={styles.modal}
      headerStyle={{ padding: '20px 24px 4px' }}
      bodyStyle={{ padding: 0 }}
      footerStyle={{ padding: '12px 24px 20px' }}
      okText={t(workspace ? 'YakitButton.save' : 'AIWorkspace.create')}
      cancelText={t('YakitButton.cancel')}
      confirmLoading={saving}
      okButtonProps={{ disabled: busy || (requireDirectory && !paths.length), className: styles.submit }}
      cancelButtonProps={{ type: 'text2', disabled: saving }}
      onOk={handleOk}
      onCancel={() => {
        if (!saving) onCancel()
      }}
    >
      <div className={styles.form}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t('AIWorkspace.name')}</span>
          <YakitInput
            aria-label={t('AIWorkspace.name')}
            placeholder={defaultName || t('AIWorkspace.namePlaceholder')}
            autoFocus
            allowClear
            maxLength={WORKSPACE_NAME_MAX_LENGTH}
            value={name}
            disabled={saving}
            onChange={(event) => {
              setName(event.target.value)
              setError('')
            }}
          />
        </label>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('AIWorkspace.sourceFolders')}</span>
          <SourceFolderField
            paths={paths}
            busy={busy}
            dragging={dragging}
            readingFolders={readingFolders}
            onChoose={chooseFolders}
            onDrop={dropFolders}
            onDragEnter={(event) => {
              event.preventDefault()
              event.stopPropagation()
              if (operationPending.current || !Array.from(event.dataTransfer.types).includes('Files')) return
              dragDepth.current += 1
              setDragging(true)
            }}
            onDragOver={(event) => {
              event.preventDefault()
              event.stopPropagation()
              event.dataTransfer.dropEffect =
                !operationPending.current && Array.from(event.dataTransfer.types).includes('Files') ? 'copy' : 'none'
            }}
            onDragLeave={(event) => {
              event.preventDefault()
              event.stopPropagation()
              dragDepth.current = Math.max(0, dragDepth.current - 1)
              if (!dragDepth.current) setDragging(false)
            }}
            onSetPrimary={(path) => {
              setPaths((current) => [path, ...current.filter((item) => item !== path)])
              setError('')
            }}
            onRemove={(path) => {
              setPaths((current) => current.filter((item) => item !== path))
              setError('')
            }}
          />
        </div>
        {error && <Alert type="error" showIcon message={error} />}
      </div>
    </YakitModal>
  )
}

const CreateWorkspaceModal: FC<CreateWorkspaceModalProps> = ({ open, ...props }) =>
  open ? <WorkspaceEditor {...props} /> : null

export default CreateWorkspaceModal
