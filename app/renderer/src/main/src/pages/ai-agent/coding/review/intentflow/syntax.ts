// Adapted from IntentFlow 51cd1b370789c942a252b6bed82b84cc2e934028.
// Copyright 2026 wlingze; Apache-2.0 (see LICENSE).
// Modified: return token spans for escaped React text and cache by source snapshot.
import hljs from 'highlight.js/lib/core'
import c from 'highlight.js/lib/languages/c'
import cmake from 'highlight.js/lib/languages/cmake'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import go from 'highlight.js/lib/languages/go'
import groovy from 'highlight.js/lib/languages/groovy'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import kotlin from 'highlight.js/lib/languages/kotlin'
import lua from 'highlight.js/lib/languages/lua'
import makefile from 'highlight.js/lib/languages/makefile'
import markdown from 'highlight.js/lib/languages/markdown'
import php from 'highlight.js/lib/languages/php'
import protobuf from 'highlight.js/lib/languages/protobuf'
import python from 'highlight.js/lib/languages/python'
import ruby from 'highlight.js/lib/languages/ruby'
import rust from 'highlight.js/lib/languages/rust'
import scala from 'highlight.js/lib/languages/scala'
import scss from 'highlight.js/lib/languages/scss'
import shell from 'highlight.js/lib/languages/bash'
import sql from 'highlight.js/lib/languages/sql'
import swift from 'highlight.js/lib/languages/swift'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import type { LanguageFn } from 'highlight.js'

export interface EmphasisRange {
  start: number
  end: number
}

// Only these grammars are ever registered, so the bundle stays proportional to
// the languages the diff can actually show. A missing id renders as plain text.
const GRAMMARS: Record<string, LanguageFn> = {
  // XML must exist before the JS/TS grammars compile their JSX sub-language.
  xml,
  c,
  cpp,
  csharp,
  go,
  rust,
  java,
  kotlin,
  scala,
  python,
  javascript,
  typescript,
  php,
  ruby,
  swift,
  lua,
  shell,
  sql,
  yaml,
  json,
  toml: ini,
  css,
  scss,
  markdown,
  docker: dockerfile,
  makefile,
  cmake,
  groovy,
  protobuf,
}

// Backend language ids win; these aliases only smooth over extension-like ids.
const ALIASES: Record<string, string> = {
  'c++': 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  golang: 'go',
  rs: 'rust',
  kt: 'kotlin',
  kts: 'kotlin',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  shellscript: 'shell',
  yml: 'yaml',
  md: 'markdown',
  dockerfile: 'docker',
  make: 'makefile',
  mk: 'makefile',
  cmakelists: 'cmake',
  proto: 'protobuf',
  htm: 'xml',
  html: 'xml',
  xhtml: 'xml',
  sass: 'scss',
  gradle: 'groovy',
  'gradle-kts': 'kotlin',
}

function normalizeLanguage(language?: string): string {
  const key = language?.trim().toLowerCase() ?? ''
  return ALIASES[key] ?? key
}

type TokenClass = 'tok-comment' | 'tok-string' | 'tok-number' | 'tok-keyword' | 'tok-literal'

export interface Span {
  start: number
  end: number
  cls: TokenClass
}

// Map highlight.js scopes onto the five colours already defined in global.css.
// Containers (function, class, params, punctuation) stay unstyled; the text
// inside them is painted by the inner scope.
const SCOPES: Record<string, TokenClass | undefined> = {
  'hljs-keyword': 'tok-keyword',
  'hljs-built_in': 'tok-keyword',
  'hljs-type': 'tok-keyword',
  'hljs-title': 'tok-keyword',
  'hljs-section': 'tok-keyword',
  'hljs-tag': 'tok-keyword',
  'hljs-name': 'tok-keyword',
  'hljs-selector-tag': 'tok-keyword',
  'hljs-attribute': 'tok-keyword',
  'hljs-meta-keyword': 'tok-keyword',
  'hljs-string': 'tok-string',
  'hljs-regexp': 'tok-string',
  'hljs-code': 'tok-string',
  'hljs-formula': 'tok-string',
  'hljs-comment': 'tok-comment',
  'hljs-quote': 'tok-comment',
  'hljs-doctag': 'tok-comment',
  'hljs-meta': 'tok-comment',
  'hljs-number': 'tok-number',
  'hljs-literal': 'tok-literal',
  'hljs-symbol': 'tok-literal',
  'hljs-bullet': 'tok-literal',
  'hljs-link': 'tok-literal',
  'hljs-attr': 'tok-literal',
  'hljs-property': 'tok-literal',
  'hljs-variable': 'tok-literal',
  'hljs-template-variable': 'tok-literal',
  'hljs-selector-class': 'tok-literal',
  'hljs-selector-id': 'tok-literal',
  'hljs-emphasis': 'tok-literal',
  'hljs-strong': 'tok-literal',
  'hljs-addition': 'tok-literal',
  'hljs-deletion': 'tok-comment',
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
}

function decode(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (entity) => ENTITIES[entity] ?? entity)
}

function scopeClass(attribute: string): TokenClass | undefined {
  for (const name of attribute.split(/\s+/)) {
    const cls = SCOPES[name]
    if (cls) return cls
  }
  return undefined
}

/**
 * highlight.js returns flat text plus nested <span class="hljs-..."> nodes.
 * Walk it once to recover character offsets, then paint with our own colours.
 * If the shape is unexpected, return null so the caller can fall back to text.
 */
function readSpans(html: string, code: string): Span[] | null {
  const spans: Span[] = []
  const stack: Array<TokenClass | undefined> = []
  let offset = 0
  for (const match of html.matchAll(/<span class="([^"]*)">|<\/span>|([^<]+)/g)) {
    if (match[1] !== undefined) {
      stack.push(scopeClass(match[1]))
      continue
    }
    if (match[0] === '</span>') {
      stack.pop()
      continue
    }
    const text = decode(match[2])
    if (text) {
      const lead = text.length - text.trimStart().length
      const trail = text.length - text.trimEnd().length
      const start = offset + lead
      const end = offset + text.length - trail
      const cls = [...stack].reverse().find(Boolean)
      if (cls && end > start) {
        const last = spans.at(-1)
        // Adjacent scopes (tag < + name project) read as one token.
        if (last && last.end === start && last.cls === cls) last.end = end
        else spans.push({ start, end, cls })
      }
      offset += text.length
    }
  }
  return offset === code.length ? spans : null
}

for (const [id, grammar] of Object.entries(GRAMMARS)) hljs.registerLanguage(id, grammar)

/** Full-document tokenization preserves multiline comments and strings. */
export function syntaxLines(code: string, path: string): Span[][] {
  const name = path.split('/').pop()?.toLowerCase() ?? ''
  const language = normalizeLanguage(name.includes('.') ? name.split('.').pop() : name)
  if (!GRAMMARS[language] || !code || code.length > 2 * 1024 * 1024) return []
  let spans: Span[]
  try {
    spans = readSpans(hljs.highlight(code, { language, ignoreIllegals: true }).value, code) ?? []
  } catch {
    return []
  }
  let offset = 0
  let index = 0
  return code.split('\n').map((text) => {
    const end = offset + text.length
    while (spans[index]?.end <= offset) index++
    const line: Span[] = []
    for (let i = index; i < spans.length && spans[i].start < end; i++) {
      line.push({
        start: Math.max(spans[i].start, offset) - offset,
        end: Math.min(spans[i].end, end) - offset,
        cls: spans[i].cls,
      })
    }
    offset = end + 1
    return line
  })
}
