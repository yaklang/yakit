import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import { ChevronDownOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '../YakitButton/YakitButton'
import { YakitDropdownMenu } from '../YakitDropdownMenu/YakitDropdownMenu'
import { YakitInput } from '../YakitInput/YakitInput'
import { YakitRadioButtons } from '../YakitRadioButtons/YakitRadioButtons'
import { YakitSegmented } from '../YakitSegmented/YakitSegmented'
import { YakitSelect } from '../YakitSelect/YakitSelect'
import { YakitTag } from '../YakitTag/YakitTag'
import { MenuCollapseIcon } from '@/components/layout/MenuCollapseIcon'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { setClipboardText } from '@/utils/clipboard'
import { failed } from '@/utils/notification'
import { saveABSFileToOpen } from '@/utils/openWebsite'
import { Uint8ArrayToString } from '@/utils/str'
import {
  binaryTagNames,
  bytesToBase64,
  bytesToEscapedText,
  bytesToHex,
  bytesToUnquoteString,
  detectBinaryMagic,
  encodeBytesToTag,
  goUnquoteToBytes,
  isUtf8Bytes,
  readEncodedBytes,
  resolveBinaryTagName,
  textToByteMap,
  textToBytes,
  type BinaryFuzztagEntry,
  type BinaryTagKind,
} from './binaryFuzztag'
import styles from './BinaryFuzztagWorkspace.module.scss'

type Tab = 'hex' | 'text' | 'source'
type BatchFormat = 'hex' | 'text' | 'base64'
type Selection = [number, number]
type Snapshot = { bytes: Uint8Array; selection: Selection }
type NibbleState = { char: string; fromEmpty?: boolean }

const HEX_COLUMNS = Array.from({ length: 16 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase())
const SAMPLE_HEADER = Uint8Array.of(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00)
const BATCH_FORMATS: BatchFormat[] = ['hex', 'text', 'base64']
const FILL_PRESETS = [
  { label: '0x00', value: 0x00 },
  { label: "0x41 'A'", value: 0x41 },
  { label: '0xFF', value: 0xff },
]

const spliceBytes = (bytes: Uint8Array, start: number, count: number, insert: Uint8Array = new Uint8Array(0)) => {
  const next = new Uint8Array(bytes.length - count + insert.length)
  next.set(bytes.subarray(0, start))
  next.set(insert, start)
  next.set(bytes.subarray(start + count), start + insert.length)
  return next
}

const readSource = (kind: BinaryTagKind, source: string) => {
  if (kind !== 'unquote') return readEncodedBytes(kind, source)
  // 仅接收完整的 Go 双引号字符串：先校验合法转义，再复用通用解码
  if (!/^"(?:[^"\\\n]|\\(?:[abfnrtv"\\]|[0-3][0-7]{2}|x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}))*"$/.test(source)) {
    return null
  }
  for (const [, short, long] of source.matchAll(/\\(?:u([\da-fA-F]{4})|U([\da-fA-F]{8})|.)/g)) {
    if (!short && !long) continue
    const point = parseInt(short || long, 16)
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return null
  }
  return goUnquoteToBytes(source)
}

const sourceFor = (kind: BinaryTagKind, bytes: Uint8Array) => {
  if (kind === 'unquote') return bytesToUnquoteString(bytes)
  return kind === 'hex' ? bytesToHex(bytes) : bytesToBase64(bytes)
}

const findMatches = (bytes: Uint8Array, query: string) => {
  if (!query || !bytes.length) return { offsets: [] as number[], size: 0 }
  const compact = query.replace(/\s+/g, '')
  const hexNeedle = compact.length >= 2 ? readEncodedBytes('hex', compact) : null
  const textNeedle = new TextEncoder().encode(query)
  for (const needle of [hexNeedle, textNeedle]) {
    if (!needle?.length) continue
    const offsets: number[] = []
    for (
      let index = bytes.indexOf(needle[0]);
      index >= 0 && index <= bytes.length - needle.length;
      index = bytes.indexOf(needle[0], index + 1)
    ) {
      if (needle.every((byte, offset) => bytes[index + offset] === byte)) {
        offsets.push(index)
      }
    }
    if (offsets.length) return { offsets, size: needle.length }
  }
  return { offsets: [], size: 0 }
}

const isSearchMatch = (offset: number, { offsets, size }: ReturnType<typeof findMatches>) => {
  let start = 0
  let end = offsets.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (offsets[middle] <= offset) start = middle + 1
    else end = middle
  }
  return start > 0 && offset < offsets[start - 1] + size
}

const ByteInspector = ({
  bytes,
  lo,
  hi,
  onFill,
}: {
  bytes: Uint8Array
  lo: number
  hi: number
  onFill?: (byte: number) => void
}) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const count = bytes.length ? hi - lo + 1 : 0
  const view = new DataView(bytes.buffer, bytes.byteOffset + lo, Math.min(4, bytes.length - lo))
  const head = bytesToHex(bytes.subarray(lo, lo + 8))
  const rows = count
    ? [
        [t('YakitEditor.binaryWorkspaceOffset'), `0x${lo.toString(16)} (${lo})`],
        [t('YakitEditor.binaryWorkspaceRange'), `0x${lo.toString(16)}..0x${hi.toString(16)}`],
        ['Uint8 / Int8', `${view.getUint8(0)} / ${view.getInt8(0)}`],
        ['Uint16 LE', view.byteLength >= 2 ? String(view.getUint16(0, true)) : '—'],
        ['Uint16 BE', view.byteLength >= 2 ? String(view.getUint16(0, false)) : '—'],
        ['Uint32 LE', view.byteLength >= 4 ? String(view.getUint32(0, true)) : '—'],
        ['Uint32 BE', view.byteLength >= 4 ? String(view.getUint32(0, false)) : '—'],
        [t('YakitEditor.binaryWorkspaceMagic'), detectBinaryMagic(head) ?? '—'],
        [
          'ASCII/UTF-8',
          new TextDecoder()
            .decode(bytes.subarray(lo, Math.min(lo + 32, hi + 1)))
            .replace(/[\x00-\x1f\x7f\uFFFD]/g, '.') + (count > 32 ? '…' : ''),
        ],
      ]
    : []

  return (
    <aside className={styles.inspector} aria-label={t('YakitEditor.binaryWorkspaceInspectorTitle')}>
      <div className={styles['inspector-title']}>
        <strong>{t('YakitEditor.binaryWorkspaceInspectorTitle')}</strong>
        <span>{count} B</span>
      </div>
      {rows.length ? (
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd title={value}>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className={styles['inspector-empty']}>{t('YakitEditor.binaryWorkspaceInspectorEmpty')}</div>
      )}
      {onFill && (
        <div>
          <div className={styles['fill-label']}>{t('YakitEditor.binaryWorkspaceFill')}</div>
          <div className={styles['fill-actions']}>
            {FILL_PRESETS.map(({ value, label }) => (
              <YakitButton key={value} type="outline2" disabled={!count} onClick={() => onFill(value)}>
                {label}
              </YakitButton>
            ))}
          </div>
        </div>
      )}
      <p className={styles['inspector-hint']}>
        {onFill ? t('YakitEditor.binaryWorkspaceHintEdit') : t('YakitEditor.binaryWorkspaceHintReadOnly')}
      </p>
    </aside>
  )
}

interface Props {
  entry: BinaryFuzztagEntry
  initialData: Uint8Array
  readOnly: boolean
  onSubmit: (bytes: Uint8Array, kind: BinaryTagKind) => Promise<void>
  onCancel: () => void
}

export function BinaryFuzztagWorkspace({ entry, initialData, readOnly, onSubmit, onCancel }: Props) {
  const { t } = useI18nNamespaces(['yakitUi'])
  const editModes = [
    {
      label: t('YakitEditor.binaryWorkspaceOverwrite'),
      value: 'overwrite',
      title: t('YakitEditor.binaryWorkspaceOverwriteTip'),
    },
    {
      label: t('YakitEditor.binaryWorkspaceInsert'),
      value: 'insert',
      title: t('YakitEditor.binaryWorkspaceInsertTip'),
    },
  ]
  const batchFormatOptions = BATCH_FORMATS.map((value) => ({
    value,
    label: value === 'text' ? t('YakitEditor.binaryWorkspaceFormatText') : value === 'hex' ? 'HEX' : 'Base64',
  }))
  const batchPlaceholders: Record<BatchFormat, string> = {
    hex: t('YakitEditor.binaryWorkspaceBatchHexPlaceholder'),
    text: t('YakitEditor.binaryWorkspaceBatchTextPlaceholder'),
    base64: t('YakitEditor.binaryWorkspaceBatchBase64Placeholder'),
  }
  const sourceDescs: Record<BinaryTagKind, string> = {
    hex: t('YakitEditor.binaryWorkspaceSourceHexDesc'),
    base64: t('YakitEditor.binaryWorkspaceSourceBase64Desc'),
    unquote: t('YakitEditor.binaryWorkspaceSourceUnquoteDesc'),
  }
  const formatDiff = (from: number, to: number) => {
    const diff = to - from
    const delta = diff > 0 ? `+${diff}B` : diff < 0 ? `${diff}B` : t('YakitEditor.binaryWorkspaceLengthSame')
    return t('YakitEditor.binaryWorkspaceModified', { from, to, delta })
  }
  const [current, setCurrent] = useState<Snapshot>(() => ({
    bytes: initialData,
    selection: initialData.length ? [0, Math.min(3, initialData.length - 1)] : [0, 0],
  }))
  const {
    bytes,
    selection: [anchor, cursor],
  } = current
  const lo = Math.min(anchor, cursor)
  const hi = Math.max(anchor, cursor)

  const [kind, setKind] = useState(entry.kind)
  const tagName = resolveBinaryTagName(entry, kind)
  const [tab, setTab] = useState<Tab>('hex')
  const [draft, setDraft] = useState<string>()
  const [invalid, setInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'overwrite' | 'insert'>('overwrite')
  const [nibble, setNibble] = useState<NibbleState | null>(null)
  const [batchOpen, setBatchOpen] = useState(false)
  const [format, setFormat] = useState<BatchFormat>('hex')
  const [batchInput, setBatchInput] = useState('')
  const [query, setQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(-1)

  const history = useRef<{ undo: Snapshot[]; redo: Snapshot[] }>({ undo: [], redo: [] }).current
  const grid = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const list = useRef<VirtuosoHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const batchField = useRef<HTMLInputElement | null>(null)
  const textField = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    grid.current?.focus()
  }, [])

  const utfOk = useMemo(() => isUtf8Bytes(bytes), [bytes])
  const activeTab: Tab = tab === 'text' && !utfOk ? 'hex' : tab
  // 无损文本视图遇到非 UTF-8 字节会被禁用；一旦在文本视图键入出非 UTF-8，正式切到 HEX 并丢弃文本草稿，
  // 否则残留草稿会在视图恢复后覆盖期间的 HEX 编辑结果。
  useEffect(() => {
    if (tab === 'text' && !utfOk) {
      setTab('hex')
      setDraft(undefined)
    }
  }, [tab, utfOk])
  const matches = useMemo(() => findMatches(bytes, query), [bytes, query])
  const batchBytes = useMemo(
    () => (format === 'text' ? new TextEncoder().encode(batchInput) : readEncodedBytes(format, batchInput)),
    [format, batchInput],
  )
  const changed = useMemo(
    () => bytes.length !== initialData.length || bytes.some((byte, i) => byte !== initialData[i]),
    [bytes, initialData],
  )
  const displayText = useMemo(() => {
    if (draft !== undefined) return draft
    if (activeTab === 'text') return bytesToEscapedText(bytes)
    return activeTab === 'source' ? sourceFor(kind, bytes) : ''
  }, [bytes, draft, kind, activeTab])

  const revealRow = (offset: number) => {
    if (activeTab === 'hex') list.current?.scrollIntoView({ index: Math.floor(offset / 16) })
  }

  const select = (start: number, end = start, reveal = false) => {
    setNibble(null)
    setCurrent({ bytes, selection: [start, end] })
    if (reveal) revealRow(end)
  }

  const changeBytes = (next: Uint8Array, start = lo, end = start, recordUndo = true) => {
    if (readOnly) return
    if (recordUndo && next.length === bytes.length && next.every((byte, i) => byte === bytes[i])) return
    if (recordUndo) {
      history.undo.push(current)
      let retainedBytes = 0
      let first = history.undo.length - 1
      while (first > 0 && history.undo.length - first < 50) {
        retainedBytes += history.undo[first].bytes.length
        if (retainedBytes + history.undo[first - 1].bytes.length > 32 * 1024 * 1024) break
        first--
      }
      history.undo.splice(0, first)
      history.redo.length = 0
    }
    const clamp = (offset: number) => Math.max(0, Math.min(offset, Math.max(0, next.length - 1)))
    setNibble(null)
    setMatchIndex(-1)
    setCurrent({ bytes: next, selection: [clamp(start), clamp(end)] })
  }

  const restore = (direction: 'undo' | 'redo') => {
    const snapshot = history[direction].pop()
    if (!snapshot || readOnly) return
    history[direction === 'undo' ? 'redo' : 'undo'].push(current)
    setCurrent(snapshot)
    setNibble(null)
    setMatchIndex(-1)
    revealRow(snapshot.selection[1])
  }

  const switchTab = (next: Tab) => {
    if (invalid || activeTab === next || (next === 'text' && !utfOk)) return
    if (activeTab === 'text' && next === 'hex' && textField.current && bytes.length) {
      const map = textToByteMap(displayText)
      const { selectionStart, selectionEnd } = textField.current
      const offset = Math.min(map[selectionStart], bytes.length - 1)
      select(offset, Math.max(offset, map[selectionEnd] - 1), true)
    }
    setDraft(undefined)
    setNibble(null)
    setTab(next)
  }

  const deleteSelection = () => {
    if (bytes.length) changeBytes(spliceBytes(bytes, lo, hi - lo + 1))
    grid.current?.focus()
  }

  const openBatch = () => {
    setBatchOpen(true)
    setNibble(null)
    requestAnimationFrame(() => batchField.current?.focus())
  }

  const toggleBatch = () => {
    if (batchOpen) {
      setBatchOpen(false)
      setNibble(null)
      grid.current?.focus()
    } else {
      openBatch()
    }
  }

  const applyBatch = (action: 'before' | 'after' | 'replace' | 'fixed') => {
    if (!batchBytes?.length) return
    const position = action === 'after' && bytes.length ? hi + 1 : lo
    const count = bytes.length && (action === 'replace' || action === 'fixed') ? hi - lo + 1 : 0
    const insert = action === 'fixed' ? new Uint8Array(count) : batchBytes
    if (action === 'fixed') insert.set(batchBytes.subarray(0, count))
    changeBytes(spliceBytes(bytes, position, count, insert), position, position + insert.length - 1)
    setBatchInput('')
    requestAnimationFrame(() => batchField.current?.focus())
  }

  const handleHexKey = (key: string) => {
    const ch = key.toLowerCase()
    if (!nibble) {
      if (!bytes.length) {
        changeBytes(Uint8Array.of(parseInt(ch + '0', 16)), 0, 0)
        setNibble({ char: ch, fromEmpty: true })
        return
      }
      setCurrent({ bytes, selection: [lo, lo] })
      setNibble({ char: ch })
      return
    }
    const value = Uint8Array.of(parseInt(nibble.char + ch, 16))
    if (mode === 'overwrite' || nibble.fromEmpty) {
      if (bytes[lo] === value[0]) {
        select(Math.min(lo + 1, bytes.length - 1), undefined, true)
      } else {
        changeBytes(spliceBytes(bytes, lo, 1, value), lo + 1, lo + 1, !nibble.fromEmpty)
      }
    } else {
      changeBytes(spliceBytes(bytes, lo, 0, value), lo + 1)
    }
    revealRow(Math.min(lo + 1, bytes.length))
  }

  const handleWorkspaceKeyDown = (event: KeyboardEvent) => {
    const { key, ctrlKey, metaKey, shiftKey, altKey } = event
    if (key === 'Escape' && !busy) {
      event.preventDefault()
      onCancel()
      return
    }
    if ((ctrlKey || metaKey) && key.toLowerCase() === 'e' && activeTab === 'hex' && !readOnly && !busy) {
      event.preventDefault()
      toggleBatch()
      return
    }
    if (event.target !== grid.current || activeTab !== 'hex') return

    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -16, ArrowDown: 16 }[key]
    if (step !== undefined && bytes.length) {
      event.preventDefault()
      const next = Math.max(0, Math.min(bytes.length - 1, cursor + step))
      select(shiftKey ? anchor : next, next, true)
      return
    }
    if (readOnly || busy) return
    if (ctrlKey || metaKey) {
      const cmd = key.toLowerCase()
      if (cmd === 'z' || cmd === 'y') {
        event.preventDefault()
        restore(cmd === 'y' || shiftKey ? 'redo' : 'undo')
      }
      return
    }
    if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault()
      deleteSelection()
      return
    }
    if (!altKey && /^[0-9a-f]$/i.test(key)) {
      event.preventDefault()
      handleHexKey(key)
    }
  }

  const renderCell = (byte: number, offset: number, ascii = false) => {
    const isSelected = offset >= lo && offset <= hi
    const isMatch = isSearchMatch(offset, matches)
    const isNibble = !ascii && !!nibble && offset === lo
    const nonprint = ascii && (byte < 0x20 || byte > 0x7e)

    return (
      <span
        key={offset}
        className={ascii ? styles.asc : styles.cell}
        data-selected={isSelected || undefined}
        data-match={isMatch || undefined}
        data-nibble={isNibble || undefined}
        data-nonprint={nonprint || undefined}
        title={`0x${offset.toString(16)}`}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          dragging.current = true
          grid.current?.focus()
          select(event.shiftKey ? anchor : offset, offset)
        }}
        onPointerEnter={(event) => {
          if (dragging.current && event.buttons === 1) select(anchor, offset)
        }}
        onContextMenu={(event) => {
          if (readOnly || busy) return
          event.preventDefault()
          if (!isSelected) select(offset)
          openBatch()
        }}
      >
        {ascii
          ? nonprint
            ? '.'
            : String.fromCharCode(byte)
          : isNibble
            ? `${nibble.char}_`
            : byte.toString(16).padStart(2, '0')}
      </span>
    )
  }

  const tagText = () => encodeBytesToTag(kind, tagName, bytes)
  const isDirty = changed || kind !== entry.kind

  return (
    <section
      className={styles.workspace}
      aria-label={t(readOnly ? 'YakitEditor.binaryWorkspaceTitleView' : 'YakitEditor.binaryWorkspaceTitleEdit')}
      onKeyDown={handleWorkspaceKeyDown}
    >
      <header className={styles.header}>
        <div className={styles.actions}>
          <strong className={styles.title}>
            {t(readOnly ? 'YakitEditor.binaryWorkspaceTitleView' : 'YakitEditor.binaryWorkspaceTitleEdit')}
          </strong>
          <YakitSelect<BinaryTagKind>
            size="small"
            aria-label={t('YakitEditor.binaryWorkspaceTagType')}
            wrapperStyle={{ width: 146 }}
            value={kind}
            disabled={readOnly || invalid || busy}
            showSearch={false}
            options={Object.entries(binaryTagNames).map(([value, name]) => ({
              value,
              label: `{{${value === entry.kind ? entry.tagName : name}(...)}}`,
            }))}
            onChange={(value) => {
              setKind(value)
              setDraft(undefined)
            }}
          />
          {readOnly && (
            <YakitTag color="warning" size="small">
              {t('YakitEditor.binaryWorkspaceReadOnly')}
            </YakitTag>
          )}
        </div>
        <YakitSegmented
          size="small"
          wrapClassName={styles['view-tabs']}
          value={activeTab}
          disabled={invalid || busy}
          onChange={(value) => switchTab(value as Tab)}
          options={[
            { value: 'hex', label: t('YakitEditor.binaryWorkspaceTabHex') },
            {
              value: 'text',
              label: t('YakitEditor.binaryWorkspaceTabText'),
              disabled: !utfOk,
              title: utfOk ? undefined : t('YakitEditor.binaryWorkspaceTextDisabledTip'),
            },
            { value: 'source', label: t('YakitEditor.binaryWorkspaceTabSource') },
          ]}
        />
        <div className={styles.actions}>
          <YakitDropdownMenu
            menu={{
              data: [
                { key: 'raw', label: t('YakitEditor.binaryWorkspaceCopyRaw') },
                { key: 'hex', label: t('YakitEditor.binaryWorkspaceCopyHex') },
                { key: 'base64', label: t('YakitEditor.binaryWorkspaceCopyBase64') },
                { key: 'tag', label: t('YakitEditor.binaryWorkspaceCopyTag') },
              ],
              onClick: ({ key }) =>
                setClipboardText(
                  key === 'tag'
                    ? tagText()
                    : key === 'raw'
                      ? Uint8ArrayToString(bytes, 'latin1')
                      : sourceFor(key as 'hex' | 'base64', bytes),
                ),
            }}
          >
            <YakitButton type="outline2" disabled={invalid} icon={<ChevronDownOutlined size={12} />} iconPosition="end">
              {t('YakitEditor.binaryWorkspaceCopy')}
            </YakitButton>
          </YakitDropdownMenu>
          <YakitDropdownMenu
            menu={{
              data: [
                { key: 'bin', label: t('YakitEditor.binaryWorkspaceExportBin') },
                { key: 'txt', label: t('YakitEditor.binaryWorkspaceExportTxt') },
              ],
              onClick: ({ key }) =>
                saveABSFileToOpen(`binary-${tagName}-${Date.now()}.${key}`, key === 'bin' ? bytes : tagText()),
            }}
          >
            <YakitButton type="outline2" disabled={invalid} icon={<ChevronDownOutlined size={12} />} iconPosition="end">
              {t('YakitEditor.binaryWorkspaceExport')}
            </YakitButton>
          </YakitDropdownMenu>
          <YakitButton
            type="text2"
            aria-label={t('YakitEditor.binaryWorkspaceClose')}
            icon={<XOutlined size={14} />}
            disabled={busy}
            onClick={onCancel}
          />
        </div>
      </header>

      {activeTab === 'hex' ? (
        <>
          <div className={styles.toolbar}>
            <div className={styles.actions}>
              <YakitRadioButtons
                wrapClassName={styles['mode-options']}
                buttonStyle="solid"
                value={mode}
                options={editModes}
                disabled={readOnly || busy}
                onChange={(event) => {
                  setMode(event.target.value)
                  setNibble(null)
                  grid.current?.focus()
                }}
              />
              <YakitButton
                type="outline2"
                disabled={readOnly || busy}
                icon={<MenuCollapseIcon collapsed={!batchOpen} />}
                iconPosition="end"
                onClick={toggleBatch}
              >
                {t('YakitEditor.binaryWorkspaceBatchToggle')}
              </YakitButton>
              <YakitButton
                type="outline1"
                danger
                disabled={readOnly || !bytes.length || busy}
                onClick={deleteSelection}
              >
                {t('YakitEditor.binaryWorkspaceDeleteSelection')}
              </YakitButton>
              <YakitButton
                type="outline2"
                className={styles['history-button']}
                title={t('YakitEditor.binaryWorkspaceUndo')}
                disabled={readOnly || !history.undo.length || busy}
                onClick={() => {
                  restore('undo')
                  grid.current?.focus()
                }}
              >
                ↶
              </YakitButton>
              <YakitButton
                type="outline2"
                className={styles['history-button']}
                title={t('YakitEditor.binaryWorkspaceRedo')}
                disabled={readOnly || !history.redo.length || busy}
                onClick={() => {
                  restore('redo')
                  grid.current?.focus()
                }}
              >
                ↷
              </YakitButton>
              <YakitButton
                type="outline2"
                title={t('YakitEditor.binaryWorkspaceImportFileTip')}
                disabled={readOnly || busy}
                onClick={() => fileInput.current?.click()}
              >
                {t('YakitEditor.binaryWorkspaceImportFile')}
              </YakitButton>
              <input
                type="file"
                hidden
                ref={fileInput}
                onChange={async (event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  setBusy(true)
                  try {
                    const data = new Uint8Array(await file.arrayBuffer())
                    changeBytes(data, 0, Math.min(3, Math.max(0, data.length - 1)))
                  } catch (error) {
                    failed(`${t('YakitEditor.binaryWorkspaceImportFileFailed')}: ${error}`)
                  } finally {
                    setBusy(false)
                  }
                }}
              />
            </div>
            <div className={styles.actions}>
              <YakitInput
                size="small"
                aria-label={t('YakitEditor.binaryWorkspaceFindLabel')}
                wrapperStyle={{ width: 210 }}
                placeholder={t('YakitEditor.binaryWorkspaceFindPlaceholder')}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setMatchIndex(-1)
                }}
                onPressEnter={(event) => {
                  if (!matches.offsets.length) return
                  const direction = event.shiftKey ? -1 : 1
                  const base = matchIndex < 0 && direction < 0 ? 0 : matchIndex
                  const next = (base + direction + matches.offsets.length) % matches.offsets.length
                  setMatchIndex(next)
                  select(matches.offsets[next], matches.offsets[next] + matches.size - 1, true)
                }}
              />
              {query && (
                <span className={styles['search-stat']}>
                  {matchIndex >= 0 ? `${matchIndex + 1}/` : ''}
                  {t('YakitEditor.binaryWorkspaceSearchCount', { total: matches.offsets.length })}
                </span>
              )}
            </div>
          </div>

          {batchOpen && !readOnly && (
            <div className={styles.batch}>
              <YakitRadioButtons
                wrapClassName={styles['mode-options']}
                buttonStyle="solid"
                value={format}
                options={batchFormatOptions}
                onChange={(event) => setFormat(event.target.value)}
              />
              <YakitInput
                size="small"
                ref={(input) => {
                  batchField.current = input?.input ?? null
                }}
                aria-label={t('YakitEditor.binaryWorkspaceBatchField')}
                wrapperClassName={styles['batch-input']}
                value={batchInput}
                status={batchBytes === null ? 'error' : undefined}
                placeholder={batchPlaceholders[format]}
                onChange={(event) => setBatchInput(event.target.value)}
                onPressEnter={() => {
                  if (!busy) applyBatch('replace')
                }}
              />
              <span className={styles['batch-len']} data-invalid={batchBytes === null || undefined}>
                {batchBytes ? `${batchBytes.length}B` : t('YakitEditor.binaryWorkspaceInvalid')}
              </span>
              <YakitButton type="outline2" disabled={!batchBytes?.length || busy} onClick={() => applyBatch('before')}>
                {t('YakitEditor.binaryWorkspaceInsertBefore')}
              </YakitButton>
              <YakitButton type="outline2" disabled={!batchBytes?.length || busy} onClick={() => applyBatch('after')}>
                {t('YakitEditor.binaryWorkspaceInsertAfter')}
              </YakitButton>
              <YakitButton type="primary" disabled={!batchBytes?.length || busy} onClick={() => applyBatch('replace')}>
                {t('YakitEditor.binaryWorkspaceReplaceSelection')}
              </YakitButton>
              <YakitButton
                type="outline1"
                title={t('YakitEditor.binaryWorkspaceFixedReplaceTip')}
                disabled={!batchBytes?.length || !bytes.length || busy}
                onClick={() => applyBatch('fixed')}
              >
                {t('YakitEditor.binaryWorkspaceFixedReplace')}
              </YakitButton>
            </div>
          )}

          <div className={styles.body}>
            <div
              className={styles.grid}
              ref={grid}
              tabIndex={0}
              aria-label={t('YakitEditor.binaryWorkspaceGridLabel')}
              onPointerUp={() => {
                dragging.current = false
              }}
              onPointerLeave={() => {
                dragging.current = false
              }}
            >
              {bytes.length === 0 ? (
                <div className={styles.empty}>
                  <strong>{t('YakitEditor.binaryWorkspaceEmptyTitle')}</strong>
                  <p>{t('YakitEditor.binaryWorkspaceEmptyHint')}</p>
                  {!readOnly && (
                    <div className={styles.actions}>
                      <YakitButton type="primary" onClick={() => changeBytes(Uint8Array.of(0x00), 0, 0)}>
                        {t('YakitEditor.binaryWorkspaceInsertZero')}
                      </YakitButton>
                      <YakitButton type="outline2" onClick={openBatch}>
                        {t('YakitEditor.binaryWorkspaceBatchInput')}
                      </YakitButton>
                      <YakitButton type="outline2" onClick={() => changeBytes(SAMPLE_HEADER.slice(), 0, 3)}>
                        {t('YakitEditor.binaryWorkspaceSampleHeader')}
                      </YakitButton>
                    </div>
                  )}
                </div>
              ) : (
                <div className={styles['grid-content']}>
                  <div className={styles['grid-header']}>
                    <span className={styles.offset}>OFFSET</span>
                    <div className={styles.bytes}>
                      {HEX_COLUMNS.map((col, idx) => (
                        <Fragment key={col}>
                          {idx === 8 && <span className={styles.gap} />}
                          <span className={styles['col-label']}>{col}</span>
                        </Fragment>
                      ))}
                    </div>
                    <span className={`${styles.ascii} ${styles['ascii-header']}`}>ASCII</span>
                  </div>
                  <Virtuoso
                    ref={list}
                    style={{ flex: 1 }}
                    totalCount={Math.ceil(bytes.length / 16)}
                    fixedItemHeight={24}
                    initialTopMostItemIndex={Math.floor(cursor / 16)}
                    itemContent={(index) => {
                      const offset = index * 16
                      const row = Array.from(bytes.subarray(offset, offset + 16))
                      return (
                        <div className={styles.row}>
                          <span className={styles.offset}>{offset.toString(16).padStart(8, '0')}</span>
                          <div className={styles.bytes}>
                            {row.map((byte, i) => (
                              <Fragment key={offset + i}>
                                {i === 8 && <span className={styles.gap} />}
                                {renderCell(byte, offset + i)}
                              </Fragment>
                            ))}
                          </div>
                          <div className={styles.ascii}>{row.map((byte, i) => renderCell(byte, offset + i, true))}</div>
                        </div>
                      )
                    }}
                  />
                </div>
              )}
            </div>
            <ByteInspector
              bytes={bytes}
              lo={lo}
              hi={hi}
              onFill={
                readOnly || busy
                  ? undefined
                  : (byte) => {
                      const next = bytes.slice()
                      next.fill(byte, lo, hi + 1)
                      changeBytes(next, lo, hi)
                      grid.current?.focus()
                    }
              }
            />
          </div>
        </>
      ) : (
        <div className={styles['text-view']}>
          <div className={styles['text-header']}>
            <span>{activeTab === 'text' ? t('YakitEditor.binaryWorkspaceTextViewHint') : sourceDescs[kind]}</span>
            {invalid && (
              <span role="alert" className={styles.error}>
                {t('YakitEditor.binaryWorkspaceInvalidEncoding')}
              </span>
            )}
            {activeTab === 'text' && (
              <YakitButton size="small" type="outline1" onClick={() => switchTab('hex')}>
                {t('YakitEditor.binaryWorkspaceLocateHex')}
              </YakitButton>
            )}
          </div>
          <textarea
            ref={textField}
            spellCheck={false}
            aria-label={t(
              activeTab === 'text'
                ? 'YakitEditor.binaryWorkspaceTextViewLabel'
                : 'YakitEditor.binaryWorkspaceTabSource',
            )}
            value={displayText}
            readOnly={readOnly || busy}
            onChange={(event) => {
              const value = event.target.value
              setDraft(value)
              const next = activeTab === 'text' ? textToBytes(value) : readSource(kind, value)
              setInvalid(next === null)
              if (next) changeBytes(next)
            }}
          />
        </div>
      )}

      <footer className={styles.footer}>
        <div className={styles.meta}>
          <span>{t('YakitEditor.binaryWorkspaceMetaTag', { tag: `{{${tagName}(...)}}` })}</span>
          <span>{t('YakitEditor.binaryWorkspaceMetaSize', { size: bytes.length })}</span>
          <span>
            {t('YakitEditor.binaryWorkspaceMetaHead', {
              head: bytes.length ? `0x${bytesToHex(bytes.subarray(0, 8))}` : '—',
            })}
          </span>
          <span data-changed={isDirty || undefined}>
            {readOnly
              ? t('YakitEditor.binaryWorkspaceReadOnly')
              : isDirty
                ? formatDiff(initialData.length, bytes.length)
                : t('YakitEditor.binaryWorkspaceUnchanged')}
          </span>
        </div>
        <div className={styles.actions}>
          <YakitButton type="outline2" disabled={busy} onClick={onCancel}>
            {t('YakitEditor.binaryWorkspaceCancel')}
          </YakitButton>
          {!readOnly && (
            <YakitButton
              type="primary"
              loading={busy}
              disabled={invalid}
              onClick={async () => {
                if (busy) return
                setBusy(true)
                try {
                  await onSubmit(bytes, kind)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {t('YakitEditor.binaryWorkspaceSubmit')}
            </YakitButton>
          )}
        </div>
      </footer>
    </section>
  )
}
