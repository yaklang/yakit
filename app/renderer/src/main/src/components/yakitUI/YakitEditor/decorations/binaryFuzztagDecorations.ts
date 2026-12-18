import { monaco } from 'react-monaco-editor'
import {
  NBSP,
  type BinaryFuzztagEntry,
  type BinaryTagKind,
  detectBinaryMagic,
  findBinaryFuzztags,
  sanitizeChipText,
  truncateMiddle,
} from '../binaryFuzztag'
import type { BinaryFindHighlights } from '../BinaryFuzztagFind'

const KIND_BADGE: Record<BinaryTagKind, string> = {
  hex: 'HEX',
  base64: 'B64',
  unquote: 'BIN',
}

const formatSize = (size: number) =>
  size < 1024 ? `${size}B` : size < 1048576 ? `${(size / 1024).toFixed(1)}KB` : `${(size / 1048576).toFixed(1)}MB`

const cleanInlineText = (text: string, max: number) => sanitizeChipText(truncateMiddle(text, max))

const buildInlineHint = (entry: BinaryFuzztagEntry, emptyLabel: string) => {
  const { byteLength, previewText, previewHex } = entry
  const value = previewText
    ? `="${cleanInlineText(previewText, 14)}"`
    : `${previewHex ? '0x' + previewHex : emptyLabel}·${byteLength}`
  return value + NBSP + '✎'
}

const buildFoldedLabel = (entry: BinaryFuzztagEntry, emptyLabel: string) => {
  const badge = KIND_BADGE[entry.kind]
  const magic = detectBinaryMagic(entry.previewHex)
  const size = formatSize(entry.byteLength)
  if (!entry.byteLength) return `${badge}·${emptyLabel}·0B`
  if (magic) return `${badge}·${magic.replace(/ /g, NBSP)}·${size}·${entry.previewHex}`
  if (entry.previewText) return `${badge}·${cleanInlineText(entry.previewText, 18)}·${size}`
  return `${badge}·${size}·0x${entry.previewHex}`
}

export interface BinaryFuzztagHit extends WrapHit {
  entry: BinaryFuzztagEntry
  range: monaco.Range
  version: number
  expanded: boolean
  searchHit: boolean
}

const MAX_INLINE_SOURCE_CHARS = 74

const truncateBodyByPx = (ctx: CanvasRenderingContext2D, chars: string[], maxPx: number) => {
  let prefix = ''
  for (const char of chars) {
    if (ctx.measureText(prefix + char + '…').width > maxPx + 1) break
    prefix += char
  }
  return prefix + '…'
}

// 拆分标签外壳与可收缩参数，空标签或单字符内容不可收缩。
export const splitInlineTag = (text: string) => {
  const open = text.indexOf('(')
  const close = text.lastIndexOf(')')
  if (open < 0 || close <= open) return { head: text, body: '', tail: '', minBody: '' }
  const rawInner = text.slice(open + 1, close)
  const quoted = rawInner.length >= 2 && rawInner.startsWith('"') && rawInner.endsWith('"')
  const head = quoted ? text.slice(0, open + 2) : text.slice(0, open + 1)
  const tail = quoted ? text.slice(close - 1) : text.slice(close)
  const body = quoted ? rawInner.slice(1, -1) : rawInner
  if (Array.from(body).length <= 1) return { head: text, body: '', tail: '', minBody: '' }
  return { head, body, tail, minBody: '…' }
}

// 只省略参数内容，最小可压缩到 {{hexd(…)}}；空标签外壳不可压缩。
export const inlineSource = (text: string, max = MAX_INLINE_SOURCE_CHARS) => {
  if (text.length <= max) return text
  const parts = splitInlineTag(text)
  if (!parts.body) return text
  const keep = Math.max(1, max - parts.head.length - parts.tail.length)
  const chars = Array.from(parts.body)
  if (chars.length <= keep) return text
  return parts.head + chars.slice(0, keep - 1).join('') + '…' + parts.tail
}

// Monaco 只按源码列数折行，看不到标签实际画出来有多宽。
// 这里把每个标签换成等宽占位，用 Monaco 自己的折行结果，再映射回源码位置。
type Injection = { column?: number; options: monaco.editor.InjectedTextOptions }
type Projection = { breakOffsets: number[]; wrappedTextIndentLength: number }
type BreakComputer = {
  addRequest(text: string, injections: Injection[] | null, previous: Projection | null): void
  finalize(): (Projection | null)[]
}
type WrappedLines = { createLineBreaksComputer(): BreakComputer; wrappingColumn: number }

type WrapHit = {
  entry?: BinaryFuzztagEntry
  compactHint?: string
  minBodyWidth?: number
  bodyCharsLimit?: number
  range: { startLineNumber: number; endLineNumber: number; startColumn: number; endColumn: number }
  sourceLabel: string
  label: string
  badge: string
  folded: boolean
  slotColumns?: number
  pillWidth?: number
}

const isLargeFileMarker = (
  data: unknown,
): data is { kind: 'multipart' | 'body'; lineNumber: number; lineLength: number } => {
  if (!data || typeof data !== 'object') return false
  const marker = data as { kind?: unknown; lineNumber?: unknown; lineLength?: unknown; sourceLabel?: unknown }
  return (
    (marker.kind === 'multipart' || marker.kind === 'body') &&
    typeof marker.lineNumber === 'number' &&
    typeof marker.lineLength === 'number' &&
    typeof marker.sourceLabel !== 'string'
  )
}

const singleLineTags = (injections: Injection[]) => {
  const tags = new Set<WrapHit>()
  const extras: { offset: number; text: string }[] = []
  for (const { column, options } of injections) {
    if (isLargeFileMarker(options.attachedData)) {
      const marker = options.attachedData
      tags.add({
        range: {
          startLineNumber: marker.lineNumber,
          endLineNumber: marker.lineNumber,
          startColumn: 1,
          endColumn: marker.lineLength + 1,
        },
        sourceLabel: '',
        label: options.content,
        badge: '',
        folded: true,
      })
      continue
    }
    const hit = options.attachedData as BinaryFuzztagHit | undefined
    if (!hit || typeof hit.sourceLabel !== 'string') {
      if (typeof column === 'number' && options.content) extras.push({ offset: column - 1, text: options.content })
      continue
    }
    if (hit.expanded) continue
    if (!hit.range || hit.range.startLineNumber !== hit.range.endLineNumber) return
    delete hit.slotColumns
    tags.add(hit)
  }
  return {
    tags: [...tags].sort((a, b) => a.range.startColumn - b.range.startColumn),
    extras: extras.sort((a, b) => a.offset - b.offset),
  }
}

const MIN_HINT_WIDTH = 30

const fitTagColumns = (
  text: string,
  tags: WrapHit[],
  ctx: CanvasRenderingContext2D,
  font: { fontSize: number; fontFamily: string; typicalHalfwidthCharacterWidth: number },
  limit: number,
) => {
  const cell = font.typicalHalfwidthCharacterWidth
  const hintFont = `500 ${font.fontSize - 2}px ${font.fontFamily}`
  const sourceFont = `${font.fontSize}px ${font.fontFamily}`
  const columns = (width: number) => Math.max(3, Math.ceil(width / cell))
  const sizes = tags.map((hit) => {
    ctx.font = `700 10px ${font.fontFamily}`
    const badge = hit.badge ? Math.ceil(ctx.measureText(hit.badge).width) + 10 : 0
    ctx.font = sourceFont
    const original = hit.entry?.originalTagText ?? ''
    hit.sourceLabel = hit.folded ? '' : inlineSource(original)
    const parts = hit.folded ? undefined : splitInlineTag(original)
    const bodyChars = parts?.body ? Array.from(parts.body) : []
    const maxBodyChars = parts ? Math.max(1, MAX_INLINE_SOURCE_CHARS - parts.head.length - parts.tail.length) : 0
    const capped = bodyChars.length > maxBodyChars
    const headWidth = parts ? ctx.measureText(parts.head).width : 0
    const tailWidth = parts ? ctx.measureText(parts.tail).width : 0
    const fullBodyWidth = !parts?.body
      ? 0
      : capped
        ? Math.ceil(ctx.measureText(bodyChars.slice(0, maxBodyChars - 1).join('') + '…').width)
        : Math.ceil(ctx.measureText(parts.body).width)
    const minBodyWidth = parts?.minBody ? Math.ceil(ctx.measureText(parts.minBody).width) : 0
    const fullSource = hit.folded ? 0 : Math.ceil(headWidth + fullBodyWidth + tailWidth)
    const minSource = hit.folded ? 0 : Math.ceil(headWidth + minBodyWidth + tailWidth)
    ctx.font = hit.folded ? `600 12px ${font.fontFamily}` : hintFont
    // 与样式中的边框、内边距和间距相加后的宽度一致（徽标与转义外壳不可压缩）。
    const fixedNoHint = badge + (hit.folded ? 16 : 11)
    const fixedWithHint = hit.folded ? fixedNoHint : fixedNoHint + 3
    const label = Math.ceil(ctx.measureText(hit.label).width)
    const hint = hit.folded ? label : label + 10
    const minHint = hit.folded ? Math.min(hint, 12 * cell) : 0
    const min = columns(fixedNoHint + minSource + minHint)
    hit.slotColumns = columns(fixedWithHint + fullSource + hint)
    hit.pillWidth = undefined
    hit.compactHint = undefined
    hit.minBodyWidth = minBodyWidth || undefined
    hit.bodyCharsLimit = capped ? maxBodyChars : undefined
    return {
      hit,
      min,
      fixedNoHint,
      fixedWithHint,
      headWidth,
      tailWidth,
      fullSource,
      bodyChars,
      fullBodyWidth,
      parts,
      cappedLimit: capped ? maxBodyChars : undefined,
      hint,
      badge,
      original,
      extra: hit.slotColumns - min,
    }
  })
  if (limit < 2) return

  // 宽度不够时：先压缩黑框原文（可压缩到消失），再压缩左侧转义参数，最小可压到 {{tag(…)}}；外壳与「改」徽标不压缩。
  const fitInline = (
    {
      hit,
      min,
      fixedNoHint,
      fixedWithHint,
      headWidth,
      tailWidth,
      fullSource,
      bodyChars,
      fullBodyWidth,
      parts,
      cappedLimit,
      hint,
      original,
    }: (typeof sizes)[number],
    share: number,
  ) => {
    const width = Math.max(min, share)
    const slotPx = width * cell
    if (slotPx < fixedNoHint + fullSource) {
      hit.compactHint = ''
      const availBodyPx = Math.max(0, slotPx - fixedNoHint - headWidth - tailWidth)
      if (parts && availBodyPx + 1 < fullBodyWidth) {
        ctx.font = sourceFont
        const body = truncateBodyByPx(ctx, bodyChars, availBodyPx)
        hit.bodyCharsLimit = body === '…' ? 1 : Math.max(1, Math.floor(availBodyPx / cell))
        hit.sourceLabel = parts.head + body + parts.tail
      } else {
        hit.bodyCharsLimit = cappedLimit
        hit.sourceLabel = inlineSource(original)
      }
      return width
    }
    hit.bodyCharsLimit = cappedLimit
    hit.sourceLabel = inlineSource(original)
    const preview = slotPx - fixedWithHint - fullSource
    if (preview >= hint) {
      hit.compactHint = undefined
      return Math.min(width, columns(fixedWithHint + fullSource + hint))
    }
    if (!hit.entry) {
      hit.compactHint = ''
      return Math.min(width, columns(fixedNoHint + fullSource))
    }
    const { previewText, previewHex, lastHex } = hit.entry
    ctx.font = hintFont
    const noEdit = hit.label.replace(/\s*✎$/, '')
    const measureHint = (value: string) => Math.ceil(ctx.measureText(value).width) + 10
    if (previewText) {
      const shortText = cleanInlineText(previewText, 14)
      const shortWidth = measureHint(shortText)
      if (measureHint(noEdit) <= preview) {
        hit.compactHint = noEdit
        return Math.min(width, columns(fixedWithHint + fullSource + measureHint(noEdit)))
      }
      if (shortWidth <= preview || preview >= MIN_HINT_WIDTH) {
        hit.compactHint = shortText
        return Math.min(width, columns(fixedWithHint + fullSource + Math.min(preview, shortWidth)))
      }
      hit.compactHint = ''
      return Math.min(width, columns(fixedNoHint + fullSource))
    }
    const choices = [noEdit]
    if (previewHex) choices.push('0x' + previewHex)
    if (lastHex) choices.push('0x…' + lastHex, '…' + lastHex, lastHex)
    const picked = choices.find((value) => measureHint(value) <= preview)
    if (!picked) {
      hit.compactHint = ''
      return Math.min(width, columns(fixedNoHint + fullSource))
    }
    hit.compactHint = picked
    return Math.min(width, columns(fixedWithHint + fullSource + measureHint(picked)))
  }

  // 同一行先留足每个标签的最小宽度，放不下的标签从下一行重新分配。
  let room = limit - ((tags[0].range.startColumn - 1) % limit)
  let row: typeof sizes = []
  const fitRow = () => {
    row.sort((a, b) => a.extra - b.extra)
    for (const [index, size] of row.entries()) {
      const { hit, min, badge } = size
      const next = min + Math.floor(room / (row.length - index))
      const share = hit.folded ? Math.max(3, next) : Math.max(min, next)
      if (share < hit.slotColumns!) {
        hit.slotColumns = hit.folded ? share : fitInline(size, share)
        if (hit.folded) hit.pillWidth = Math.max(0, share * cell - badge - 4)
      }
      room -= hit.slotColumns! - min
    }
  }
  for (const [index, size] of sizes.entries()) {
    const gap = index ? size.hit.range.startColumn - tags[index - 1].range.endColumn : 0
    if (gap + size.min > room) {
      fitRow()
      row = []
      const prefix = text.slice(size.hit.range.startColumn - 1 - gap, size.hit.range.startColumn - 1)
      room = limit - (gap + size.min <= limit && /^&[^&\s]*$/.test(prefix) ? gap : 0)
    } else room -= gap
    row.push(size)
    room -= size.min
  }
  fitRow()
}

// 折叠和内联预览都隐藏了源码。移动光标和拖选时跳过整块，删除时交给 Monaco 处理完整选区。
export const keepTypingOutsideBinaryTag = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const tagAt = ({ lineNumber, column }: monaco.IPosition) =>
    editor
      .getModel()
      ?.getLineDecorations(lineNumber)
      ?.find(
        ({ range, options }) =>
          (options.inlineClassName === 'binary-fuzz-hidden' ||
            options.inlineClassName?.startsWith('binary-fuzz-inline ')) &&
          range.startColumn < column &&
          column < range.endColumn,
      )?.range

  const cursor = editor.onDidChangeCursorSelection(({ selection, secondarySelections, oldSelections, source }) => {
    if (source === 'api' && !selection.isEmpty()) return
    const selections = [selection, ...secondarySelections]
    const next = selections.map((item, i) => {
      const pos = item.getPosition()
      const tag = tagAt(pos)
      if (!tag) return item
      const from = item.isEmpty() ? oldSelections?.[i]?.getPosition() : item.getSelectionStart()
      const edge = from && pos.isBefore(from) ? tag.getStartPosition() : tag.getEndPosition()
      return monaco.Selection.fromPositions(item.isEmpty() ? edge : item.getSelectionStart(), edge)
    })
    if (next.some((item, i) => item !== selections[i])) editor.setSelections(next)
  })

  const key = editor.onKeyDown(({ keyCode }) => {
    if (keyCode !== monaco.KeyCode.Delete && keyCode !== monaco.KeyCode.Backspace) return
    const selections = editor.getSelections() ?? []
    const next = selections.map((item) => {
      if (!item.isEmpty()) return item
      const pos = item.getPosition()
      const tag = tagAt(pos.delta(0, keyCode === monaco.KeyCode.Delete ? 1 : -1))
      return tag ? monaco.Selection.fromRange(tag, monaco.SelectionDirection.LTR) : item
    })
    if (next.some((item, i) => item !== selections[i])) editor.setSelections(next)
  })
  return () => {
    cursor.dispose()
    key.dispose()
  }
}

export const installBinaryWrapping = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const view = editor as typeof editor & { _getViewModel?(): { _lines: WrappedLines } | null }
  const lines = view._getViewModel?.()?._lines
  if (!lines || typeof lines.createLineBreaksComputer !== 'function') return
  const create = lines.createLineBreaksComputer
  const canvas = document.createElement('canvas').getContext('2d')
  lines.createLineBreaksComputer = function () {
    const native = create.call(this)
    let visual: BreakComputer | undefined
    const backToSource = new Map<number, (offset: number) => number>()
    let row = 0
    return {
      addRequest(text, injections, previous) {
        const index = row++
        native.addRequest(text, injections, previous)
        const parsed = injections?.length ? singleLineTags(injections) : undefined
        if (!parsed?.tags.length || !canvas) return
        const { tags, extras } = parsed
        const font = editor.getOption(monaco.editor.EditorOption.fontInfo)
        fitTagColumns(text, tags, canvas, font, lines.wrappingColumn)
        let shown = ''
        let copiedUntil = 0
        let injected = 0
        let extraIndex = 0
        const appendPlain = (end: number) => {
          let segment = ''
          let cursor = copiedUntil
          while (extraIndex < extras.length && extras[extraIndex].offset <= end) {
            const extra = extras[extraIndex++]
            const at = Math.max(cursor, extra.offset)
            segment += text.slice(cursor, at) + extra.text
            injected += extra.text.length
            cursor = at
          }
          segment += text.slice(cursor, end)
          copiedUntil = end
          return segment
        }
        const slots: { left: number; right: number; start: number; end: number }[] = []
        for (const [i, hit] of tags.entries()) {
          const from = hit.range.startColumn - 1
          const gap = appendPlain(from)
          const columns = hit.slotColumns!
          // 用 Monaco 识别的左右括号标记可折行的边界，让 &key= 和标签尽量同行。
          const join = /^&[^&\s]*$/.test(gap) && gap.length + columns <= lines.wrappingColumn
          shown += gap.replace(/^&/, '[')
          const left = shown.length
          shown += `${join ? 'x' : '['}${'x'.repeat(columns - 2)}]`
          copiedUntil = hit.range.endColumn - 1
          let start = from + injected
          while (extraIndex < extras.length && extras[extraIndex].offset < copiedUntil) {
            injected += extras[extraIndex++].text.length
          }
          // 同列时 Monaco 先插入下一个标签的 before，再插入上一个标签的 after。
          const prev = tags[i - 1]
          if (prev && !prev.folded && hit.folded && prev.range.endColumn === hit.range.startColumn) {
            start -= prev.label.length + prev.badge.length
            slots[i - 1].end = start
          }
          injected += hit.label.length + hit.badge.length
          slots.push({ left, right: shown.length, start, end: copiedUntil + injected })
        }
        const tail = appendPlain(text.length)
        const param = /^&[^&\s]+/.exec(tail)?.[0]
        const tailStart = shown.length
        shown += tail.replace(/^[& ]/, '[')
        if (lines.wrappingColumn < 2) return
        visual ??= create.call(lines)
        visual.addRequest(shown, null, null)
        backToSource.set(index, (offset) => {
          if (
            param &&
            param.length <= lines.wrappingColumn &&
            offset > tailStart &&
            offset < tailStart + param.length
          ) {
            return slots[slots.length - 1].end
          }
          let shift = 0
          for (const slot of slots) {
            if (offset < slot.left) break
            if (offset < slot.right) return slot.start
            shift = slot.end - slot.right
          }
          return offset + shift
        })
      },
      finalize() {
        const result = native.finalize()
        const wrapped = visual?.finalize() ?? []
        let visualRow = 0
        for (const [index, translate] of backToSource) {
          const measured = wrapped[visualRow++]
          const original = result[index]
          if (!original) continue
          const end = original.breakOffsets[original.breakOffsets.length - 1]
          original.breakOffsets = measured ? [...new Set(measured.breakOffsets.map(translate).filter(Boolean))] : [end]
          original.wrappedTextIndentLength = measured?.wrappedTextIndentLength ?? 0
        }
        return result
      },
    }
  }
  return () => {
    lines.createLineBreaksComputer = create
  }
}

const frameHits = new WeakMap<Element, BinaryFuzztagHit>()

export const getBinaryTagOriginals = (model: monaco.editor.ITextModel, markers: ReadonlyMap<string, string>) => {
  const originals = new Map<number, string>()
  for (const [id, text] of markers) {
    const range = model.getDecorationRange(id)
    if (range && !range.isEmpty()) originals.set(model.getOffsetAt(range.getStartPosition()), text)
  }
  return originals
}

export const getBinaryFuzztagHit = (
  target: monaco.editor.IMouseTarget | null,
  model?: monaco.editor.ITextModel | null,
  domTarget?: Element | null,
): BinaryFuzztagHit | undefined => {
  const element = domTarget ?? target?.element
  const frame = element?.closest('.binary-fuzz-frame, .binary-fuzz-pill')
  if (frame && frameHits.has(frame)) return frameHits.get(frame)
  if (!target) return
  const chip = element?.closest('.binary-fuzz-chip-source')
  const hint = !!chip?.matches('.binary-fuzz-inline-hint, .binary-fuzz-changed-badge')
  const inline = !chip && !!element?.closest('.binary-fuzz-inline, .binary-fuzz-expanded')
  if (!chip && !inline) return
  if (chip && target.type === monaco.editor.MouseTargetType.CONTENT_TEXT) {
    // Monaco 附带注入文本的精确命中信息，类型声明只公开了 detail 的部分字段。
    const detail = target.detail as { injectedText?: { options: { attachedData?: BinaryFuzztagHit } } }
    if (detail?.injectedText?.options.attachedData) return detail.injectedText.options.attachedData
  }
  if (!model || !target.position) return
  const { lineNumber, column } = target.position
  const hitRange = new monaco.Range(lineNumber, column, lineNumber, column)
  for (const decoration of model.getDecorationsInRange(hitRange)) {
    const data = (decoration.options.before?.attachedData ?? decoration.options.after?.attachedData) as
      | BinaryFuzztagHit
      | undefined
    if (!data?.entry) continue
    // Monaco 会把行尾的内联预览判为 CONTENT_EMPTY，光标落在标签末尾。
    if (decoration.options.after && (inline || (hint && column === decoration.range.endColumn))) return data
    if (chip && !hint && decoration.options.before && column === data.range.startColumn) return data
  }
}

export const binaryFuzztagDecorations = (
  model: monaco.editor.ITextModel,
  threshold: number,
  expandedRange: monaco.IRange | null | undefined,
  {
    emptyLabel,
    foldLongTags = true,
    isPrivate,
    highlights,
    modified,
  }: {
    emptyLabel: string
    foldLongTags?: boolean
    isPrivate?: (range: monaco.Range, preview?: string) => boolean
    highlights?: BinaryFindHighlights
    modified?: { originals: ReadonlyMap<number, string>; label: string }
  },
): monaco.editor.IModelDeltaDecoration[] => {
  const version = model.getVersionId()
  return findBinaryFuzztags(model.getValue()).flatMap(({ entry, start, end }) => {
    const range = monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end))
    if (isPrivate?.(range, entry.previewText)) return []
    const expanded = !!expandedRange && range.equalsRange(expandedRange)
    const folded = foldLongTags && !expanded && (threshold === 0 || entry.byteLength > threshold)
    const original = modified?.originals.get(start)
    const badge = modified && original !== undefined && original !== entry.originalTagText ? modified.label : ''
    const label = folded ? buildFoldedLabel(entry, emptyLabel) : buildInlineHint(entry, emptyLabel)
    const searchHit = !!highlights?.starts.has(start)
    const hit: BinaryFuzztagHit = {
      entry,
      range,
      version,
      folded,
      expanded,
      label,
      badge,
      searchHit,
      sourceLabel: inlineSource(entry.originalTagText),
    }
    // 手动展开时由 Monaco 渲染完整源码。保留命中信息，供右键重新折叠。
    if (expanded) {
      return [
        {
          range,
          options: {
            inlineClassName: searchHit ? 'binary-fuzz-expanded binary-fuzz-search-hit' : 'binary-fuzz-expanded',
            after: { content: '', inlineClassName: 'binary-fuzz-chip-source', attachedData: hit },
          },
        },
      ]
    }
    const searchClass = folded && searchHit ? ' binary-fuzz-search-hit' : ''
    const pillClass = folded
      ? `binary-fuzz-chip binary-fuzz-pill binary-fuzz-at-${start} binary-fuzz-chip-${entry.kind}${badge ? ' binary-fuzz-with-badge' : ''}`
      : 'binary-fuzz-inline-hint'
    const injectionOptions = {
      inlineClassNameAffectsLetterSpacing: true,
      cursorStops: monaco.editor.InjectedTextCursorStops.None,
      attachedData: hit,
    }
    const injected = {
      ...injectionOptions,
      content: label,
      inlineClassName: `binary-fuzz-chip-source ${pillClass}${searchClass}`,
    }
    const decoration: monaco.editor.IModelDeltaDecoration = {
      range,
      options: {
        inlineClassName: folded ? 'binary-fuzz-hidden' : `binary-fuzz-inline binary-fuzz-at-${start}`,
        inlineClassNameAffectsLetterSpacing: true,
        ...(folded ? { before: injected } : { after: injected }),
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
      },
    }
    if (!badge) return [decoration]
    const foldedBadgeClass = folded ? ` binary-fuzz-folded-badge binary-fuzz-folded-badge-${entry.kind}` : ''
    return [
      decoration,
      {
        // 折叠时让徽标紧跟同列的 before 摘要，避免被 Monaco 截在超长源码之后。
        range: folded ? range.collapseToStart() : range.collapseToEnd(),
        options: {
          showIfCollapsed: true,
          after: {
            ...injectionOptions,
            content: badge,
            inlineClassName: `binary-fuzz-chip-source binary-fuzz-changed-badge${foldedBadgeClass}${searchClass}`,
          },
        },
      },
    ]
  })
}

export const clearBinaryInlineHints = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const root = editor.getDomNode()
  root?.querySelector('.binary-fuzz-frames')?.remove()
  root?.querySelector('.binary-fuzz-slot-styles')?.remove()
}

export const alignBinaryInlineHints = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const root = editor.getDomNode()
  if (!root) return
  const linesContent = root.querySelector('.lines-content') as HTMLElement | null
  if (!linesContent) return
  let layer = linesContent.querySelector<HTMLElement>('.binary-fuzz-frames')
  if (!layer) {
    if (!linesContent.querySelector('.binary-fuzz-inline, .binary-fuzz-pill')) return
    layer = document.createElement('div')
    layer.className = 'binary-fuzz-frames'
    linesContent.appendChild(layer)
  }

  const model = editor.getModel()
  if (!model) return
  editor.applyFontInfo(layer)
  const host = linesContent.getBoundingClientRect()
  const layout = editor.getLayoutInfo()
  const viewportLeft = root.getBoundingClientRect().left + layout.contentLeft
  const viewportRight = viewportLeft + layout.contentWidth - layout.verticalScrollbarWidth
  linesContent.style.setProperty('--binary-viewport-width', `${Math.max(1, viewportRight - viewportLeft - 4)}px`)
  const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight)
  linesContent.style.setProperty('--binary-line-height', `${lineHeight}px`)
  const groups = new Map<number, HTMLElement>()
  for (const node of root.querySelectorAll<HTMLElement>('.view-lines :is(.binary-fuzz-inline, .binary-fuzz-pill)')) {
    const key = [...node.classList].find((name) => name.startsWith('binary-fuzz-at-'))
    if (!key) continue
    const start = Number(key.slice('binary-fuzz-at-'.length))
    if (!groups.has(start)) groups.set(start, node)
  }

  let style = linesContent.querySelector<HTMLStyleElement>('.binary-fuzz-slot-styles')
  if (!style) {
    style = document.createElement('style')
    style.className = 'binary-fuzz-slot-styles'
    linesContent.appendChild(style)
  }
  const owner = editor.getId()
  root.dataset.binaryLayout = owner
  const scope = `[data-binary-layout="${CSS.escape(owner)}"] .view-line`
  const cell = editor.getOption(monaco.editor.EditorOption.fontInfo).typicalHalfwidthCharacterWidth
  const rules: string[] = []
  const frames: { node: HTMLElement; hit: BinaryFuzztagHit }[] = []
  let index = 0
  for (const [start, node] of groups) {
    const position = model.getPositionAt(start)
    const decorations = model.getLineDecorations(position.lineNumber) ?? []
    const tag = decorations.find(({ options }) =>
      (options.before?.inlineClassName ?? options.inlineClassName)?.split(' ').includes(`binary-fuzz-at-${start}`),
    )
    const hit = (tag?.options.before ?? tag?.options.after)?.attachedData as BinaryFuzztagHit | undefined
    if (!hit) continue
    if (hit.folded) {
      frameHits.set(node, hit)
      if (hit.pillWidth !== undefined) rules.push(`${scope} .binary-fuzz-at-${start}{max-width:${hit.pillWidth}px}`)
      continue
    }
    frames.push({ node, hit })
    if (hit.slotColumns) {
      const key = `.binary-fuzz-at-${start}`
      rules.push(
        `${scope} ${key}{display:inline-block;overflow:hidden;vertical-align:top;font-size:0;width:0}`,
        `${scope} ${key}:not(${key} + ${key}){width:${hit.slotColumns * cell}px}`,
      )
    }
  }
  const css = rules.join('\n')
  if (style.textContent !== css) style.textContent = css
  for (const { node, hit } of frames) {
    const { left, top } = node.getBoundingClientRect()
    let el = layer.children[index++] as HTMLElement | undefined
    if (!el) {
      el = document.createElement('div')
      const src = document.createElement('span')
      src.className = 'binary-fuzz-frame-src'
      for (const partClass of ['binary-fuzz-frame-head', 'binary-fuzz-frame-body', 'binary-fuzz-frame-tail']) {
        const part = document.createElement('span')
        part.className = partClass
        src.appendChild(part)
      }
      el.appendChild(src)
      for (const className of ['binary-fuzz-inline-hint', 'binary-fuzz-changed-badge']) {
        const part = document.createElement('span')
        part.className = className
        el.appendChild(part)
      }
      layer.appendChild(el)
    }
    frameHits.set(el, hit)
    el.className = `binary-fuzz-frame binary-fuzz-frame-${hit.entry.kind}`
    el.classList.toggle('binary-fuzz-search-hit', hit.searchHit)
    const [src, pill, badge] = Array.from(el.children) as HTMLElement[]
    const [headEl, bodyEl, tailEl] = Array.from(src.children) as HTMLElement[]
    const parts = splitInlineTag(hit.entry?.originalTagText || hit.sourceLabel)
    const maxBodyChars = Math.max(1, MAX_INLINE_SOURCE_CHARS - parts.head.length - parts.tail.length)
    const bodyChars = parts.body ? Array.from(parts.body) : []
    const onlyEllipsis = hit.bodyCharsLimit === 1 && !!parts.body
    headEl.textContent = parts.head
    bodyEl.textContent = onlyEllipsis
      ? '…'
      : bodyChars.length > maxBodyChars
        ? bodyChars.slice(0, maxBodyChars + 1).join('')
        : parts.body
    bodyEl.hidden = !parts.body
    bodyEl.style.minWidth = hit.minBodyWidth && !onlyEllipsis ? '1ch' : ''
    bodyEl.style.maxWidth = hit.bodyCharsLimit && !onlyEllipsis ? `calc(${hit.bodyCharsLimit}ch + 1px)` : ''
    tailEl.textContent = parts.tail
    tailEl.hidden = !parts.tail
    const pillText = (hit.compactHint ?? hit.label).replaceAll(NBSP, ' ')
    src.style.flexShrink = pillText ? '0' : ''
    pill.textContent = pillText
    badge.textContent = hit.badge
    badge.hidden = !hit.badge
    const slotWidth = hit.slotColumns ? hit.slotColumns * cell : Math.max(1, viewportRight - left)
    el.style.left = `${left - host.left}px`
    el.style.top = `${top - host.top}px`
    el.style.maxWidth = `${slotWidth}px`
  }
  while (layer.childElementCount > index) layer.lastElementChild?.remove()
}
