import { monaco } from 'react-monaco-editor'
import escapeRegExp from 'lodash/escapeRegExp'
import { MAX_BINARY_FOLD_ENTRIES } from './binaryFoldLimits'
import { findBinaryFuzztags, packetTextToRawBytes, readEncodedBytes } from './binaryFuzztag'
import type { IFindController, IFindReplaceState } from './constants'

export type BinaryFindHighlights = { version: number; starts: ReadonlySet<number> }

type FindState = IFindReplaceState & {
  isReplaceRevealed: boolean
  isRegex: boolean
  matchCase: boolean
  wholeWord: boolean
}
type Match = Pick<monaco.editor.FindMatch, 'range' | 'matches'>
type FindModel = {
  _decorations?: FindDecorationHost
  research(moveCursor: boolean): void
  _findMatches(scopes: monaco.IRange[] | null, capture: boolean, limit: number): Match[]
  selectAllMatches(): void
}
type FindInput = { placeholder: string; setPlaceHolder(value: string): void }
type FindController = IFindController & {
  _start?: (...args: unknown[]) => Promise<void>
  _model?: FindModel
  _widget?: { _findInput?: { inputBox?: FindInput } }
}
type FindDecorationHost = {
  _decorations: string[]
  _highlightedDecorationId?: string | null
  setCurrentFindMatch(match: monaco.Range | null): number
}

const hiddenFindMark = {
  description: 'binary-tag-find-match',
  stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
  showIfCollapsed: false,
}

type DecodedTag = { bytes: Uint8Array; text: string }
const findCache = new WeakMap<
  monaco.editor.ITextModel,
  {
    versionId: number
    tags: ReturnType<typeof findBinaryFuzztags>
    decoded: Map<string, DecodedTag | null>
  }
>()

const getFindCache = (model: monaco.editor.ITextModel) => {
  const versionId = model.getVersionId()
  const cached = findCache.get(model)
  if (cached?.versionId === versionId) return cached
  const next = {
    versionId,
    tags: findBinaryFuzztags(model.getValue(), Infinity),
    decoded: new Map<string, DecodedTag | null>(),
  }
  findCache.set(model, next)
  return next
}

const findPacketMatches = (
  model: monaco.editor.ITextModel,
  state: FindState,
  scopes: monaco.IRange[] | null,
  raw: Match[],
  limit: number,
) => {
  const { searchString, isRegex, matchCase, wholeWord } = state
  const hitRanges: monaco.Range[] = []
  const starts = new Set<number>()
  const tagMatches = new Map<Match, number>()
  const sourceMatches: Match[] = []
  if (!searchString.trim() || raw.length >= limit) return { matches: raw, starts }

  const pattern = isRegex ? searchString : escapeRegExp(searchString)
  let regex: RegExp
  try {
    regex = new RegExp(
      wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])` : pattern,
      matchCase ? 'mu' : 'imu',
    )
  } catch {
    return { matches: raw, starts }
  }

  const { tags, decoded } = getFindCache(model)
  const decoder = new TextDecoder()
  const needle = isRegex ? null : readEncodedBytes('hex', searchString.trim().replace(/^0x/i, ''))
  const matchesDecoded = (encoded: string) => {
    let value = decoded.get(encoded)
    if (value === undefined) {
      try {
        const bytes = packetTextToRawBytes(encoded)
        value = { bytes, text: decoder.decode(bytes) }
      } catch {
        value = null
      }
      decoded.set(encoded, value)
    }
    if (!value) return false
    if (regex.test(value.text)) return true
    if (!needle?.length) return false
    const { bytes } = value
    for (let at = bytes.indexOf(needle[0]); at >= 0; at = bytes.indexOf(needle[0], at + 1)) {
      if (needle.every((byte, index) => bytes[at + index] === byte)) return true
    }
    return false
  }
  for (const [index, { start, end, entry }] of tags.entries()) {
    const position = model.getPositionAt(start)
    const range = monaco.Range.fromPositions(position, model.getPositionAt(end))
    if (scopes && !scopes.some((scope) => monaco.Range.containsRange(scope, range))) continue
    const rawHit = raw.some((match) => range.containsRange(match.range))
    if (!rawHit && !matchesDecoded(entry.originalTagText)) continue
    // 超过装饰上限的标签使用原生高亮，解码命中时选中完整源码。
    if (index >= MAX_BINARY_FOLD_ENTRIES) {
      if (!rawHit) sourceMatches.push({ range, matches: null })
      continue
    }
    hitRanges.push(range)
    // 零宽匹配只参与原生计数和跳转。可见高亮由二进制装饰描边，折叠色条在安装后去掉。
    tagMatches.set({ range: monaco.Range.fromPositions(position, position), matches: null }, start)
  }

  if (!tagMatches.size && !sourceMatches.length) return { matches: raw, starts }
  const matches = raw
    .filter((match) => !hitRanges.some((range) => range.containsRange(match.range)))
    .concat([...tagMatches.keys()], sourceMatches)
  matches.sort((a, b) => monaco.Range.compareRangesUsingStarts(a.range, b.range))
  if (matches.length > limit) matches.length = limit
  for (const match of matches) {
    const start = tagMatches.get(match)
    if (start !== undefined) starts.add(start)
  }
  return { matches, starts }
}

/** 标签以起点参与查找，替换和全选仍读取源码。 */
export function installBinaryFuzztagFind(
  editor: monaco.editor.IStandaloneCodeEditor,
  placeholder: string,
  onHighlights: (highlights?: BinaryFindHighlights) => void,
) {
  const controller = editor.getContribution<FindController>('editor.contrib.findController')
  const start = controller?._start
  if (!controller || !start) return

  const state = controller.getState() as FindState
  let installed: FindModel | undefined
  let restoreResearch: (() => void) | undefined
  let restorePlaceholder: (() => void) | undefined
  let input: FindInput | undefined
  let disposed = false
  let result: BinaryFindHighlights | undefined
  let published: BinaryFindHighlights | undefined

  const publish = () => {
    const hits = state.isRevealed ? result : undefined
    if (published?.starts === hits?.starts) return
    published = hits
    onHighlights(published)
  }

  // Monaco 会把 showIfCollapsed 的零宽查找装饰撑成半个字符宽的色条，正好压在标签正文和预览的接缝上。
  const hideCollapsedFindMarks = (decorations?: FindDecorationHost) => {
    const textModel = editor.getModel()
    if (!result || !decorations?._decorations || !textModel || textModel.isDisposed()) return
    const { starts } = result
    const collapsed = decorations._decorations.flatMap((id) => {
      const range = textModel.getDecorationRange(id)
      return range?.isEmpty() && starts.has(textModel.getOffsetAt(range.getStartPosition())) ? [{ id, range }] : []
    })
    if (!collapsed.length) return
    const nextIds = editor.deltaDecorations(
      collapsed.map(({ id }) => id),
      collapsed.map(({ range }) => ({ range, options: hiddenFindMark })),
    )
    const replaced = new Map(collapsed.map(({ id }, index) => [id, nextIds[index]]))
    decorations._decorations = decorations._decorations.map((id) => replaced.get(id) ?? id)
    const highlighted = decorations._highlightedDecorationId
    if (highlighted) decorations._highlightedDecorationId = replaced.get(highlighted) ?? highlighted
  }

  const install = () => {
    if (disposed) return
    const findInput = controller._widget?._findInput?.inputBox
    if (findInput && findInput !== input) {
      restorePlaceholder?.()
      input = findInput
      const previous = findInput.placeholder
      findInput.setPlaceHolder(placeholder)
      restorePlaceholder = () => findInput.setPlaceHolder(previous)
    }

    const findModel = controller._model
    if (!findModel || findModel === installed || typeof findModel._findMatches !== 'function') return
    restoreResearch?.()
    installed = findModel
    const { research, _findMatches: findMatches, selectAllMatches, _decorations: decorations } = findModel
    let hasRawMatches = true
    findModel.research = (...args) => {
      result = undefined
      hasRawMatches = true
      if (!state.isReplaceRevealed) {
        findModel._findMatches = (scopes, capture, limit) => {
          // 只接管这一次读取，原生回调里触发的其他命令也照常使用源码结果。
          findModel._findMatches = findMatches
          const raw = findMatches.call(findModel, scopes, capture, limit)
          hasRawMatches = raw.length > 0
          const model = editor.getModel()
          if (!model || model.isDisposed()) return raw
          const { matches, starts } = findPacketMatches(model, state, scopes, raw, limit)
          if (starts.size) result = { version: model.getVersionId(), starts }
          return matches
        }
      }
      try {
        research.apply(findModel, args)
      } finally {
        findModel._findMatches = findMatches
        hideCollapsedFindMarks(decorations)
        publish()
      }
    }
    findModel.selectAllMatches = () => {
      if (hasRawMatches) selectAllMatches.call(findModel)
    }
    const setCurrentFindMatch = decorations?.setCurrentFindMatch
    if (decorations && setCurrentFindMatch) {
      decorations.setCurrentFindMatch = (match) => {
        const position = setCurrentFindMatch.call(decorations, match)
        hideCollapsedFindMarks(decorations)
        return position
      }
    }
    restoreResearch = () => {
      findModel.research = research
      findModel.selectAllMatches = selectAllMatches
      if (decorations && setCurrentFindMatch) decorations.setCurrentFindMatch = setCurrentFindMatch
    }
    if (state.searchString) findModel.research(false)
  }

  controller._start = async (...args) => {
    await start.apply(controller, args)
    install()
  }
  const listener = state.onFindReplaceStateChange(publish)
  install()

  return () => {
    disposed = true
    controller._start = start
    restoreResearch?.()
    restorePlaceholder?.()
    listener.dispose()
    const model = editor.getModel()
    if (state.isRevealed && installed && controller._model === installed && model && !model.isDisposed()) {
      installed.research(false)
    }
    if (published) onHighlights()
  }
}
