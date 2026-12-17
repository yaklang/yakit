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

const HEX_COLUMNS = Array.from({ length: 16 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase())
const SAMPLE_HEADER = Uint8Array.of(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00)
const BATCH_FORMATS: BatchFormat[] = ['hex', 'text', 'base64']
const FILL_PRESETS = [
  { label: '0x00', value: 0x00 },
  { label: "0x41 'A'", value: 0x41 },
  { label: '0xFF', value: 0xff },
]

/** 选区落在字节上时返回闭区间。光标在最后一个字节之后时返回 null，避免把空位当成一个字节删掉或覆写。 */
const selectedByteRange = (bytes: Uint8Array, selection: Selection): [number, number] | null => {
  if (!bytes.length) return null
  const start = Math.min(selection[0], selection[1])
  if (start >= bytes.length) return null
  return [start, Math.min(Math.max(selection[0], selection[1]), bytes.length - 1)]
}

const spliceBytes = (bytes: Uint8Array, start: number, count: number, insert: Uint8Array = new Uint8Array(0)) => {
  const next = new Uint8Array(bytes.length - count + insert.length)
  next.set(bytes.subarray(0, start))
  next.set(insert, start)
  next.set(bytes.subarray(start + count), start + insert.length)
  return next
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
  const hasRange = bytes.length > 0 && lo < bytes.length
  const rangeLo = hasRange ? lo : 0
  const rangeHi = hasRange ? Math.min(hi, bytes.length - 1) : 0
  const count = hasRange ? rangeHi - rangeLo + 1 : 0
  const view = new DataView(bytes.buffer, bytes.byteOffset + rangeLo, Math.min(4, Math.max(0, bytes.length - rangeLo)))
  const head = bytesToHex(bytes.subarray(rangeLo, rangeLo + 8))
  const rows = count
    ? [
        [t('YakitEditor.binaryWorkspaceOffset'), `0x${rangeLo.toString(16)} (${rangeLo})`],
        [t('YakitEditor.binaryWorkspaceRange'), `0x${rangeLo.toString(16)}..0x${rangeHi.toString(16)}`],
        ['Uint8 / Int8', `${view.getUint8(0)} / ${view.getInt8(0)}`],
        ['Uint16 LE', view.byteLength >= 2 ? String(view.getUint16(0, true)) : '—'],
        ['Uint16 BE', view.byteLength >= 2 ? String(view.getUint16(0, false)) : '—'],
        ['Uint32 LE', view.byteLength >= 4 ? String(view.getUint32(0, true)) : '—'],
        ['Uint32 BE', view.byteLength >= 4 ? String(view.getUint32(0, false)) : '—'],
        [t('YakitEditor.binaryWorkspaceMagic'), detectBinaryMagic(head) ?? '—'],
        [
          'ASCII/UTF-8',
          new TextDecoder()
            .decode(bytes.subarray(rangeLo, Math.min(rangeLo + 32, rangeHi + 1)))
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
  type EditState = Snapshot & { nibble: string | null }
  const [editState, setEditState] = useState<EditState>(() => ({
    bytes: initialData,
    selection: initialData.length ? [0, Math.min(3, initialData.length - 1)] : [0, 0],
    nibble: null,
  }))
  const editRef = useRef(editState)
  const updateEdit = (updater: (prev: EditState) => EditState) => {
    const next = updater(editRef.current)
    if (next === editRef.current) return next
    editRef.current = next
    setEditState(next)
    return next
  }
  const {
    bytes,
    selection: [anchor, cursor],
    nibble,
  } = editState
  const lo = Math.min(anchor, cursor)
  const hi = Math.max(anchor, cursor)
  const hasByteSelection = selectedByteRange(bytes, [anchor, cursor]) !== null

  const [kind, setKind] = useState(entry.kind)
  const tagName = resolveBinaryTagName(entry, kind)
  const sourceLabel = t('YakitEditor.binaryWorkspaceTabSource', {
    format: { hex: 'HEX', base64: 'BASE', unquote: 'unquote' }[kind],
  })
  const [tab, setTab] = useState<Tab>('hex')
  const [draft, setDraft] = useState<string>()
  const [invalidSource, setInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const runBusy = async (task: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await task()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  const [mode, setMode] = useState<'overwrite' | 'insert'>('overwrite')
  const invalid = invalidSource || nibble !== null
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

  const clearNibble = () => updateEdit((prev) => (prev.nibble === null ? prev : { ...prev, nibble: null }))

  const select = (start: number, end = start, reveal = false) => {
    updateEdit((prev) => ({ bytes: prev.bytes, selection: [start, end], nibble: null }))
    if (reveal) revealRow(end)
  }

  const changeBytes = (next: Uint8Array, start?: number, end?: number) => {
    if (readOnly) return
    const prev = editRef.current
    if (next.length === prev.bytes.length && next.every((byte, i) => byte === prev.bytes[i])) return
    const prevLo = Math.min(prev.selection[0], prev.selection[1])
    const nextStart = start ?? prevLo
    const nextEnd = end ?? nextStart
    history.undo.push({ bytes: prev.bytes, selection: prev.selection })
    let retainedBytes = 0
    let first = history.undo.length - 1
    while (first > 0 && history.undo.length - first < 50) {
      retainedBytes += history.undo[first].bytes.length
      if (retainedBytes + history.undo[first - 1].bytes.length > 32 * 1024 * 1024) break
      first--
    }
    history.undo.splice(0, first)
    history.redo.length = 0
    // 上界是 next.length：光标可以停在最后一个字节之后，下一次输入才会追加而不是盖掉刚写入的字节。
    const clamp = (offset: number) => Math.max(0, Math.min(offset, next.length))
    setMatchIndex(-1)
    updateEdit(() => ({ bytes: next, selection: [clamp(nextStart), clamp(nextEnd)], nibble: null }))
  }

  const restore = (direction: 'undo' | 'redo') => {
    const snapshot = history[direction].pop()
    if (!snapshot || readOnly) return
    const prev = editRef.current
    history[direction === 'undo' ? 'redo' : 'undo'].push({ bytes: prev.bytes, selection: prev.selection })
    updateEdit(() => ({ ...snapshot, nibble: null }))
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
    clearNibble()
    setTab(next)
  }

  const deleteSelection = (backspace = false) => {
    const { bytes: curBytes, selection } = editRef.current
    const range = selectedByteRange(curBytes, selection)
    if (range) {
      changeBytes(spliceBytes(curBytes, range[0], range[1] - range[0] + 1), range[0])
    } else if (backspace && curBytes.length) {
      // 光标在末尾之后：退格删掉前一个字节，并继续停在新的末尾。
      changeBytes(curBytes.subarray(0, curBytes.length - 1), curBytes.length - 1)
    }
    grid.current?.focus()
  }

  const openBatch = () => {
    setBatchOpen(true)
    clearNibble()
    requestAnimationFrame(() => batchField.current?.focus())
  }

  const toggleBatch = () => {
    if (batchOpen) {
      setBatchOpen(false)
      clearNibble()
      grid.current?.focus()
    } else {
      openBatch()
    }
  }

  const applyBatch = (action: 'before' | 'after' | 'replace' | 'fixed') => {
    if (!batchBytes?.length) return
    const {
      bytes: curBytes,
      selection: [a, b],
    } = editRef.current
    const range = selectedByteRange(curBytes, [a, b])
    // 光标停在末尾之后没有字节可选：替换会变成追加，定长替换则会静默返回。
    if ((action === 'replace' || action === 'fixed') && !range) return
    const insert = action === 'fixed' ? new Uint8Array(range ? range[1] - range[0] + 1 : 0) : batchBytes
    if (!insert.length) return
    if (action === 'fixed' && range) insert.set(batchBytes.subarray(0, insert.length))
    const position = !range ? curBytes.length : action === 'after' ? range[1] + 1 : range[0]
    const count = range && (action === 'replace' || action === 'fixed') ? range[1] - range[0] + 1 : 0
    changeBytes(spliceBytes(curBytes, position, count, insert), position, position + insert.length - 1)
    setBatchInput('')
    requestAnimationFrame(() => batchField.current?.focus())
  }

  const handleHexKey = (key: string) => {
    const ch = key.toLowerCase()
    const prev = editRef.current
    const curLo = Math.min(prev.selection[0], prev.selection[1])
    if (!prev.nibble) {
      // 两位输齐后再改字节，空标签也不提前补零。
      updateEdit((state) => ({ bytes: state.bytes, selection: [curLo, curLo], nibble: ch }))
      return
    }
    const value = Uint8Array.of(parseInt(prev.nibble + ch, 16))
    // 光标已经在末尾之后时没有字节可覆写，覆写模式也改为追加。
    const overwrite = mode === 'overwrite' && curLo < prev.bytes.length
    if (overwrite && prev.bytes[curLo] === value[0]) {
      select(Math.min(curLo + 1, prev.bytes.length), undefined, true)
    } else {
      changeBytes(spliceBytes(prev.bytes, curLo, overwrite ? 1 : 0, value), curLo + 1)
    }
    revealRow(Math.min(curLo + 1, editRef.current.bytes.length))
  }

  const handleWorkspaceKeyDown = (event: KeyboardEvent) => {
    const { key, ctrlKey, metaKey, shiftKey, altKey } = event
    if (key === 'Escape' && !busyRef.current) {
      event.preventDefault()
      onCancel()
      return
    }
    if ((ctrlKey || metaKey) && key.toLowerCase() === 'e' && activeTab === 'hex' && !readOnly && !busyRef.current) {
      event.preventDefault()
      toggleBatch()
      return
    }
    if (event.target !== grid.current || activeTab !== 'hex') return

    const cur = editRef.current
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -16, ArrowDown: 16 }[key]
    if (step !== undefined && cur.bytes.length) {
      event.preventDefault()
      const next = Math.max(0, Math.min(cur.bytes.length, cur.selection[1] + step))
      select(shiftKey ? cur.selection[0] : next, next, true)
      return
    }
    if (readOnly || busyRef.current) return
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
      if (cur.nibble) clearNibble()
      else deleteSelection(key === 'Backspace')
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
            ? `${nibble}_`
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
            aria-label={t('YakitEditor.binaryTagType')}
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
              label: t('YakitEditor.binaryLosslessText'),
              disabled: !utfOk,
              title: utfOk ? undefined : t('YakitEditor.binaryWorkspaceTextDisabledTip'),
            },
            { value: 'source', label: sourceLabel },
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
                  clearNibble()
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
                disabled={readOnly || !hasByteSelection || busy}
                onClick={() => deleteSelection()}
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
                  await runBusy(async () => {
                    try {
                      const data = new Uint8Array(await file.arrayBuffer())
                      changeBytes(data, 0, Math.min(3, Math.max(0, data.length - 1)))
                    } catch (error) {
                      failed(`${t('YakitEditor.binaryWorkspaceImportFileFailed')}: ${error}`)
                    }
                  })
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
                  if (!busy && hasByteSelection) applyBatch('replace')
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
              <YakitButton
                type="primary"
                disabled={!batchBytes?.length || !hasByteSelection || busy}
                onClick={() => applyBatch('replace')}
              >
                {t('YakitEditor.binaryWorkspaceReplaceSelection')}
              </YakitButton>
              <YakitButton
                type="outline1"
                title={t('YakitEditor.binaryWorkspaceFixedReplaceTip')}
                disabled={!batchBytes?.length || !hasByteSelection || busy}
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
                  <strong>{nibble ? nibble + '_' : t('YakitEditor.binaryWorkspaceEmptyTitle')}</strong>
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
                      const {
                        bytes: curBytes,
                        selection: [a, b],
                      } = editRef.current
                      const range = selectedByteRange(curBytes, [a, b])
                      if (!range) return
                      const next = curBytes.slice()
                      next.fill(byte, range[0], range[1] + 1)
                      changeBytes(next, range[0], range[1])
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
            aria-label={activeTab === 'text' ? t('YakitEditor.binaryWorkspaceTextViewLabel') : sourceLabel}
            value={displayText}
            readOnly={readOnly || busy}
            onChange={(event) => {
              const value = event.target.value
              setDraft(value)
              const next = activeTab === 'text' ? textToBytes(value) : readEncodedBytes(kind, value)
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
                if (busyRef.current || invalidSource || editRef.current.nibble !== null) return
                await runBusy(async () => {
                  await onSubmit(editRef.current.bytes, kind)
                })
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
