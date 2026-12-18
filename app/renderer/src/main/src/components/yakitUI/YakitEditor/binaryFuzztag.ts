// Web Fuzzer 二进制 Fuzztag 折叠：识别 / collapse / expand / 编解码
// 关键词: binary fuzztag fold, unquote, hexdecode, base64decode, placeholder

import { MAX_BINARY_FOLD_ENTRIES } from './binaryFoldLimits'

// 延迟获取 electron ipcRenderer，避免纯函数在非 electron 环境（如单测）导入即报错
const getIpcRenderer = (): any => (window as any).require('electron').ipcRenderer

// 占位标记前后缀，确保唯一且为纯 ASCII，便于 expand 时精确回填
const PLACEHOLDER_PREFIX = '#YBIN_'
const PLACEHOLDER_SUFFIX = '#'

export type BinaryTagKind = 'unquote' | 'hex' | 'base64'

export type BinaryPacketSegment = {
  start: number
  end: number // 解码后的字节范围 [start, end)
  kind: BinaryTagKind
  tagName: string
}

export const binaryTagNames: Record<BinaryTagKind, string> = {
  hex: 'hexd',
  base64: 'base64d',
  unquote: 'unquote',
}

const BINARY_MAGIC_PREFIXES: [string, string][] = [
  ['89504e47', 'PNG'],
  ['ffd8ff', 'JPEG'],
  ['504b0304', 'ZIP'],
  ['25504446', 'PDF'],
  ['47494638', 'GIF'],
  ['1f8b', 'GZIP'],
  ['7f454c46', 'ELF'],
  ['aced0005', 'Java Ser'],
]

export const detectBinaryMagic = (hexPrefix: string): string | undefined =>
  BINARY_MAGIC_PREFIXES.find(([prefix]) => hexPrefix.startsWith(prefix))?.[1]

export const bytesToEscapedText = (bytes: Uint8Array): string =>
  bytesToText(bytes).replace(/\r/g, '\\x0d').replace(/\n/g, '\\x0a').replace(/\t/g, '\\x09')

export interface BinaryFuzztagEntry {
  id: string
  // 原始标签名（含别名，如 unquote / hexdec / base64decode）
  tagName: string
  kind: BinaryTagKind
  editable: boolean
  // 完整原始标签文本（含 {{ }}），expand 时原样回填
  originalTagText: string
  // 标签参数文本（括号内内容），用于解码
  innerContent: string
  // 预览信息
  byteLength: number
  previewHex: string
  lastHex?: string
  // 解码后的可读文本预览（仅 base64/hex 且内容可打印时存在），用于小块展示 Base64[asdf] 这类直观文案
  previewText?: string
}

export interface BinaryCollapseResult {
  text: string
  entries: Map<string, BinaryFuzztagEntry>
}

/** 保留原标签别名：切换类型时按新类型取默认标签名，同类型沿用原始 tagName */
export const resolveBinaryTagName = (
  entry: Pick<BinaryFuzztagEntry, 'kind' | 'tagName'>,
  kind: BinaryTagKind,
): string => (kind === entry.kind ? entry.tagName : binaryTagNames[kind])

/** Ctrl+点击 file 只允许定位 GUI 本机真实文件；远程引擎路径不能交给本机 Finder/Explorer。 */
export const canLocateFileReference = (
  ctrlKey: boolean,
  engineMode: 'local' | 'remote' | undefined,
  path: string,
): boolean => ctrlKey && engineMode === 'local' && !!path && !path.includes('|')

/** 返回点击位置命中的单文件 {{file(path)}} 路径；file 引用始终保留在 Monaco 原始文本中。 */
export const findFileFuzztagPathAtOffset = (line: string, offset: number): string | undefined => {
  const pattern = /\{\{file\(([^)\r\n|]+)\)\}\}/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(line))) {
    const start = match.index
    const end = start + match[0].length
    if (offset >= start && offset < end) {
      const path = match[1].trim()
      return path || undefined
    }
  }
  return undefined
}

// 标签名 -> 类型映射（含别名）
const TAG_NAME_KIND: Record<string, BinaryTagKind> = {
  unquote: 'unquote',
  hexdec: 'hex',
  hexd: 'hex',
  hexdecode: 'hex',
  base64dec: 'base64',
  base64d: 'base64',
  b64d: 'base64',
  base64decode: 'base64',
}

const BINARY_TAG_PREFIX_RE = new RegExp(`\\{\\{\\s*(?:${Object.keys(TAG_NAME_KIND).join('|')})\\s*\\(`, 'i')

export const hasBinaryFuzztagPrefix = (raw?: string) => !!raw && raw.includes('{{') && BINARY_TAG_PREFIX_RE.test(raw)

// 确定性 hash（cyrb53），保证 collapse(expand(x)) === x，避免受控组件覆盖死循环
const hashId = (str: string): string => {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
}

// 预览信息缓存：key 为 id，避免每次按键都重新扫描大块内容；限制上限避免长会话内存膨胀
const MAX_PREVIEW_CACHE_SIZE = 1000
type BinaryPreview = Pick<BinaryFuzztagEntry, 'byteLength' | 'previewHex' | 'previewText' | 'lastHex'>
const previewCache = new Map<string, BinaryPreview>()

const rememberPreview = (id: string, value: BinaryPreview): void => {
  previewCache.delete(id)
  previewCache.set(id, value)
  while (previewCache.size > MAX_PREVIEW_CACHE_SIZE) {
    const oldest = previewCache.keys().next().value
    if (oldest === undefined) {
      break
    }
    previewCache.delete(oldest)
  }
}

// 除 \t \n \r 外的 C0 控制符。用码点判断，避免把控制字符写进正则。
const hasNonDisplayableControl = (text: string): boolean => {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f)) return true
  }
  return false
}

// 字节 -> 可读文本：仅当解码为合法 UTF-8 且不含不可见控制符(允许 \t \n \r)时返回，否则返回 undefined
// 用于 base64/hex 小块直观展示解码内容（如 Base64[asdf]）；二进制内容则回退到 0x..NB 字节预览
const bytesToDisplayText = (bytes: Uint8Array): string | undefined => {
  if (!bytes || bytes.length === 0) {
    return undefined
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    if (text.length === 0) {
      return undefined
    }
    // U+FFFD 表示非法 UTF-8 序列
    if (text.indexOf('\uFFFD') >= 0) {
      return undefined
    }
    // 含不可见控制符（除 \t \n \r 外）则视为二进制，不做文本预览
    if (hasNonDisplayableControl(text)) {
      return undefined
    }
    return text
  } catch (e) {
    return undefined
  }
}

// hex 字符串 -> 字节（仅取前若干字符用于预览）
const hexHeadToBytes = (hex: string, maxChars: number): Uint8Array => {
  const stripped = hex.replace(/\s+/g, '')
  const head = stripped.slice(0, maxChars - (maxChars % 2))
  const n = Math.floor(head.length / 2)
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    out[i] = parseInt(head.substr(i * 2, 2), 16) & 0xff
  }
  return out
}

// 占位还原注册表：key 为 monaco model（或任意稳定对象），value 为该编辑器的 占位id -> 标签信息 映射。
// 目的：让所有"读取 model 文本去复制/导出"的路径（DOM copy 事件、右键自定义复制、fetchCursorContent 等）
// 都能把 {{tag(#YBIN_id#)}} 占位还原成真实内容，保证复制粘贴出去的永远是真实标签而非内部占位。
const modelEntriesRegistry = new WeakMap<object, Map<string, BinaryFuzztagEntry>>()
export const registerBinaryFoldEntries = (modelKey: object, entries: Map<string, BinaryFuzztagEntry>): void => {
  if (modelKey) {
    modelEntriesRegistry.set(modelKey, entries)
  }
}
export const unregisterBinaryFoldEntries = (modelKey: object): void => {
  if (modelKey) {
    modelEntriesRegistry.delete(modelKey)
  }
}
// 用注册表把文本里的占位还原为真实标签；无注册或无占位则原样返回。供 editorUtils 等外部模块复用。
export const expandBinaryFuzztagByModelKey = (modelKey: object | null | undefined, text: string): string => {
  if (!modelKey || !text || text.indexOf(PLACEHOLDER_PREFIX) < 0) {
    return text
  }
  const entries = modelEntriesRegistry.get(modelKey)
  if (!entries) {
    return text
  }
  return expandBinaryFuzztag(text, entries)
}

const buildPlaceholder = (tagName: string, id: string): string =>
  `{{${tagName}(${PLACEHOLDER_PREFIX}${id}${PLACEHOLDER_SUFFIX})}}`

/**
 * 从 `{{` 开始解析标签，返回标签名、括号内内容及结束位置
 */
const tagHead = /\s*([\w:]+)\s*\(/y
function parseTag(raw: string, start: number): { tagName: string; content: string; endIndex: number } | null {
  tagHead.lastIndex = start + 2
  const head = tagHead.exec(raw)
  if (!head) return null
  const tagName = head[1]
  const parenIdx = tagHead.lastIndex - 1

  const lower = tagName.toLowerCase()
  // 未知标签（含 constructor 这类原型键）直接放弃
  const kind = Object.hasOwn(TAG_NAME_KIND, lower) ? TAG_NAME_KIND[lower] : undefined
  if (!kind) return null

  // 根据 kind 决定解析方式
  if (kind === 'unquote') {
    return parseUnquoteTag(raw, parenIdx, tagName)
  } else {
    // hex / base64 使用简单解析
    return parseSimpleTag(raw, parenIdx, tagName)
  }
}

/**
 * 解析普通标签（hex/base64），内容不含 `)` 和 `}}`
 */
function parseSimpleTag(
  raw: string,
  parenIdx: number,
  tagName: string,
): { tagName: string; content: string; endIndex: number } | null {
  const start = parenIdx + 1
  const closeParen = raw.indexOf(')', start)
  if (closeParen === -1) return null

  // 必须紧跟 `}}`
  if (!raw.startsWith('}}', closeParen + 1)) return null

  const endIndex = closeParen + 3 // 跳过 `)}}`
  // 引擎的 DecodeHex 只去掉开头的 0x，不接受分隔空格。
  const value = raw.slice(start, closeParen)
  const content = TAG_NAME_KIND[tagName.toLowerCase()] === 'hex' ? value.replace(/^0x/, '') : value.trim()
  return { tagName, content, endIndex }
}

/**
 * 解析 unquote 标签，正确处理双引号字符串（支持转义）
 */
function parseUnquoteTag(
  raw: string,
  parenIdx: number,
  tagName: string,
): { tagName: string; content: string; endIndex: number } | null {
  const start = parenIdx + 1
  if (start >= raw.length || raw[start] !== '"') return null

  // 找到匹配的未转义双引号
  const closeQuote = findMatchingQuote(raw, start)
  if (closeQuote === -1) return null

  const afterQuote = closeQuote + 1
  // 必须紧跟 `)}}`
  if (raw[afterQuote] !== ')') return null
  if (!raw.startsWith('}}', afterQuote + 1)) return null

  const endIndex = afterQuote + 3 // 跳过 `)}}`
  const content = raw.slice(start, closeQuote + 1) // 包含两端引号
  return { tagName, content, endIndex }
}

/**
 * 在 raw 中从 start 位置（指向第一个引号）开始寻找 unquote 的结构化结束引号。
 *
 * History 中也可能存在正文原本就是字面量转义文本的历史请求，其中的引号会显示成 `\\"`。
 * 按普通字符串词法它看起来像一个未转义引号，但它并不是标签结尾。只接受后面紧跟 `)}}`
 * 的引号，才能忠实展示这类既有数据，同时避免在大块内容中提前终止解析。
 */
function findMatchingQuote(raw: string, start: number): number {
  let pos = start + 1
  while (pos < raw.length) {
    if (raw[pos] === '\\' && pos + 1 < raw.length) {
      pos += 2 // 跳过转义字符和后面的字符
    } else if (raw[pos] === '"') {
      if (raw[pos + 1] === ')' && raw.startsWith('}}', pos + 2)) {
        return pos
      }
      pos++
    } else {
      pos++
    }
  }
  return -1
}

// 计算预览（byteLength + 前若干字节 hex），带缓存
const computePreview = (kind: BinaryTagKind, content: string, id: string): BinaryPreview => {
  const cached = previewCache.get(id)
  if (cached) {
    rememberPreview(id, cached)
    return cached
  }
  let result: BinaryPreview
  try {
    if (kind === 'hex') {
      const stripped = content.replace(/\s+/g, '')
      const headBytes = hexHeadToBytes(stripped, 96)
      result = {
        byteLength: Math.floor(stripped.length / 2),
        previewHex: stripped.slice(0, 8).toLowerCase(),
        previewText: bytesToDisplayText(headBytes),
        lastHex: stripped.slice(-2).toLowerCase(),
      }
    } else if (kind === 'base64') {
      const stripped = content.replace(/\s+/g, '')
      const padLen = (stripped.match(/=+$/) || [''])[0].length
      const byteLength = Math.max(0, Math.floor((stripped.length * 3) / 4) - padLen)
      let lastHex = ''
      let previewHex = ''
      let previewText: string | undefined
      try {
        // 仅解码前若干 base64 字符用于预览，避免大内容全量解码
        const head = stripped.slice(0, 64)
        const bin = atob(head)
        const bytes = Uint8Array.from(strToByteArray(bin))
        previewHex = bytesToHex(bytes.slice(0, 4))
        previewText = bytesToDisplayText(bytes)
        const tail = atob(stripped.slice(-(stripped.length % 4 || 4)))
        if (tail) lastHex = bytesToHex([tail.charCodeAt(tail.length - 1)])
      } catch (e) {}
      result = { byteLength, previewHex, previewText, lastHex }
    } else {
      // 有界扫描：统计完整 byteLength，只保留头字节做 chip 预览（对齐 hex/base64 头切片）
      const { byteLength, preview, lastByte } = goUnquotePreview(content, 4)
      result = { byteLength, previewHex: bytesToHex(preview), lastHex: byteLength ? bytesToHex([lastByte]) : '' }
    }
  } catch (e) {
    result = { byteLength: content.length, previewHex: '' }
  }
  rememberPreview(id, result)
  return result
}

function* scanBinaryFuzztags(raw: string) {
  let offset = 0
  while (offset < raw.length) {
    const start = raw.indexOf('{{', offset)
    if (start < 0) return
    const parsed = parseTag(raw, start)
    if (!parsed) {
      offset = start + 2
      continue
    }
    yield { ...parsed, start }
    offset = parsed.endIndex
  }
}

const makeEntry = (tagName: string, content: string, fullTag: string, id = hashId(fullTag)): BinaryFuzztagEntry => {
  const kind = TAG_NAME_KIND[tagName.toLowerCase()]
  return {
    id,
    tagName,
    kind,
    editable: true,
    originalTagText: fullTag,
    innerContent: content,
    ...computePreview(kind, content, id),
  }
}

const isValidUnquote = (source: string): boolean => {
  if (source.length < 2 || !source.startsWith('"') || !source.endsWith('"')) return false
  // 先匹配完整转义，剩下的单个反斜杠、引号或换行都不合法。
  const escapes = /\\(?:[abfnrtv"\\]|[0-3][0-7]{2}|x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8})|["\\\n]/g
  for (const [escape] of source.slice(1, -1).matchAll(escapes)) {
    if (escape.length === 1) return false
    if (escape[1] !== 'u' && escape[1] !== 'U') continue
    const point = parseInt(escape.slice(2), 16)
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return false
  }
  return true
}

const isValidBinaryContent = (kind: BinaryTagKind, content: string): boolean => {
  if (kind === 'unquote') return isValidUnquote(content)
  if (kind === 'hex') return content.length % 2 === 0 && !/[^0-9a-f]/i.test(content)
  const compact = content.replace(/\s+/g, '')
  return (
    /^[A-Za-z0-9+/]*={0,2}$/.test(compact) &&
    (compact.includes('=') ? compact.length % 4 === 0 : compact.length % 4 !== 1)
  )
}

export const findBinaryFuzztags = (raw: string, limit = MAX_BINARY_FOLD_ENTRIES) => {
  const tags: { start: number; end: number; entry: BinaryFuzztagEntry }[] = []
  for (const { start, endIndex, tagName, content } of scanBinaryFuzztags(raw)) {
    if (tags.length >= limit) break
    const fullTag = raw.slice(start, endIndex)
    // Monaco 的行内装饰无法隐藏换行，跨行标签保留源码。
    if (/[\r\n]/.test(fullTag) || !isValidBinaryContent(TAG_NAME_KIND[tagName.toLowerCase()], content)) continue
    tags.push({ start, end: endIndex, entry: makeEntry(tagName, content, fullTag) })
  }
  return tags
}

// 折叠：真实文本 -> 占位文本 + 侧表
export const collapseBinaryFuzztag = (raw: string, maxEntries = Number.POSITIVE_INFINITY): BinaryCollapseResult => {
  const entries = new Map<string, BinaryFuzztagEntry>()
  const resultParts: string[] = []
  let previousEnd = 0
  for (const { start, endIndex, tagName, content } of scanBinaryFuzztags(raw)) {
    const fullTag = raw.slice(start, endIndex)
    const id = hashId(fullTag)
    const previous = entries.get(id)
    if (previous ? previous.originalTagText !== fullTag : entries.size >= maxEntries) {
      continue
    }
    entries.set(id, previous ?? makeEntry(tagName, content, fullTag, id))
    resultParts.push(raw.slice(previousEnd, start), buildPlaceholder(tagName, id))
    previousEnd = endIndex
  }
  resultParts.push(raw.slice(previousEnd))
  return { text: resultParts.join(''), entries }
}

/**
 * 将含二进制 Fuzztag 的请求/响应文本解码为真实字节，供 HEX 视图使用。
 * unquote / hexdecode / base64decode 会同步解码；file 不属于
 * 二进制编辑协议，按普通文本原样保留。
 */
export const packetTextToRawBytes = (raw: string, segments?: BinaryPacketSegment[]): Uint8Array => {
  if (!raw) {
    return new Uint8Array()
  }

  const chunks: Uint8Array[] = []
  const encoder = new TextEncoder()
  let total = 0
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes)
    total += bytes.length
  }

  let textStart = 0
  for (const { start, endIndex, tagName, content } of scanBinaryFuzztags(raw)) {
    const kind = TAG_NAME_KIND[tagName.toLowerCase()]
    if (kind === 'hex' && !isValidBinaryContent(kind, content)) continue
    const bytes = readEncodedBytes(kind, content)
    // 解码失败时保留原文，和下一段明文一起写入。
    if (!bytes) continue

    if (textStart < start) pushBytes(encoder.encode(raw.slice(textStart, start)))
    if (bytes.length) {
      segments?.push({ start: total, end: total + bytes.length, kind, tagName })
      pushBytes(bytes)
    }
    textStart = endIndex
  }
  if (textStart < raw.length) pushBytes(encoder.encode(raw.slice(textStart)))

  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export const bytesToUnquoteString = (bytes: Uint8Array | number[]): string => {
  let s = '"'
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff
    switch (b) {
      case 0x07:
        s += '\\a'
        break
      case 0x08:
        s += '\\b'
        break
      case 0x09:
        s += '\\t'
        break
      case 0x0a:
        s += '\\n'
        break
      case 0x0b:
        s += '\\v'
        break
      case 0x0c:
        s += '\\f'
        break
      case 0x0d:
        s += '\\r'
        break
      case 0x22:
        s += '\\"'
        break
      case 0x5c:
        s += '\\\\'
        break
      // These bytes are valid inside a Go quoted string, but they are also
      // structural delimiters of the outer {{tag(...)}} grammar. Keep the
      // renderer output compatible with the parser-safe delimiter rules in
      // lowhttp.ToUnquoteFuzzTagForce so the engine parser cannot split a
      // binary payload at printable (){} bytes.
      case 0x28:
        s += '\\x28'
        break
      case 0x29:
        s += '\\x29'
        break
      case 0x7b:
        s += '\\x7b'
        break
      case 0x7d:
        s += '\\x7d'
        break
      // The exported Fuzztag is commonly embedded in fuzz.Strings(`...`). A
      // literal backtick would terminate that Yak raw string before the tag
      // ends; unquote("\\x60") restores exactly the same source byte.
      case 0x60:
        s += '\\x60'
        break
      default:
        s += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, '0')}`
        break
    }
  }
  return `${s}"`
}

// 字节是否为合法 UTF-8（与 bytesToText 的整体解码分支同一判定）：非 UTF-8 时文字 tab 禁用切换
export const isUtf8Bytes = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

// 字节 -> 文字 tab 可编辑文本（hex→Text 风格，区别于标签编码）：
// 合法 UTF-8 整体解码（中文原样可读、保留真实换行/制表符），其余控制符转 \xNN、反斜杠转 \\；
// 非 UTF-8 二进制逐字节回退。与 textToBytes 配对，round-trip 无损。
export const bytesToText = (bytes: Uint8Array): string => {
  try {
    // ignoreBOM: 默认 false 会剥离开头 BOM（EF BB BF），破坏 round-trip 无损
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
      .decode(bytes)
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\\]/g, (ch) =>
        ch === '\\' ? '\\\\' : `\\x${ch.charCodeAt(0).toString(16).padStart(2, '0')}`,
      )
  } catch {
    let s = ''
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i]
      s +=
        b === 0x5c ? '\\\\' : b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, '0')}`
    }
    return s
  }
}

// 文字 tab 可编辑文本 -> 字节（bytesToText 的逆）：
// 解析 \\(0x5c)、\xNN（单字节）、\uNNNN（码点按 UTF-8 编码），其余按 UTF-8 编码；
// 其余反斜杠序列（如字面 \n、畸形 \uzz）保持字面原样，不抛错。
export const textToBytes = (text: string): Uint8Array => {
  const bytes: number[] = []
  const encoder = new TextEncoder()
  let literal = ''
  const flushLiteral = () => {
    if (literal) {
      const enc = encoder.encode(literal)
      for (let k = 0; k < enc.length; k++) {
        bytes.push(enc[k])
      }
      literal = ''
    }
  }
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\\') {
      literal += text[i]
      continue
    }
    const rest = text.slice(i)
    if (rest.startsWith('\\\\')) {
      flushLiteral()
      bytes.push(0x5c)
      i += 1
    } else if (/^\\x[0-9a-fA-F]{2}/.test(rest)) {
      flushLiteral()
      bytes.push(parseInt(rest.slice(2, 4), 16))
      i += 3
    } else if (/^\\u[0-9a-fA-F]{4}/.test(rest)) {
      flushLiteral()
      const enc = encoder.encode(String.fromCodePoint(parseInt(rest.slice(2, 6), 16)))
      for (let k = 0; k < enc.length; k++) {
        bytes.push(enc[k])
      }
      i += 5
    } else {
      literal += text[i]
    }
  }
  flushLiteral()
  return new Uint8Array(bytes)
}

export const readEncodedBytes = (format: BinaryTagKind, value: string): Uint8Array | null => {
  if (format === 'unquote') return isValidUnquote(value) ? goUnquoteToBytes(value) : null
  if (format === 'hex') {
    // 编辑框允许粘贴 0x41 0x42，写回时统一转成连续 HEX。
    const input = value.replace(/0x([\da-f]{2})/gi, '$1').replace(/\s+/g, '')
    return isValidBinaryContent('hex', input) ? hexHeadToBytes(input, input.length) : null
  }
  const input = value.replace(/\s+/g, '')
  try {
    return Uint8Array.from(atob(input), (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

// 文字 tab 字符前缀 -> 累计字节数映射（与 textToBytes 同一套解析规则）：
// map[i] = 前 i 个字符对应的字节总数；转义单元内部字符映射到单元起始的字节数
export const textToByteMap = (text: string): number[] => {
  const map = new Array<number>(text.length + 1)
  map[0] = 0
  const encoder = new TextEncoder()
  let i = 0
  while (i < text.length) {
    const rest = text.slice(i)
    let unit = 1
    let bytes = 1
    if (text[i] === '\\') {
      if (rest.startsWith('\\\\')) {
        unit = 2
      } else if (/^\\x[0-9a-fA-F]{2}/.test(rest)) {
        unit = 4
      } else if (/^\\u[0-9a-fA-F]{4}/.test(rest)) {
        unit = 6
        bytes = encoder.encode(String.fromCodePoint(parseInt(rest.slice(2, 6), 16))).length
      }
    } else {
      const code = text.codePointAt(i) as number
      if (code > 0xffff) {
        unit = 2
      }
      bytes = encoder.encode(String.fromCodePoint(code)).length
    }
    for (let k = 1; k < unit; k++) {
      map[i + k] = map[i]
    }
    i += unit
    map[i] = map[i - unit] + bytes
  }
  return map
}

// 字符区间 [cs, ce) -> 字节闭区间（map 来自 textToByteMap）；空区间或不构成完整字节时返回 null
export const charsToBytes = (map: number[], cs: number, ce: number): [number, number] | null => {
  if (cs < 0 || ce >= map.length || map[ce] <= map[cs]) {
    return null
  }
  return [map[cs], map[ce] - 1]
}

const findHeaderBodySplit = (bytes: Uint8Array): number => {
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] === 0x0d && bytes[i + 1] === 0x0a && bytes[i + 2] === 0x0d && bytes[i + 3] === 0x0a) {
      return i + 4
    }
  }
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (bytes[i] === 0x0a && bytes[i + 1] === 0x0a) {
      return i + 2
    }
  }
  return -1
}

const bytesToSafePacketText = (bytes: Uint8Array): string | undefined => {
  // 预览解码会跳过 UTF-8 BOM，写回时需要保留这三个字节。
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return undefined
  const text = bytesToDisplayText(bytes)
  return text !== undefined && !text.includes('{{') ? text : undefined
}

const encodeHeaderBytes = (headerBytes: Uint8Array): string => {
  const safe = bytesToSafePacketText(headerBytes)
  if (safe !== undefined) {
    return safe
  }
  let out = ''
  let lineStart = 0
  while (lineStart < headerBytes.length) {
    let lineEnd = headerBytes.indexOf(0x0a, lineStart)
    lineEnd = lineEnd < 0 ? headerBytes.length : lineEnd + 1
    const lineBytes = headerBytes.subarray(lineStart, lineEnd)
    const safeLine = bytesToSafePacketText(lineBytes)
    if (safeLine !== undefined) {
      out += safeLine
    } else {
      const eol = lineBytes.at(-1) !== 0x0a ? '' : lineBytes.at(-2) === 0x0d ? '\r\n' : '\n'
      const content = lineBytes.subarray(0, lineBytes.length - eol.length)
      out += `{{unquote(${bytesToUnquoteString(content)})}}${eol}`
    }
    lineStart = lineEnd
  }
  return out
}

/**
 * HEX 编辑后的真实字节写回请求文本：
 * - 整体可安全 UTF-8 展示时直接还原文本
 * - 否则按 header/body 拆分，header 中不可安全展示的行与不可打印 body 各自包成 {{unquote(...)}}
 */
export const rawBytesToPacketText = (bytes: Uint8Array): string => {
  if (!bytes || bytes.length === 0) {
    return ''
  }
  const whole = bytesToSafePacketText(bytes)
  if (whole !== undefined) {
    return whole
  }

  const split = findHeaderBodySplit(bytes)
  if (split < 0) {
    return `{{unquote(${bytesToUnquoteString(bytes)})}}`
  }

  const headerText = encodeHeaderBytes(bytes.subarray(0, split))
  const bodyBytes = bytes.subarray(split)
  if (bodyBytes.length === 0) {
    return headerText
  }
  const bodyText = bytesToSafePacketText(bodyBytes)
  if (bodyText !== undefined) {
    return headerText + bodyText
  }
  return `${headerText}{{unquote(${bytesToUnquoteString(bodyBytes)})}}`
}

/** 仅当这份字节不是可显示文本，且 originValue 就是它的当前视图时，才允许整包重写。 */
export const originValueMatchesOriginalPackage = (originValue: string, bytes: Uint8Array): boolean => {
  if (!originValue || bytes.length === 0) return false
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  const binary = utf8.includes('\uFFFD') || hasNonDisplayableControl(utf8)
  if (!binary) return false
  if (originValue === utf8) return true
  if (!originValue.includes('{{')) return false
  return originValue === rawBytesToPacketText(bytes)
}

const placeholderRegex = () => /\{\{([\w:]+)\(#YBIN_([0-9a-f]+)#\)\}\}/g

// 展开：占位文本 -> 真实文本
export const expandBinaryFuzztag = (text: string, entries: Map<string, BinaryFuzztagEntry>): string => {
  if (!text || text.indexOf(PLACEHOLDER_PREFIX) < 0) {
    return text
  }
  return text.replace(placeholderRegex(), (match, _name, id) => {
    const entry = entries.get(id)
    return entry ? entry.originalTagText : match
  })
}

export interface PlaceholderOffset {
  id: string
  start: number
  end: number
}

// 在文本中定位所有占位（字符偏移）
export const findPlaceholderOffsets = (text: string): PlaceholderOffset[] => {
  const res: PlaceholderOffset[] = []
  if (!text || text.indexOf(PLACEHOLDER_PREFIX) < 0) {
    return res
  }
  const reg = placeholderRegex()
  let m: RegExpExecArray | null
  while ((m = reg.exec(text)) !== null) {
    res.push({ id: m[2], start: m.index, end: m.index + m[0].length })
  }
  return res
}

// 小块类型前缀：只包含可进行字节级编辑的内联标签。
const KIND_CHIP_PREFIX: Record<BinaryTagKind, string> = {
  unquote: 'Binary',
  hex: 'HexString',
  base64: 'Base64',
}

// 不间断空格(U+00A0)：editor 开启 renderWhitespace:'all' 只会把普通空格(U+0020)/Tab 渲染成
// middot 圆点，U+00A0 不会被渲染成圆点；用它拼接“点击修改”提示，既能正常显示空格分词，
// 又不出现圆点、也不会成为换行点导致小块折行。
export const NBSP = '\u00A0'
// 提示用户该小块可点击编辑。英文文案：Click to modify
const CLICK_HINT_EDIT = `${NBSP}Click${NBSP}to${NBSP}modify`

// 小块内文本净化：换行/Tab 转义为可见转义符，普通空格转 U+00A0，避免 renderWhitespace 圆点与折行
export const sanitizeChipText = (s: string): string =>
  s.replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/ /g, NBSP)

// 生成小块展示文案：按类型显示 Binary/HexString/Base64/File[xxx]，
// changed 为 true 时仅追加 "|Changed"（只记是否被修改，不写增删改细节），末尾追加“点击修改/查看”提示。
// changed 由调用方按"编辑器中第 N 个标签是否被改过"决定，与内容无关，保证复制出去的永远是纯内容。
// 注意：除提示中的 U+00A0 外不使用普通空格（避免 renderWhitespace 圆点与折行）。
export const buildChipLabel = (entry: BinaryFuzztagEntry, changed = false): string => {
  // base64/hex 优先展示解码后的可读文本（如 Base64[asdf]）；不可打印的二进制内容回退到 0x..NB 字节预览
  let inner: string
  if ((entry.kind === 'base64' || entry.kind === 'hex') && entry.previewText) {
    inner = sanitizeChipText(truncateMiddle(entry.previewText, 24))
  } else {
    const head = entry.previewHex ? `0x${entry.previewHex}..` : ''
    inner = `${head}${entry.byteLength}B`
  }
  if (changed) {
    inner += '|Changed'
  }
  return `${KIND_CHIP_PREFIX[entry.kind]}[${inner}]${CLICK_HINT_EDIT}`
}

export const truncateMiddle = (s: string, max: number): string => {
  if (s.length <= max) {
    return s
  }
  const half = Math.floor((max - 2) / 2)
  return `${s.slice(0, half)}..${s.slice(s.length - half)}`
}

// ----- 字节工具 -----
export const bytesToHex = (bytes: Uint8Array | number[]): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i++) {
    s += (bytes[i] & 0xff).toString(16).padStart(2, '0')
  }
  return s
}

const strToByteArray = (s: string): number[] => {
  const arr: number[] = []
  for (let i = 0; i < s.length; i++) {
    arr.push(s.charCodeAt(i) & 0xff)
  }
  return arr
}

/** 估算 JS 字符串的 UTF-8 字节长度（不分配编码缓冲） */
const utf8ByteLengthOf = (str: string): number => {
  let len = 0
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)
    if (c < 0x80) {
      len++
    } else if (c < 0x800) {
      len += 2
    } else if (c >= 0xd800 && c <= 0xdbff) {
      // 代理对 → 4 字节
      len += 4
      i++
    } else {
      len += 3
    }
  }
  return len
}

/**
 * Go strconv.Unquote 语义的有界扫描：统计完整 byteLength，只保留前 maxPreviewBytes。
 * 用于 chip 预览，避免大 unquote 内容全量分配 Uint8Array / number[]。
 */
export const goUnquotePreview = (input: string, maxPreviewBytes = 4) => {
  let s = input
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    s = s.slice(1, s.length - 1)
  }
  const cap = Math.max(0, maxPreviewBytes)
  const previewBuf = cap > 0 ? new Uint8Array(cap) : new Uint8Array(0)
  let previewLen = 0
  let lastByte = 0
  let byteLength = 0
  const encoder = new TextEncoder()

  const acceptByte = (b: number) => {
    lastByte = b & 0xff
    if (previewLen < cap) {
      previewBuf[previewLen++] = b & 0xff
    }
    byteLength++
  }
  const acceptEncoded = (enc: Uint8Array) => {
    for (let k = 0; k < enc.length; k++) {
      acceptByte(enc[k])
    }
  }

  let literal = ''
  const flushLiteral = () => {
    if (literal.length === 0) {
      return
    }
    // 预览已满：只计长度，避免对大段字面量再 encode 整段进预览缓冲
    if (previewLen >= cap) {
      byteLength += utf8ByteLengthOf(literal)
      lastByte = encoder.encode(literal.slice(-2)).at(-1)!
      literal = ''
      return
    }
    const enc = encoder.encode(literal)
    acceptEncoded(enc)
    literal = ''
  }
  const pushRune = (codePoint: number) => {
    acceptEncoded(encoder.encode(String.fromCodePoint(codePoint)))
  }

  let i = 0
  const n = s.length
  while (i < n) {
    const c = s[i]
    if (c !== '\\') {
      literal += c
      i++
      continue
    }
    flushLiteral()
    i++
    if (i >= n) {
      break
    }
    const e = s[i]
    switch (e) {
      case 'a':
        acceptByte(7)
        i++
        break
      case 'b':
        acceptByte(8)
        i++
        break
      case 'f':
        acceptByte(12)
        i++
        break
      case 'n':
        acceptByte(10)
        i++
        break
      case 'r':
        acceptByte(13)
        i++
        break
      case 't':
        acceptByte(9)
        i++
        break
      case 'v':
        acceptByte(11)
        i++
        break
      case '\\':
        acceptByte(92)
        i++
        break
      case '"':
        acceptByte(34)
        i++
        break
      case "'":
        acceptByte(39)
        i++
        break
      case 'x': {
        const hex = s.slice(i + 1, i + 3)
        acceptByte(parseInt(hex, 16) & 0xff)
        i += 3
        break
      }
      case 'u': {
        const hex = s.slice(i + 1, i + 5)
        pushRune(parseInt(hex, 16))
        i += 5
        break
      }
      case 'U': {
        const hex = s.slice(i + 1, i + 9)
        pushRune(parseInt(hex, 16))
        i += 9
        break
      }
      default: {
        if (e >= '0' && e <= '7') {
          const oct = s.slice(i, i + 3)
          acceptByte(parseInt(oct, 8) & 0xff)
          i += 3
        } else {
          literal += e
          i++
        }
      }
    }
  }
  flushLiteral()
  return {
    byteLength,
    lastByte,
    preview: previewLen === previewBuf.length ? previewBuf : previewBuf.slice(0, previewLen),
  }
}

// Go strconv.Unquote 语义的 JS 近似实现（仅用于精确解码兜底），返回完整字节
export const goUnquoteToBytes = (input: string): Uint8Array => {
  let s = input
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    s = s.slice(1, s.length - 1)
  }
  const bytes: number[] = []
  const encoder = new TextEncoder()
  let literal = ''
  const flushLiteral = () => {
    if (literal.length > 0) {
      const enc = encoder.encode(literal)
      for (let k = 0; k < enc.length; k++) {
        bytes.push(enc[k])
      }
      literal = ''
    }
  }
  const pushRune = (codePoint: number) => {
    const enc = encoder.encode(String.fromCodePoint(codePoint))
    for (let k = 0; k < enc.length; k++) {
      bytes.push(enc[k])
    }
  }
  let i = 0
  const n = s.length
  while (i < n) {
    const c = s[i]
    if (c !== '\\') {
      literal += c
      i++
      continue
    }
    flushLiteral()
    i++
    if (i >= n) {
      break
    }
    const e = s[i]
    switch (e) {
      case 'a':
        bytes.push(7)
        i++
        break
      case 'b':
        bytes.push(8)
        i++
        break
      case 'f':
        bytes.push(12)
        i++
        break
      case 'n':
        bytes.push(10)
        i++
        break
      case 'r':
        bytes.push(13)
        i++
        break
      case 't':
        bytes.push(9)
        i++
        break
      case 'v':
        bytes.push(11)
        i++
        break
      case '\\':
        bytes.push(92)
        i++
        break
      case '"':
        bytes.push(34)
        i++
        break
      case "'":
        bytes.push(39)
        i++
        break
      case 'x': {
        const hex = s.slice(i + 1, i + 3)
        bytes.push(parseInt(hex, 16) & 0xff)
        i += 3
        break
      }
      case 'u': {
        const hex = s.slice(i + 1, i + 5)
        pushRune(parseInt(hex, 16))
        i += 5
        break
      }
      case 'U': {
        const hex = s.slice(i + 1, i + 9)
        pushRune(parseInt(hex, 16))
        i += 9
        break
      }
      default: {
        if (e >= '0' && e <= '7') {
          const oct = s.slice(i, i + 3)
          bytes.push(parseInt(oct, 8) & 0xff)
          i += 3
        } else {
          literal += e
          i++
        }
      }
    }
  }
  flushLiteral()
  return new Uint8Array(bytes)
}

// ----- 后端编解码（精确字节）-----
interface CodecWorkItem {
  CodecType: string
  Params: { Key: string; Value: string }[]
}

interface CodecResponse {
  Result: string
  RawResult: Uint8Array
}

const runCodec = (text: string, workflow: CodecWorkItem[]): Promise<CodecResponse> =>
  getIpcRenderer().invoke('NewCodec', { Text: text, WorkFlow: workflow })

const decodeWorkflowOf = (kind: BinaryTagKind): CodecWorkItem[] => {
  switch (kind) {
    case 'unquote':
      return [{ CodecType: 'StrUnQuote', Params: [] }]
    case 'hex':
      return [{ CodecType: 'HexDecode', Params: [] }]
    case 'base64':
      return [{ CodecType: 'Base64Decode', Params: [{ Key: 'Alphabet', Value: 'standard' }] }]
    default:
      return []
  }
}

// 标签内容 -> 精确字节（用于 HEX 编辑器）
export const decodeBinaryTag = async (entry: BinaryFuzztagEntry): Promise<Uint8Array> => {
  if (entry.kind !== 'unquote') {
    const bytes = readEncodedBytes(entry.kind, entry.innerContent)
    if (bytes) return bytes
  }
  try {
    const rsp = await runCodec(entry.innerContent, decodeWorkflowOf(entry.kind))
    if (rsp?.RawResult && (entry.kind === 'unquote' || rsp.RawResult.length)) {
      return new Uint8Array(rsp.RawResult)
    }
  } catch (e) {
    // unquote 兜底：内容未带引号时补引号重试
    if (entry.kind === 'unquote') {
      try {
        const rsp = await runCodec(`"${entry.innerContent}"`, decodeWorkflowOf('unquote'))
        if (rsp && rsp.RawResult) {
          return new Uint8Array(rsp.RawResult)
        }
      } catch (e2) {}
    }
  }
  // 最终兜底：本地解码
  if (entry.kind === 'unquote') {
    return goUnquoteToBytes(entry.innerContent)
  }
  throw new Error('Invalid binary tag encoding')
}

// 字节 -> 完整标签文本（按原标签类型重新编码）
/** 测试/对照用：经 Codec HexDecode + StrQuote 生成带引号的 unquote 参数字符串 */
export const strQuoteBytesViaCodec = async (bytes: Uint8Array): Promise<string> => {
  const hex = bytesToHex(bytes)
  const rsp = await runCodec(hex, [
    { CodecType: 'HexDecode', Params: [] },
    { CodecType: 'StrQuote', Params: [] },
  ])
  return rsp.Result
}

export const encodeBytesToTag = (kind: BinaryTagKind, tagName: string, bytes: Uint8Array): string => {
  if (kind === 'unquote') {
    return `{{${tagName}(${bytesToUnquoteString(bytes)})}}`
  }
  const encoded = kind === 'base64' ? bytesToBase64(bytes) : bytesToHex(bytes)
  return `{{${tagName}(${encoded})}}`
}
