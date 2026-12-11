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
  if (entry.byteLength === 0) return `${emptyLabel}${NBSP}0B${NBSP}✎`
  if (entry.previewText) return `="${cleanInlineText(entry.previewText, 14)}"${NBSP}✎`
  const hex = entry.previewHex ? `${NBSP}·${NBSP}0x${entry.previewHex}` : ''
  return `${entry.byteLength}B${hex}${NBSP}✎`
}

const buildFoldedLabel = (entry: BinaryFuzztagEntry, emptyLabel: string) => {
  const badge = KIND_BADGE[entry.kind]
  const magic = detectBinaryMagic(entry.previewHex)
  let summary: string
  if (entry.byteLength === 0) summary = `${emptyLabel}${NBSP}·${NBSP}0B`
  else if (magic)
    summary = `${magic.replace(/ /g, NBSP)}${NBSP}·${NBSP}${formatSize(entry.byteLength)}${NBSP}·${NBSP}${
      entry.previewHex
    }`
  else if (entry.previewText)
    summary = `${cleanInlineText(entry.previewText, 18)}${NBSP}·${NBSP}${formatSize(entry.byteLength)}`
  else summary = `${formatSize(entry.byteLength)}${NBSP}·${NBSP}0x${entry.previewHex}`
  return `${badge}${NBSP}·${NBSP}${summary}`
}

interface BinaryFuzztagHit {
  entry: BinaryFuzztagEntry
  range: monaco.Range
  version: number
  folded: boolean
  expanded: boolean
  sourceLabel: string
  label: string
  badge: string
  searchHit: boolean
  slotColumns?: number
}

const inlineSource = (text: string) => (text.length > 74 ? text.slice(0, 70) + '…)}}' : text)

// Monaco 只按源码列数折行，看不到标签实际画出来有多宽。
// 这里把每个标签换成等宽占位，用 Monaco 自己的折行结果，再映射回源码位置。
type Injection = { options: monaco.editor.InjectedTextOptions }
type Projection = { breakOffsets: number[]; wrappedTextIndentLength: number }
type BreakComputer = {
  addRequest(text: string, injections: Injection[] | null, previous: Projection | null): void
  finalize(): (Projection | null)[]
}
type WrappedLines = { createLineBreaksComputer(): BreakComputer; wrappingColumn: number }

type WrapHit = {
  range: { startLineNumber: number; endLineNumber: number; startColumn: number; endColumn: number }
  sourceLabel: string
  label: string
  badge: string
  folded: boolean
  slotColumns?: number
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
  for (const { options } of injections) {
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
    const sameLine = hit?.range && hit.range.startLineNumber === hit.range.endLineNumber
    if (!sameLine || typeof hit.sourceLabel !== 'string') return
    delete hit.slotColumns
    tags.add(hit)
  }
  return [...tags].sort((a, b) => a.range.startColumn - b.range.startColumn)
}

const tagColumns = (
  hit: WrapHit,
  ctx: CanvasRenderingContext2D,
  font: { fontSize: number; fontFamily: string; typicalHalfwidthCharacterWidth: number },
  limit: number,
) => {
  ctx.font = `${font.fontSize}px ${font.fontFamily}`
  const sourceWidth = hit.folded ? 0 : ctx.measureText(hit.sourceLabel).width
  ctx.font = `${hit.folded ? '600 12' : '500 11'}px ${font.fontFamily}`
  const extra = hit.badge ? ctx.measureText(hit.badge).width + 16 : 0
  const width = sourceWidth + ctx.measureText(hit.label).width + (hit.folded ? 20 : 28) + extra
  const columns = Math.max(3, Math.ceil(width / font.typicalHalfwidthCharacterWidth))
  return limit >= 2 ? Math.min(limit, columns) : columns
}

/** 光标在标签内部时，随后输入会写进 HEX。先把光标挪到标签末尾。 */
export const keepTypingOutsideBinaryTag = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const subscribe = (editor as { onWillType?: (listener: () => void) => monaco.IDisposable }).onWillType
  return subscribe?.(() => {
    const model = editor.getModel()
    const position = editor.getPosition()
    const selection = editor.getSelection()
    if (!model || !position || (selection && !selection.isEmpty())) return
    for (const deco of model.getLineDecorations(position.lineNumber) ?? []) {
      const className = deco.options.inlineClassName ?? ''
      if (!className.includes('binary-fuzz-inline') && !className.includes('binary-fuzz-hidden')) continue
      const { startLineNumber, endLineNumber, startColumn, endColumn } = deco.range
      if (
        startLineNumber !== position.lineNumber ||
        endLineNumber !== position.lineNumber ||
        position.column <= startColumn ||
        position.column >= endColumn
      ) {
        continue
      }
      editor.setPosition({ lineNumber: position.lineNumber, column: endColumn })
      return
    }
  })
}

export const installBinaryWrapping = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const typing = keepTypingOutsideBinaryTag(editor)
  const view = editor as typeof editor & { _getViewModel?(): { _lines: WrappedLines } | null }
  const lines = view._getViewModel?.()?._lines
  if (!lines) return () => typing?.dispose()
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
        const tags = injections?.length ? singleLineTags(injections) : undefined
        if (!tags || !canvas) return
        const font = editor.getOption(monaco.editor.EditorOption.fontInfo)
        let shown = ''
        let copiedUntil = 0
        let injected = 0
        const slots: { left: number; right: number; start: number; end: number }[] = []
        for (const hit of tags) {
          const from = hit.range.startColumn - 1
          shown += text.slice(copiedUntil, from)
          const columns = tagColumns(hit, canvas, font, lines.wrappingColumn)
          const left = shown.length
          shown += ` ${'x'.repeat(columns - 2)} `
          copiedUntil = hit.range.endColumn - 1
          const start = from + injected
          injected += hit.label.length + hit.badge.length
          slots.push({ left, right: shown.length, start, end: copiedUntil + injected })
          hit.slotColumns = columns
        }
        shown += text.slice(copiedUntil)
        // 行尾只剩一个 & 时，把它和后面的参数一起换到下一行。
        if (lines.wrappingColumn >= 2) {
          let inserted = 0
          for (const slot of slots) {
            slot.left += inserted
            slot.right += inserted
            const token = /^&[^\s&]*/.exec(shown.slice(slot.right))?.[0]
            if (!token || token.length <= 1 || token.length > lines.wrappingColumn) continue
            const col = slot.right % lines.wrappingColumn
            if (col === 0) continue
            const room = lines.wrappingColumn - col
            if (room >= token.length) continue
            shown = `${shown.slice(0, slot.right)}${' '.repeat(room)}${shown.slice(slot.right)}`
            slot.right += room
            inserted += room
          }
        }
        if (lines.wrappingColumn < 2) return
        visual ??= create.call(lines)
        visual.addRequest(shown, null, null)
        backToSource.set(index, (offset) => {
          let shift = 0
          for (const slot of slots) {
            if (offset <= slot.left) break
            if (offset < slot.right) return offset === slot.right - 1 ? slot.end : slot.start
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
    typing?.dispose()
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
  const frame = element?.closest('.binary-fuzz-frame')
  if (frame) return frameHits.get(frame)
  if (!target) return
  const chip = element?.closest('.binary-fuzz-chip-source')
  const hint = !!chip?.matches('.binary-fuzz-inline-hint, .binary-fuzz-changed-badge')
  const inline = !chip && !!element?.closest('.binary-fuzz-inline')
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
    if (decoration.options.after && (inline || (hint && column === data.range.endColumn))) return data
    if (chip && !hint && decoration.options.before && column === data.range.startColumn) return data
  }
}

export const binaryFuzztagDecorations = (
  model: monaco.editor.ITextModel,
  threshold: number,
  expandedTag: { range: monaco.IRange | null; text: string } | undefined,
  {
    emptyLabel,
    foldLongTags = true,
    highlights,
    modified,
  }: {
    emptyLabel: string
    foldLongTags?: boolean
    highlights?: BinaryFindHighlights
    modified?: { originals: ReadonlyMap<number, string>; label: string }
  },
): monaco.editor.IModelDeltaDecoration[] => {
  const version = model.getVersionId()
  return findBinaryFuzztags(model.getValue()).flatMap(({ entry, start, end }) => {
    const range = monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end))
    const expanded = expandedTag?.text === entry.originalTagText && range.equalsRange(expandedTag.range)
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
    const searchClass = folded && searchHit ? ' binary-fuzz-search-hit' : ''
    const pillClass = folded
      ? `binary-fuzz-chip binary-fuzz-pill binary-fuzz-chip-${entry.kind}${badge ? ' binary-fuzz-with-badge' : ''}`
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
        range: range.collapseToEnd(),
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

const frameZones = new WeakMap<monaco.editor.ICodeEditor, { ids: string[]; signature: string }>()

export const clearBinaryInlineHints = (editor: monaco.editor.IStandaloneCodeEditor) => {
  const root = editor.getDomNode()
  root?.querySelector('.binary-fuzz-frames')?.remove()
  root?.querySelector('.binary-fuzz-slot-styles')?.remove()
  const ids = frameZones.get(editor)?.ids
  if (ids?.length) editor.changeViewZones((zones) => ids.forEach((id) => zones.removeZone(id)))
  frameZones.delete(editor)
}

// 演示页 .bin-inline-tag：左边 HEX 在框里换行，右边预览不换行并垂直居中。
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
  const groups = new Map<number, HTMLElement[]>()
  for (const node of root.querySelectorAll<HTMLElement>('.view-lines .binary-fuzz-inline')) {
    const key = [...node.classList].find((name) => name.startsWith('binary-fuzz-at-'))
    if (!key) continue
    const start = Number(key.slice('binary-fuzz-at-'.length))
    const group = groups.get(start)
    if (group) group.push(node)
    else groups.set(start, [node])
  }

  const zones = new Map<string, { line: number; column: number; extra: number }>()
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
  const frames: {
    sources: HTMLElement[]
    hit: BinaryFuzztagHit
  }[] = []
  let index = 0
  for (const [start, sources] of groups) {
    const position = model.getPositionAt(start)
    const decorations = model.getLineDecorations(position.lineNumber) ?? []
    const tag = decorations.find(({ options }) =>
      options.inlineClassName?.split(' ').includes(`binary-fuzz-at-${start}`),
    )
    const hit = tag?.options.after?.attachedData as BinaryFuzztagHit | undefined
    if (!hit) continue
    frames.push({ sources, hit })
    if (hit.slotColumns) {
      const key = `.binary-fuzz-at-${start}`
      rules.push(
        `${scope} ${key}{display:inline-block;overflow:hidden;vertical-align:top;font-size:0;width:0}`,
        `${scope} ${key}:not(${key} + ${key}){width:${hit.slotColumns * cell}px}`,
        `${scope} ${key} + .binary-fuzz-inline-hint,${scope} ${key} + .binary-fuzz-inline-hint + .binary-fuzz-changed-badge{display:none!important}`,
      )
    }
  }
  const css = rules.join('\n')
  if (style.textContent !== css) style.textContent = css
  for (const { sources, hit } of frames) {
    const firstLine = sources[0].closest('.view-line')!.getBoundingClientRect()
    const lastLine = sources[sources.length - 1].closest('.view-line')!.getBoundingClientRect()
    const startLeft = sources[0].getBoundingClientRect().left
    let el = layer.children[index++] as HTMLElement | undefined
    if (!el) {
      el = document.createElement('div')
      for (const className of ['binary-fuzz-frame-src', 'binary-fuzz-inline-hint', 'binary-fuzz-changed-badge']) {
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
    src.textContent = hit.sourceLabel
    pill.textContent = hit.label.replaceAll(NBSP, ' ')
    badge.textContent = hit.badge
    badge.hidden = !hit.badge
    const wrap = !hit.slotColumns && startLeft > viewportLeft + 2 && startLeft + el.offsetWidth > viewportRight
    const left = wrap ? viewportLeft : startLeft
    const top = firstLine.top + (wrap ? lineHeight : 0)
    // 框只占 Monaco 给这个标签留的位置。拉到行尾会盖住后面的参数。
    const available = Math.max(1, viewportRight - left)
    const slotWidth = hit.slotColumns ? hit.slotColumns * cell : 0
    el.style.left = `${left - host.left}px`
    el.style.top = `${top - host.top}px`
    el.style.width = 'max-content'
    el.style.maxWidth = `${Math.max(1, slotWidth > 0 ? Math.min(available, slotWidth) : available)}px`
    const extra = Math.ceil(top + el.offsetHeight - lastLine.bottom)
    const { startLineNumber, endColumn } = hit.range
    const key = `${startLineNumber}:${firstLine.top - host.top}`
    if (extra > (zones.get(key)?.extra ?? 0)) {
      zones.set(key, { line: startLineNumber, column: endColumn - 1, extra })
    }
  }
  while (layer.childElementCount > index) layer.lastElementChild?.remove()

  const nextZones = [...zones.values()]
  const signature = JSON.stringify(nextZones)
  const previous = frameZones.get(editor)
  if (signature === previous?.signature) return
  editor.changeViewZones((accessor) => {
    previous?.ids.forEach((id) => accessor.removeZone(id))
    const ids = nextZones.map(({ line, column, extra }) =>
      accessor.addZone({
        afterLineNumber: line,
        afterColumn: column,
        heightInPx: extra,
        domNode: document.createElement('div'),
        suppressMouseDown: true,
      }),
    )
    frameZones.set(editor, { ids, signature })
  })
  return true
}
