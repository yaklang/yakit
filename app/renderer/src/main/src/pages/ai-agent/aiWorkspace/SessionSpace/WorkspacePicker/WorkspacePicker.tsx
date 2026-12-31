import { useEffect, useId, useMemo, useRef, useState, type FC, type KeyboardEvent } from 'react'
import { type InputRef } from '@yakit-libs/yakit-ui'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import { CodepenOutlined, PlusOutlined, SearchOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'
import { getSessionDisplayTitle } from '../../../historyChat/source'
import type { AISession } from '../../../type/aiChat'
import { useWorkspaceCatalog } from '../../currentWorkspace'
import { resolveWorkspaceGroupKey, UNBOUND_WORKSPACE_ID } from '../../defaultWorkspace'
import styles from './WorkspacePicker.module.scss'

const ROW_HEIGHT = 38

interface WorkspacePickerProps {
  session: AISession
  onSelect: (id: number) => Promise<void>
  onCreate: (initialName?: string) => void
  onCancel: () => void
}

const WorkspacePicker: FC<WorkspacePickerProps> = ({ session, onSelect, onCreate, onCancel }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const current = resolveWorkspaceGroupKey(session.WorkSpaceId)
  const unbound = current === UNBOUND_WORKSPACE_ID
  const title = unbound ? t('SessionSpace.addToWorkspace') : t('SessionSpace.moveToWorkspace')
  const catalog = useWorkspaceCatalog()
  const candidates = useMemo(
    () => catalog.filter(({ id }) => id !== current && id !== UNBOUND_WORKSPACE_ID),
    [catalog, current],
  )
  const [query, setQuery] = useState('')
  const [moving, setMoving] = useState(false)
  const operationPending = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape' || event.isComposing || operationPending.current) return
      onCancel()
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [onCancel])
  const search = useRef<InputRef>(null)
  const list = useRef<VirtuosoHandle>(null)
  const listId = useId()
  const results = useMemo(() => {
    const key = query.trim().toLowerCase()
    // 名称完全匹配排在最前，其次是名称包含和目录匹配。组内沿用工作区切换器的顺序。
    const matches: { id: string; name: string; path?: string }[][] = [[], [], []]
    for (const { id, name, directories } of candidates) {
      const label = name.toLowerCase()
      if (label.includes(key)) {
        matches[label === key ? 0 : 1].push({ id, name, path: directories[0] })
      } else {
        const path = directories.find((dir) => dir.toLowerCase().includes(key))
        if (path) matches[2].push({ id, name, path })
      }
    }
    return matches.flat()
  }, [candidates, query])

  // 目录推送可能重排或删除候选。只在用户更改搜索词时重选第一项，删除高亮项后回车不执行移动；
  // 首次打开时目录未就绪，则在目录到达后补选首项。
  const [selection, setSelection] = useState({ query, id: results[0]?.id })
  if (selection.query !== query || (selection.id === undefined && results.length > 0)) {
    setSelection({ query, id: results[0]?.id })
  }
  const active = results.findIndex((item) => item.id === selection.id)

  const select = async (id: number) => {
    if (operationPending.current) return
    operationPending.current = true
    setMoving(true)
    try {
      await onSelect(id)
      if (alive.current) onCancel()
    } catch (error) {
      if (alive.current) yakitNotify('error', t('SessionSpace.moveFailed', { error: String(error) }))
    } finally {
      operationPending.current = false
      if (alive.current) setMoving(false)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || operationPending.current) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (results[active]) void select(Number(results[active].id))
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!results.length) return
      const next =
        event.key === 'ArrowDown'
          ? (active + 1) % results.length
          : (Math.max(active, 0) - 1 + results.length) % results.length
      setSelection({ query, id: results[next].id })
      list.current?.scrollIntoView({ index: next })
    }
  }

  return (
    <YakitModal
      open
      centered
      type="white"
      size="large"
      width={460}
      title={title}
      subTitle={
        <span className={styles.session}>{getSessionDisplayTitle(session) || t('AIChatContent.newChatTitle')}</span>
      }
      headerStyle={{ padding: '16px 20px 8px' }}
      bodyStyle={{ padding: '4px 0 0' }}
      footer={null}
      closable={!moving}
      afterOpenChange={(open) => {
        if (open) search.current?.focus()
      }}
      onCancel={() => !operationPending.current && onCancel()}
    >
      <div
        className={styles.picker}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing && !operationPending.current) {
            event.preventDefault()
            onCancel()
          }
        }}
      >
        <div className={styles.search}>
          <YakitInput
            ref={search}
            autoFocus
            allowClear
            size="large"
            role="combobox"
            aria-label={t('SessionSpace.searchWorkspace')}
            aria-autocomplete="list"
            aria-controls={listId}
            aria-expanded
            aria-activedescendant={results[active] ? listId + '-' + results[active].id : undefined}
            prefix={<SearchOutlined size={16} color="currentColor" />}
            placeholder={t('SessionSpace.searchWorkspace')}
            suffix={<span className={styles.count}>{results.length}</span>}
            value={query}
            readOnly={moving}
            onChange={(event) => {
              setQuery(event.target.value)
              list.current?.scrollTo({ top: 0 })
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label={title}
          aria-busy={moving}
          className={styles.results}
          style={{ maxHeight: Math.max(2, candidates.length) * ROW_HEIGHT }}
        >
          {results.length ? (
            <Virtuoso
              ref={list}
              className={styles.list}
              data={results}
              fixedItemHeight={ROW_HEIGHT}
              computeItemKey={(_, item) => item.id}
              itemContent={(index, item) => (
                <div
                  role="option"
                  id={listId + '-' + item.id}
                  aria-selected={active === index}
                  aria-posinset={index + 1}
                  aria-setsize={results.length}
                  className={styles.option}
                  style={{ height: ROW_HEIGHT }}
                  onMouseMove={() => {
                    if (index !== active) setSelection({ query, id: item.id })
                  }}
                  onClick={() => void select(Number(item.id))}
                >
                  <CodepenOutlined size={16} color="currentColor" />
                  <div className={styles.details}>
                    <div className="yakit-content-single-ellipsis" title={item.name}>
                      {item.name}
                    </div>
                    {item.path && (
                      <div className={styles.path} title={item.path}>
                        {item.path}
                      </div>
                    )}
                  </div>
                  {index === active && (
                    <span className={styles.enter} aria-hidden>
                      ↵
                    </span>
                  )}
                </div>
              )}
            />
          ) : (
            <div role="status" className={styles.empty}>
              {candidates.length ? t('SessionSpace.noMatchingWorkspace') : t('SessionSpace.noAvailableWorkspace')}
            </div>
          )}
        </div>
        <div className={styles.actions}>
          <YakitButton
            type="text"
            icon={<PlusOutlined />}
            onClick={() => {
              if (!operationPending.current) onCreate(results.length ? undefined : query.trim())
            }}
            disabled={moving}
          >
            {t('SessionSpace.createWorkspace')}
          </YakitButton>
          {!unbound && (
            <YakitButton type="text2" onClick={() => void select(0)} disabled={moving}>
              {t('SessionSpace.moveToUnbound')}
            </YakitButton>
          )}
        </div>
      </div>
    </YakitModal>
  )
}

export default WorkspacePicker
