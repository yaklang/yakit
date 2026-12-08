import { marked, type Links, type Token, type Tokens } from 'marked'

const PREVIEW_CHUNK_TARGET = 24 * 1024
const REFERENCE_DEFINITION_START = /^ {0,3}\[([^\]\n]+)\]:/gm
const FOOTNOTE = /(^|\n) {0,3}\[\^[^\]\n]+\]:|\[\^[^\]\n]+\]/

const normalizedReference = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()

const tokenChildren = (token: Token): Token[] => {
  const candidate = token as Token & {
    tokens?: Token[]
    items?: Array<Tokens.ListItem & { tokens?: Token[] }>
  }
  return [...(candidate.tokens || []), ...(candidate.items || []).flatMap((item) => item.tokens || [])]
}

const hasHtmlToken = (tokens: Token[]): boolean =>
  tokens.some((token) => token.type === 'html' || tokenChildren(token).some((child) => hasHtmlToken([child])))

const headingTokens = (tokens: Token[]): Tokens.Heading[] =>
  tokens.flatMap((token) => [
    ...(token.type === 'heading' ? [token as Tokens.Heading] : []),
    ...headingTokens(tokenChildren(token)),
  ])

const headingInlineText = (tokens: Token[]): string | null => {
  let text = ''
  for (const token of tokens) {
    if (token.type === 'text' || token.type === 'escape' || token.type === 'codespan') {
      text += token.text
      continue
    }
    if (token.type === 'link' || token.type === 'strong' || token.type === 'em' || token.type === 'del') {
      const childText = headingInlineText(tokenChildren(token))
      if (childText === null) return null
      text += childText
      continue
    }
    // 图片等复杂内联节点与 rehype-slug 的文本语义不易完全对齐，保守保持单块。
    return null
  }
  return text
}

const headingSlugKey = (token: Tokens.Heading) => {
  const text = headingInlineText(token.tokens)
  if (text === null) return null
  return text
    .toLowerCase()
    .trim()
    .replace(/<[^>]*>/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
}

const hasDuplicateHeadingSlug = (tokens: Token[]) => {
  const slugs = headingTokens(tokens).map(headingSlugKey)
  return slugs.some((slug, index) => slug === null || (Boolean(slug) && slugs.indexOf(slug) !== index))
}

const sourceNodes = (source: string, tokens: Token[]) => {
  const nodes: string[] = []
  let cursor = 0
  for (const token of tokens) {
    if (!token.raw) continue
    const start = source.indexOf(token.raw, cursor)
    // 解析器无法提供与原文一致的位置时保守回退，避免重排或遗漏文本。
    if (start < cursor) return null
    const end = start + token.raw.length
    nodes.push(source.slice(cursor, end))
    cursor = end
  }
  if (cursor < source.length) {
    if (nodes.length) nodes[nodes.length - 1] += source.slice(cursor)
    else nodes.push(source)
  }
  return nodes.join('') === source ? nodes : null
}

const splitNodes = (nodes: string[]) => {
  const chunks: string[] = []
  let current = ''
  for (const node of nodes) {
    if (current && current.length + node.length > PREVIEW_CHUNK_TARGET) {
      chunks.push(current)
      current = ''
    }
    current += node
  }
  if (current) chunks.push(current)
  return chunks
}

const lineEndAfter = (source: string, start: number) => {
  const newline = source.indexOf('\n', start)
  return newline < 0 ? source.length : newline + 1
}

const sameReference = (actual: Links[string], expected: Links[string]) =>
  actual.href === expected.href && (actual.title ?? null) === (expected.title ?? null)

const validatedReferenceDefinition = (raw: string, label: string, expected: Links[string]): string | null => {
  const parsed = marked.lexer(raw, { gfm: true })
  const parsedLinks = Object.entries(parsed.links)
  const hasVisibleToken = parsed.some((token) => token.type !== 'def' && token.type !== 'space')
  if (hasVisibleToken || parsedLinks.length !== 1) return null

  const [parsedLabel, parsedReference] = parsedLinks[0]
  return normalizedReference(parsedLabel) === label && sameReference(parsedReference, expected) ? raw : null
}

const referenceDefinitions = (source: string, links: Links) => {
  const starts = [...source.matchAll(REFERENCE_DEFINITION_START)]
  const rawByLabel = new Map<string, string>()
  for (const match of starts) {
    const label = normalizedReference(match[1])
    const expected = links[label]
    if (!expected || rawByLabel.has(label) || match.index === undefined) continue

    const firstLineEnd = lineEndAfter(source, match.index)
    const secondLineEnd = lineEndAfter(source, firstLineEnd)
    // 标题可位于定义的下一行；优先验证两行，失败后再验证单行定义。
    const candidates = [source.slice(match.index, secondLineEnd), source.slice(match.index, firstLineEnd)]
    const validated = candidates
      .map((candidate) => validatedReferenceDefinition(candidate, label, expected))
      .find((candidate): candidate is string => Boolean(candidate))
    if (validated) rawByLabel.set(label, validated)
  }
  const definitions = Object.keys(links).map((label) => rawByLabel.get(normalizedReference(label)))
  return definitions.every(Boolean) ? (definitions as string[]) : null
}

/**
 * 将超长 Markdown 按顶级语法节点拆成预览块。拆分只影响在线挂载数量，原始报告仍用于导出。
 */
export const splitPreviewMarkdown = (source: string): string[] => {
  if (source.length <= PREVIEW_CHUNK_TARGET) return [source]

  const tokens = marked.lexer(source, { gfm: true })
  // HTML、脚注和重复标题锚点具有跨块上下文，无法安全拆分时保持原文单块渲染。
  if (FOOTNOTE.test(source) || hasHtmlToken(tokens) || hasDuplicateHeadingSlug(tokens)) return [source]

  const nodes = sourceNodes(source, tokens)
  if (!nodes) return [source]
  const chunks = splitNodes(nodes)
  if (chunks.length <= 1) return [source]

  const links = tokens.links || {}
  if (!Object.keys(links).length) return chunks

  const definitions = referenceDefinitions(source, links)
  if (!definitions) return [source]
  const sharedDefinitions = definitions.join('\n')
  // 引用定义不会产生可见内容；复制到各块后，离开原定义所在块的引用仍能解析为链接。
  return chunks.map((chunk) => `${chunk}${chunk.endsWith('\n') ? '' : '\n'}\n${sharedDefinitions}\n`)
}
