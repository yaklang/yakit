import { useLayoutEffect, useRef, type DragEvent, type FC } from 'react'
import classNames from 'classnames'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { PlusOutlined, TrashOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import styles from './SourceFolderField.module.scss'

export interface SourceFolderFieldProps {
  paths: string[]
  busy: boolean
  dragging: boolean
  readingFolders: boolean
  onChoose: () => void
  onDrop: (event: DragEvent<HTMLDivElement>) => void
  onDragEnter: (event: DragEvent<HTMLDivElement>) => void
  onDragOver: (event: DragEvent<HTMLDivElement>) => void
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void
  onSetPrimary: (path: string) => void
  onRemove: (path: string) => void
}

const useDirectoryFlip = (paths: string[]) => {
  const directoryListRef = useRef<HTMLDivElement>(null)
  const flipFrom = useRef<Map<string, DOMRect>>()

  const prepareFlip = () => {
    const list = directoryListRef.current
    if (!list) return
    flipFrom.current = new Map(
      Array.from(list.querySelectorAll<HTMLElement>('[data-directory-path]')).map((el) => [
        el.dataset.directoryPath || '',
        el.getBoundingClientRect(),
      ]),
    )
  }

  useLayoutEffect(() => {
    const first = flipFrom.current
    if (!first) return
    flipFrom.current = undefined
    const list = directoryListRef.current
    if (!list) return
    Array.from(list.querySelectorAll<HTMLElement>('[data-directory-path]')).forEach((el) => {
      const prev = first.get(el.dataset.directoryPath || '')
      if (!prev) return
      const dy = prev.top - el.getBoundingClientRect().top
      if (Math.abs(dy) < 1) return
      el.style.transition = 'none'
      el.style.transform = `translateY(${dy}px)`
      el.classList.add(styles.directoryFlipping)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          el.style.transition = 'transform 280ms ease'
          el.style.transform = ''
        })
      })
      const done = (event: TransitionEvent) => {
        if (event.propertyName !== 'transform') return
        el.style.transition = ''
        el.style.transform = ''
        el.classList.remove(styles.directoryFlipping)
        el.removeEventListener('transitionend', done)
      }
      el.addEventListener('transitionend', done)
    })
  }, [paths])

  return { directoryListRef, prepareFlip }
}

const SourceFolderField: FC<SourceFolderFieldProps> = ({
  paths,
  busy,
  dragging,
  readingFolders,
  onChoose,
  onDrop,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onSetPrimary,
  onRemove,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const { directoryListRef, prepareFlip } = useDirectoryFlip(paths)

  return (
    <div
      role="group"
      aria-label={t('AIWorkspace.sourceFolders')}
      aria-busy={readingFolders}
      className={classNames(styles.dropZone, { [styles.dropActive]: dragging })}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {!paths.length ? (
        <div className={styles.emptyFolders}>
          <span>{t(dragging ? 'AIWorkspace.dropFolders' : 'AIWorkspace.localFolderTip')}</span>
          <YakitButton type="text2" icon={<PlusOutlined />} onClick={onChoose} disabled={busy}>
            {t('AIWorkspace.selectFolder')}
          </YakitButton>
        </div>
      ) : (
        <>
          <div role="list" ref={directoryListRef} className={styles.directoryList}>
            {paths.map((path, index) => (
              <div role="listitem" className={styles.directory} data-directory-path={path} key={path}>
                <div className={styles.directoryPath} title={path}>
                  {path}
                </div>
                {paths.length > 1 &&
                  (index === 0 ? (
                    <YakitTag size="small" border={false} color="main" fullRadius className={styles.primary}>
                      {t('AIWorkspace.primary')}
                    </YakitTag>
                  ) : (
                    <YakitButton
                      type="secondary2"
                      size="small"
                      radius
                      className={styles.setPrimary}
                      disabled={busy}
                      onClick={() => {
                        prepareFlip()
                        onSetPrimary(path)
                      }}
                    >
                      {t('AIWorkspace.setPrimary')}
                    </YakitButton>
                  ))}
                <YakitButton
                  type="text2"
                  icon={<TrashOutlined />}
                  className={styles.remove}
                  aria-label={t('YakitButton.delete')}
                  disabled={busy}
                  onClick={() => onRemove(path)}
                />
              </div>
            ))}
          </div>
          <div className={styles.addDirectories}>
            <YakitButton type="outline2" icon={<PlusOutlined />} disabled={busy} onClick={onChoose}>
              {t('AIWorkspace.selectFolder')}
            </YakitButton>
            <span className={styles.hint}>
              {t(dragging ? 'AIWorkspace.dropFolders' : 'AIWorkspace.dropMoreFolders')}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

export default SourceFolderField
