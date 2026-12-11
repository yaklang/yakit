const {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  ImageRun,
  PageOrientation,
  PageNumber,
  Packer,
  Paragraph,
  ShadingType,
  Tab,
  TabStopType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} = require('docx')
const AdmZip = require('adm-zip')
const { marked } = require('marked')

// 本模块把报告协议转换为原生 OOXML；无法原生表达的视觉资源由隐藏渲染页生成 PNG 后嵌入。
const FONT = 'Microsoft YaHei'
const MONO_FONT = 'Consolas'
const CODE_BORDER_SPACE = 6
const COLORS = {
  primary: 'F28C28',
  text: '1F2329',
  secondary: '646A73',
  border: 'D9DDE3',
  header: 'F2F3F5',
  code: 'F5F6F7',
  warning: 'FFF4E8',
}
const PORTRAIT_TABLE_WIDTH = 9638
const DIRECT_OOXML_TABLE_CELLS = 20_000
const TABLE_RECORD_HEADER = '记录编号'
const TABLE_KEY_PATTERN = /^(?:序号|编号|id|ID|主机|目标|地址|名称|标题|漏洞|资产(?:标识|名称)?)$/
const TABLE_DETAIL_PATTERN =
  /描述|详情|证据|请求|响应|修复|建议|内容|代码|报文|payload|request|response|detail|description/i
// 超大表格改为直接注入 OOXML，避免创建海量 docx 对象导致内存峰值过高。
const CELL_MARGINS = { top: 80, bottom: 80, left: 100, right: 100 }
const TABLE_BORDERS = {
  top: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE },
  bottom: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE },
  left: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE },
  right: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE },
  insideHorizontal: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE },
  insideVertical: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE },
}

const safeText = (value) => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value, null, 2)
  } catch (_) {
    return String(value)
  }
}

const decodeHtmlEntities = (value) =>
  safeText(value).replace(/&(#(?:x[0-9a-f]+|\d+)|nbsp|lt|gt|amp|quot|apos);/gi, (entity, name) => {
    if (name[0] === '#') {
      const hexadecimal = name[1]?.toLowerCase() === 'x'
      const codePoint = Number.parseInt(name.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10)
      if (codePoint >= 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)) {
        return String.fromCodePoint(codePoint)
      }
      return '\uFFFD'
    }
    return {
      nbsp: ' ',
      lt: '<',
      gt: '>',
      amp: '&',
      quot: '"',
      apos: "'",
    }[name.toLowerCase()]
  })

const stripHtml = (value) =>
  decodeHtmlEntities(
    safeText(value)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )

const parseJson = (value) => {
  let current = value
  for (let depth = 0; depth < 2; depth += 1) {
    if (typeof current !== 'string') return current
    current = JSON.parse(current)
  }
  return current
}

const textRun = (text, options = {}) =>
  new TextRun({
    text: safeText(text),
    font: options.code ? MONO_FONT : FONT,
    size: options.size,
    color: options.color || COLORS.text,
    bold: options.bold,
    italics: options.italics,
    strike: options.strike,
    break: options.break,
    shading: options.code ? { type: ShadingType.CLEAR, fill: COLORS.code } : undefined,
  })

const paragraph = (text, options = {}) =>
  new Paragraph({
    children: Array.isArray(text) ? text : [textRun(text, options)],
    heading: options.heading,
    alignment: options.alignment,
    pageBreakBefore: options.pageBreakBefore,
    keepNext: options.keepNext,
    bullet: options.bullet,
    indent: options.indent,
    spacing: {
      before: options.before === undefined ? 80 : options.before,
      after: options.after === undefined ? 100 : options.after,
      line: options.line || 320,
    },
    shading: options.shading,
    border: options.border,
  })

const titleParagraph = (text, level = 1) => {
  const headings = [
    HeadingLevel.HEADING_1,
    HeadingLevel.HEADING_2,
    HeadingLevel.HEADING_3,
    HeadingLevel.HEADING_4,
    HeadingLevel.HEADING_5,
    HeadingLevel.HEADING_6,
  ]
  return paragraph(text, {
    heading: headings[Math.max(0, Math.min(5, level - 1))],
    before: level === 1 ? 260 : 160,
    after: 100,
    keepNext: true,
  })
}

const warningParagraph = (text) =>
  paragraph([textRun(`导出提示：${text}`, { color: '8A4B08' })], {
    shading: { type: ShadingType.CLEAR, fill: COLORS.warning },
    border: { left: { color: 'F5A623', size: 12, style: BorderStyle.SINGLE } },
  })

const codeParagraph = (text) => {
  const lines = safeText(text).replace(/\r\n?/g, '\n').split('\n')
  return new Paragraph({
    // 不继承本机 Word 的 Normal 样式，防止两端对齐把代码中的普通空格拉伸。
    alignment: AlignmentType.LEFT,
    autoSpaceEastAsianText: false,
    // 边框向文本区域外延伸，按 1 磅 = 20 twip 补齐缩进，使外边界与正文表格对齐。
    indent: { left: CODE_BORDER_SPACE * 20, right: CODE_BORDER_SPACE * 20 },
    spacing: { before: 80, after: 100, line: 260 },
    tabStops: Array.from({ length: 40 }, (_, index) => ({ type: TabStopType.LEFT, position: (index + 1) * 480 })),
    children: lines.flatMap((line, index) => [
      ...line
        .split('\t')
        .flatMap((part, partIndex) => [
          ...(partIndex === 0 ? [] : [new TextRun({ children: [new Tab()], font: MONO_FONT, size: 20 })]),
          textRun(part, { code: true, size: 20 }),
        ]),
      ...(index === lines.length - 1 ? [] : [textRun('', { break: 1, code: true, size: 20 })]),
    ]),
    shading: { type: ShadingType.CLEAR, fill: COLORS.code },
    border: {
      top: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE, space: CODE_BORDER_SPACE },
      bottom: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE, space: CODE_BORDER_SPACE },
      left: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE, space: CODE_BORDER_SPACE },
      right: { color: COLORS.border, size: 4, style: BorderStyle.SINGLE, space: CODE_BORDER_SPACE },
    },
  })
}

const normalizeColor = (value) => {
  const color = safeText(value).replace(/^#/, '').toUpperCase()
  return /^[0-9A-F]{6}$/.test(color) ? color : undefined
}

const cellValue = (value) =>
  value && typeof value === 'object' && Object.hasOwn(value, 'text')
    ? { text: safeText(value.text), color: normalizeColor(value.color) }
    : { text: safeText(value), color: undefined }

const normalCell = (value, options = {}) => {
  const cell = cellValue(value)
  return new TableCell({
    children: options.children || [
      paragraph([textRun(cell.text, { color: cell.color })], { before: 0, after: 0, line: 260 }),
    ],
    shading: options.header ? { type: ShadingType.CLEAR, fill: COLORS.header } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    rowSpan: options.rowSpan,
    width: options.width,
    margins: CELL_MARGINS,
  })
}

const columnWidthsFor = (headers, rows, tableWidth) => {
  const weights = headers.map((header, index) => {
    const longest = rows.reduce((length, row) => Math.max(length, safeText(row[index]?.text ?? row[index]).length), 0)
    return Math.max(8, Math.min(40, Math.max(safeText(header).length, longest)))
  })
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
  const baseline = Math.max(1, Math.min(420, Math.floor(tableWidth / (weights.length * 2))))
  const remaining = Math.max(0, tableWidth - baseline * weights.length)
  const widths = weights.map((weight) => baseline + Math.floor((remaining * weight) / total))
  widths[widths.length - 1] += tableWidth - widths.reduce((sum, width) => sum + width, 0)
  return widths
}

const normalizeTableShape = (headers, rows) => {
  const sourceRows = Array.isArray(rows) ? rows.map((row) => (Array.isArray(row) ? row : [row])) : []
  const columnCount = sourceRows.reduce(
    (maximum, row) => Math.max(maximum, row.length),
    Math.max(Array.isArray(headers) ? headers.length : 0, 1),
  )
  const safeHeaders = Array.from(
    { length: columnCount },
    (_, index) => safeText(headers?.[index]) || `字段${index + 1}`,
  )
  const normalizedRows = sourceRows.map((row) => Array.from({ length: columnCount }, (_, index) => row[index]))
  return { headers: safeHeaders, rows: normalizedRows }
}

// 按内容长度估算列宽需求，只用于选择布局，不缩小字号或截断单元格内容。
const tableColumnProfiles = (headers, rows) =>
  headers.map((header, index) => {
    const lengths = rows.reduce(
      (result, row) => {
        const length = cellValue(row[index]).text.length
        return { maximum: Math.max(result.maximum, length), total: result.total + length }
      },
      { maximum: safeText(header).length, total: 0 },
    )
    const maximum = lengths.maximum
    const average = rows.length ? lengths.total / rows.length : 0
    const desiredWidth = maximum <= 8 ? 820 : maximum <= 18 ? 1150 : maximum <= 36 ? 1550 : maximum <= 90 ? 2250 : 3200
    return { index, maximum, average, desiredWidth }
  })

const tableKeyIndex = (headers, excludedIndexes = []) => {
  const index = headers.findIndex(
    (header, columnIndex) => !excludedIndexes.includes(columnIndex) && TABLE_KEY_PATTERN.test(safeText(header).trim()),
  )
  if (index >= 0) return index
  const fallback = headers.findIndex((_, columnIndex) => !excludedIndexes.includes(columnIndex))
  return fallback >= 0 ? fallback : 0
}

const tableColumnGroups = (headers, rows, tableWidth, keyIndexOverride) => {
  const profiles = tableColumnProfiles(headers, rows)
  const desiredWidth = profiles.reduce((sum, profile) => sum + profile.desiredWidth, 0)
  if (desiredWidth <= tableWidth) return null

  const keyIndex = keyIndexOverride ?? tableKeyIndex(headers)
  const repeatedWidth = 900 + Math.min(1800, profiles[keyIndex]?.desiredWidth || 1200)
  const availableWidth = Math.max(2400, tableWidth - repeatedWidth)
  const remaining = profiles.filter((profile) => profile.index !== keyIndex)
  const groups = []
  let current = []
  let currentWidth = 0
  for (const profile of remaining) {
    const width = Math.min(profile.desiredWidth, availableWidth)
    if (current.length && currentWidth + width > availableWidth) {
      groups.push(current)
      current = []
      currentWidth = 0
    }
    current.push(profile.index)
    currentWidth += width
  }
  if (current.length) groups.push(current)
  return { keyIndex, groups: groups.length ? groups : [[]] }
}

const registerDirectTable = (headers, rows, options, columnWidths) => {
  const placeholder = `YAKIT-DIRECT-TABLE-${options.context.largeTables.length}-${Date.now()}`
  options.context.largeTables.push({ placeholder, headers, rows, options, columnWidths })
  const marker = paragraph(placeholder)
  marker.__yakitDirectTable = true
  return marker
}

const nativeTable = (headers, rows, options = {}) => {
  const safeHeaders = Array.isArray(headers) && headers.length ? headers.map(safeText) : ['内容']
  const columnCount = safeHeaders.length
  const tableWidth = options.tableWidth || PORTRAIT_TABLE_WIDTH
  const normalizedRows = (Array.isArray(rows) ? rows : []).map((row) => {
    const values = Array.isArray(row) ? row : [row]
    return Array.from({ length: columnCount }, (_, index) => cellValue(values[index]))
  })
  const columnWidths = columnWidthsFor(safeHeaders, normalizedRows, tableWidth)
  if (options.context && (options.forceDirect || normalizedRows.length * columnCount > DIRECT_OOXML_TABLE_CELLS)) {
    return registerDirectTable(safeHeaders, normalizedRows, { ...options, tableWidth }, columnWidths)
  }
  const tableRows = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: safeHeaders.map((header, index) =>
        normalCell(header, { header: true, width: { size: columnWidths[index], type: WidthType.DXA } }),
      ),
    }),
  ]

  normalizedRows.forEach((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      let rowSpan
      if (options.mergeFirstColumn && columnIndex === 0) {
        const previous = normalizedRows[rowIndex - 1]?.[0]?.text
        if (previous === value.text) return null
        let mergeEnd = rowIndex + 1
        while (mergeEnd < normalizedRows.length && normalizedRows[mergeEnd][0]?.text === value.text) mergeEnd += 1
        rowSpan = mergeEnd - rowIndex
      }
      return normalCell(value, { rowSpan, width: { size: columnWidths[columnIndex], type: WidthType.DXA } })
    })
    const rowText = row.map((value) => value.text).join('\n')
    tableRows.push(
      new TableRow({
        children: cells.filter(Boolean),
        cantSplit: rowText.length <= 500 && rowText.split('\n').length <= 10,
      }),
    )
  })

  if (!normalizedRows.length) {
    tableRows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: columnCount,
            children: [paragraph('暂无数据', { alignment: AlignmentType.CENTER })],
          }),
        ],
      }),
    )
  }

  return new Table({
    rows: tableRows,
    width: { size: tableWidth, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: TABLE_BORDERS,
  })
}

const adaptiveNativeTable = (headers, rows, options = {}) => {
  const shaped = normalizeTableShape(headers, rows)
  const profiles = tableColumnProfiles(shaped.headers, shaped.rows)
  const originalCellCount = shaped.rows.length * shaped.headers.length
  const detailIndexes = profiles
    .filter(
      (profile) =>
        (TABLE_DETAIL_PATTERN.test(shaped.headers[profile.index]) && (profile.maximum > 100 || profile.average > 60)) ||
        profile.maximum > 280,
    )
    .map((profile) => profile.index)
  const desiredTableWidth = profiles.reduce((sum, profile) => sum + profile.desiredWidth, 0)
  const needsDetailLayout =
    shaped.headers.length > 2 &&
    (desiredTableWidth > (options.tableWidth || PORTRAIT_TABLE_WIDTH) * 0.75 ||
      detailIndexes.some((index) => profiles[index].maximum > 180))

  // 漏洞类长文本优先保留紧凑汇总，再按原记录顺序输出完整字段值，避免纵向页内横向挤压。
  if (options.preferDetails && !options.mergeFirstColumn && detailIndexes.length && needsDetailLayout) {
    const summaryIndexes = profiles.map(({ index }) => index).filter((index) => !detailIndexes.includes(index))
    const blocks = []
    if (summaryIndexes.length) {
      blocks.push(
        ...adaptiveNativeTable(
          [TABLE_RECORD_HEADER, ...summaryIndexes.map((index) => shaped.headers[index])],
          shaped.rows.map((row, rowIndex) => [String(rowIndex + 1), ...summaryIndexes.map((index) => row[index])]),
          { ...options, preferDetails: false, recordNumberIndex: 0 },
        ),
      )
    }
    blocks.push(titleParagraph('记录明细', 4))
    const detailRows = shaped.rows.flatMap((row, rowIndex) =>
      shaped.headers.map((header, index) => [String(rowIndex + 1), header, row[index]]),
    )
    blocks.push(
      nativeTable([TABLE_RECORD_HEADER, '字段', '内容'], detailRows, {
        context: options.context,
        mergeFirstColumn: true,
        tableWidth: options.tableWidth,
      }),
    )
    return blocks
  }

  const recordNumberIndex = Number.isInteger(options.recordNumberIndex) ? options.recordNumberIndex : -1
  const groupingKeyIndex = options.mergeFirstColumn
    ? 0
    : tableKeyIndex(shaped.headers, recordNumberIndex >= 0 ? [recordNumberIndex] : [])
  const grouping = tableColumnGroups(
    shaped.headers,
    shaped.rows,
    options.tableWidth || PORTRAIT_TABLE_WIDTH,
    groupingKeyIndex,
  )
  if (!grouping) return [nativeTable(shaped.headers, shaped.rows, options)]

  // 每个字段组重复稳定的记录编号和关键标识；合并表仍把业务主键放在首列以保留纵向合并语义。
  return grouping.groups.flatMap((indexes, groupIndex) => {
    const dataIndexes = indexes.filter((index) => index !== grouping.keyIndex && index !== recordNumberIndex)
    const generatedRecordHeader = shaped.headers.includes(TABLE_RECORD_HEADER) ? '导出记录编号' : TABLE_RECORD_HEADER
    const groupedHeaders = options.mergeFirstColumn
      ? [shaped.headers[grouping.keyIndex], generatedRecordHeader, ...dataIndexes.map((index) => shaped.headers[index])]
      : recordNumberIndex >= 0
        ? [
            shaped.headers[recordNumberIndex],
            shaped.headers[grouping.keyIndex],
            ...dataIndexes.map((index) => shaped.headers[index]),
          ]
        : [
            generatedRecordHeader,
            shaped.headers[grouping.keyIndex],
            ...dataIndexes.map((index) => shaped.headers[index]),
          ]
    const groupedRows = shaped.rows.map((row, rowIndex) =>
      options.mergeFirstColumn
        ? [row[grouping.keyIndex], String(rowIndex + 1), ...dataIndexes.map((index) => row[index])]
        : recordNumberIndex >= 0
          ? [row[recordNumberIndex], row[grouping.keyIndex], ...dataIndexes.map((index) => row[index])]
          : [String(rowIndex + 1), row[grouping.keyIndex], ...dataIndexes.map((index) => row[index])],
    )
    return [
      paragraph(`字段组 ${groupIndex + 1}/${grouping.groups.length}`, {
        bold: true,
        color: COLORS.secondary,
        before: groupIndex ? 120 : 40,
        after: 40,
        keepNext: true,
      }),
      nativeTable(groupedHeaders, groupedRows, {
        ...options,
        forceDirect: originalCellCount > DIRECT_OOXML_TABLE_CELLS,
      }),
    ]
  })
}

const orderedFields = (record) =>
  Object.entries(record && typeof record === 'object' ? record : {})
    .filter(([, value]) => value && typeof value === 'object')
    .sort((left, right) => Number(left[1].sort || 0) - Number(right[1].sort || 0))

const structuredRows = (content, merge = false) => {
  const source = Array.isArray(content?.data) ? content.data : []
  // 汇总所有记录的字段并按字段名取值，避免后续记录新增或缺失字段时丢失内容、错列。
  const fieldOrder = new Map()
  source.forEach((record, recordIndex) => {
    orderedFields(record).forEach(([name, field], fieldIndex) => {
      if (!fieldOrder.has(name)) fieldOrder.set(name, [Number(field?.sort || 0), recordIndex, fieldIndex])
    })
  })
  const headers = Array.from(fieldOrder)
    .sort((left, right) => left[1][0] - right[1][0] || left[1][1] - right[1][1] || left[1][2] - right[1][2])
    .map(([name]) => name)
  let rows = source.map((record) =>
    headers.map((name) => ({ text: safeText(record?.[name]?.value), color: record?.[name]?.color })),
  )
  if (merge) {
    const grouped = new Map()
    rows.forEach((row) => {
      const key = row[0]?.text || ''
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(row)
    })
    rows = Array.from(grouped.values()).flat()
  }
  return { headers, rows }
}

const imageType = (data) => {
  if (data?.[0] === 0xff && data?.[1] === 0xd8) return 'jpg'
  if (data?.[0] === 0x47 && data?.[1] === 0x49 && data?.[2] === 0x46) return 'gif'
  if (data?.[0] === 0x42 && data?.[1] === 0x4d) return 'bmp'
  return 'png'
}

const imageRun = (asset, inline = false) => {
  const sourceWidth = Math.max(1, Number(asset.width) || 900)
  const sourceHeight = Math.max(1, Number(asset.height) || 500)
  const maxWidth = inline ? 180 : 620
  const maxHeight = inline ? 80 : 720
  const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight)
  return new ImageRun({
    type: imageType(asset.data),
    data: asset.data,
    transformation: {
      width: Math.max(1, Math.round(sourceWidth * scale)),
      height: Math.max(1, Math.round(sourceHeight * scale)),
    },
  })
}

const loadAsset = async (context, request, label) => {
  context.assetCount += 1
  context.onProgress?.({ stage: 'assets', completed: context.assetCount })
  if (typeof context.renderAsset !== 'function') {
    const message = `${label}缺少资源渲染器`
    context.warn(message)
    return { error: message }
  }
  try {
    const asset = await context.renderAsset(request)
    if (!asset || !Buffer.isBuffer(asset.data) || !asset.data.length) throw new Error('返回了空图片')
    return { asset }
  } catch (error) {
    const message = `${label}生成失败：${error?.message || error}`
    context.warn(message)
    return { error: message }
  }
}

const assetParagraph = async (context, request, label, inline = false) => {
  const result = await loadAsset(context, request, label)
  if (result.asset) {
    return new Paragraph({
      children: [imageRun(result.asset, inline)],
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 160 },
    })
  }
  return warningParagraph(result.error)
}

const inlineTokens = async (tokens, context, inherited = {}) => {
  const children = []
  const htmlStyles = []
  for (const token of tokens || []) {
    if (token.type === 'html') {
      const raw = token.raw || token.text || ''
      if (/^<\/(span|strong|b|em|i)>/i.test(raw)) {
        htmlStyles.pop()
      } else if (/^<(span|strong|b|em|i)\b/i.test(raw)) {
        const htmlStyle = {}
        const color = raw.match(/color\s*:\s*#?([0-9a-f]{6})/i)?.[1]
        if (color) htmlStyle.color = color.toUpperCase()
        if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(raw) || /^<(strong|b)\b/i.test(raw)) htmlStyle.bold = true
        if (/font-style\s*:\s*italic/i.test(raw) || /^<(em|i)\b/i.test(raw)) htmlStyle.italics = true
        if (/text-decoration\s*:\s*line-through/i.test(raw)) htmlStyle.strike = true
        htmlStyles.push(htmlStyle)
      } else {
        const value = stripHtml(raw)
        if (value) children.push(textRun(value, { ...inherited, ...htmlStyles.at(-1) }))
      }
      continue
    }
    const style = { ...inherited, ...htmlStyles.at(-1) }
    if (token.type === 'strong') style.bold = true
    if (token.type === 'em') style.italics = true
    if (token.type === 'del') style.strike = true
    if (['strong', 'em', 'del'].includes(token.type)) {
      children.push(...(await inlineTokens(token.tokens, context, style)))
      continue
    }
    if (token.type === 'codespan') {
      children.push(textRun(token.text, { ...style, code: true }))
      continue
    }
    if (token.type === 'br') {
      children.push(textRun('', { break: 1 }))
      continue
    }
    if (token.type === 'link') {
      const linkChildren = await inlineTokens(token.tokens, context, { ...style, color: '1264A3' })
      if (/^(https?:|mailto:)/i.test(token.href || '')) {
        children.push(new ExternalHyperlink({ children: linkChildren, link: token.href }))
      } else {
        children.push(...linkChildren)
      }
      continue
    }
    if (token.type === 'image') {
      const result = await loadAsset(context, { kind: 'image', source: token.href }, `图片 ${token.text || token.href}`)
      if (result.asset) children.push(imageRun(result.asset, true))
      else children.push(textRun(`[${result.error}]`, { color: '8A4B08' }))
      continue
    }
    const value = decodeHtmlEntities(token.text ?? token.raw ?? '')
    const parts = value.split(/(\$[^$\n]+\$)/g)
    for (const part of parts) {
      if (/^\$[^$\n]+\$$/.test(part)) {
        try {
          const asset = await context.renderAsset?.({ kind: 'math', source: part.slice(1, -1), display: false })
          if (!asset || !Buffer.isBuffer(asset.data)) throw new Error('未返回图片')
          children.push(imageRun(asset, true))
        } catch (error) {
          context.warn(`行内公式生成失败：${error?.message || error}`)
          children.push(textRun(part, { ...style, code: true }))
        }
      } else if (part) {
        const lines = part.split('\n')
        lines.forEach((line, index) => {
          if (index > 0) children.push(textRun('', { break: 1 }))
          if (line) children.push(textRun(line, style))
        })
      }
    }
  }
  return children
}

const markdownTableBlock = async (token, context, columnIndexes, grouping) => {
  const tableWidth = context.tableWidth || PORTRAIT_TABLE_WIDTH
  const plainCell = (text) => ({ text, tokens: [{ type: 'text', text }], align: 'left' })
  const headers = grouping
    ? [
        plainCell(grouping.recordHeader),
        token.header[grouping.keyIndex],
        ...columnIndexes.map((index) => token.header[index]),
      ]
    : columnIndexes.map((index) => token.header[index])
  const sourceRows = grouping
    ? token.rows.map((row, rowIndex) => [
        plainCell(String(rowIndex + 1)),
        row[grouping.keyIndex],
        ...columnIndexes.map((index) => row[index]),
      ])
    : token.rows.map((row) => columnIndexes.map((index) => row[index]))
  const tableRows = sourceRows.map((row) => row.map((cell) => ({ text: cell?.text })))
  const columnWidths = columnWidthsFor(
    headers.map((cell) => cell?.text),
    tableRows,
    tableWidth,
  )
  const buildCell = async (cell, index, header = false) => {
    const alignment =
      cell.align === 'center' ? AlignmentType.CENTER : cell.align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT
    return normalCell('', {
      header,
      width: { size: columnWidths[index], type: WidthType.DXA },
      children: [
        new Paragraph({
          children: await inlineTokens(cell.tokens, context),
          alignment,
          spacing: { before: 0, after: 0, line: 260 },
        }),
      ],
    })
  }
  const rows = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: await Promise.all(headers.map((cell, index) => buildCell(cell || plainCell(''), index, true))),
    }),
  ]
  for (const row of sourceRows) {
    const rowText = row.map((cell) => cell?.text || '').join('\n')
    rows.push(
      new TableRow({
        children: await Promise.all(row.map((cell, index) => buildCell(cell || plainCell(''), index))),
        cantSplit: rowText.length <= 500 && rowText.split('\n').length <= 10,
      }),
    )
  }
  return new Table({
    rows,
    width: { size: tableWidth, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: TABLE_BORDERS,
  })
}

const markdownTable = async (token, context) => {
  const allIndexes = token.header.map((_, index) => index)
  const plainRows = token.rows.map((row) => row.map((cell) => ({ text: cell.text })))
  const headerTexts = token.header.map((cell) => cell.text)
  const keyIndex = tableKeyIndex(headerTexts)
  const grouping = tableColumnGroups(headerTexts, plainRows, context.tableWidth || PORTRAIT_TABLE_WIDTH, keyIndex)
  if (!grouping) return [await markdownTableBlock(token, context, allIndexes)]
  grouping.recordHeader = headerTexts.includes(TABLE_RECORD_HEADER) ? '导出记录编号' : TABLE_RECORD_HEADER

  const blocks = []
  for (let index = 0; index < grouping.groups.length; index += 1) {
    blocks.push(
      paragraph(`字段组 ${index + 1}/${grouping.groups.length}`, {
        bold: true,
        color: COLORS.secondary,
        before: index ? 120 : 40,
        after: 40,
        keepNext: true,
      }),
    )
    blocks.push(await markdownTableBlock(token, context, grouping.groups[index], grouping))
  }
  return blocks
}

const markdownBlocks = async (source, context, listDepth = 0) => {
  // Markdown 先解析为块级 token，再递归转换行内样式；不把外部 HTML 直接写入 DOCX。
  const blocks = []
  let tokens
  try {
    tokens = marked.lexer(safeText(source), { gfm: true, breaks: true })
  } catch (error) {
    context.warn(`Markdown 解析失败：${error?.message || error}`)
    return [codeParagraph(source)]
  }
  for (const token of tokens) {
    if (token.type === 'space') continue
    if (token.type === 'heading') {
      blocks.push(
        new Paragraph({
          children: await inlineTokens(token.tokens, context),
          heading: [
            HeadingLevel.HEADING_1,
            HeadingLevel.HEADING_2,
            HeadingLevel.HEADING_3,
            HeadingLevel.HEADING_4,
            HeadingLevel.HEADING_5,
            HeadingLevel.HEADING_6,
          ][token.depth - 1],
          spacing: { before: 180, after: 100 },
          keepNext: true,
        }),
      )
      continue
    }
    if (token.type === 'paragraph' || token.type === 'text') {
      const displayMath = token.text?.match(/^\$\$([\s\S]+)\$\$$/)
      if (displayMath) {
        blocks.push(await assetParagraph(context, { kind: 'math', source: displayMath[1], display: true }, '数学公式'))
      } else if (token.tokens?.length === 1 && token.tokens[0].type === 'image') {
        const image = token.tokens[0]
        blocks.push(
          await assetParagraph(context, { kind: 'image', source: image.href }, `图片 ${image.text || image.href}`),
        )
      } else {
        blocks.push(
          new Paragraph({
            children: await inlineTokens(token.tokens || [{ type: 'text', text: token.text }], context),
            spacing: { before: 60, after: 100, line: 320 },
          }),
        )
      }
      continue
    }
    if (token.type === 'code') {
      if ((token.lang || '').toLowerCase() === 'mermaid') {
        blocks.push(await assetParagraph(context, { kind: 'mermaid', source: token.text }, 'Mermaid 图'))
      } else if (['math', 'latex', 'tex'].includes((token.lang || '').toLowerCase())) {
        blocks.push(await assetParagraph(context, { kind: 'math', source: token.text, display: true }, '数学公式'))
      } else {
        if (token.lang) blocks.push(paragraph(token.lang, { color: COLORS.secondary, before: 80, after: 0 }))
        blocks.push(codeParagraph(token.text))
      }
      continue
    }
    if (token.type === 'blockquote') {
      const content = await markdownBlocks(token.text, context, listDepth)
      content.forEach((block) => blocks.push(block))
      continue
    }
    if (token.type === 'list') {
      for (let index = 0; index < token.items.length; index += 1) {
        const item = token.items[index]
        const task = item.task ? `${item.checked ? '☒' : '☐'} ` : ''
        const prefix = token.ordered ? `${(Number(token.start) || 1) + index}. ${task}` : task
        const firstToken = item.tokens?.[0]
        const firstInline = firstToken?.tokens || [{ type: 'text', text: firstToken?.text || item.text }]
        blocks.push(
          new Paragraph({
            children: [textRun(prefix), ...(await inlineTokens(firstInline, context))],
            bullet: token.ordered ? undefined : { level: Math.min(8, listDepth) },
            indent: token.ordered ? { left: 420 + listDepth * 360, hanging: 260 } : undefined,
            spacing: { before: 20, after: 40, line: 300 },
          }),
        )
        const nested = (item.tokens || []).filter(
          (nestedToken) => nestedToken !== firstToken && nestedToken.type !== 'space',
        )
        for (const nestedToken of nested) {
          if (nestedToken.type === 'paragraph' || nestedToken.type === 'text') {
            blocks.push(
              new Paragraph({
                children: await inlineTokens(
                  nestedToken.tokens || [{ type: 'text', text: nestedToken.text || nestedToken.raw }],
                  context,
                ),
                indent: { left: 780 + listDepth * 360 },
                spacing: { before: 20, after: 40, line: 300 },
              }),
            )
          } else {
            blocks.push(...(await markdownBlocks(nestedToken.raw, context, listDepth + 1)))
          }
        }
      }
      continue
    }
    if (token.type === 'table') {
      blocks.push(...(await markdownTable(token, context)))
      continue
    }
    if (token.type === 'hr') {
      blocks.push(
        paragraph('', {
          border: { bottom: { color: COLORS.border, size: 6, style: BorderStyle.SINGLE } },
          before: 80,
          after: 100,
        }),
      )
      continue
    }
    if (token.type === 'html') {
      blocks.push(paragraph(stripHtml(token.raw)))
      continue
    }
    blocks.push(paragraph(stripHtml(token.text || token.raw || '')))
  }
  return blocks
}

const foldDetails = async (data, context) => {
  const blocks = []
  for (const [name, field] of orderedFields(data)) {
    const value = field?.value
    if (field?.fold) {
      blocks.push(titleParagraph(value || name, 4))
      continue
    }
    blocks.push(paragraph(`${name}：`, { bold: true, after: 20 }))
    if (field?.type === 'code') blocks.push(codeParagraph(value || '-'))
    else blocks.push(...(await markdownBlocks(value || '-', context)))
  }
  return blocks
}

const chartSummary = (content, context) => {
  if (!content || typeof content !== 'object') return null
  let rows = []
  if (Array.isArray(content.data)) {
    rows = content.data
      .map((item) => {
        if (!item || typeof item !== 'object') return null
        if (Array.isArray(item.data)) {
          return [
            item.key_verbose || item.key || item.name || '',
            item.data.map((entry) => `${entry.key}:${entry.value}`).join(', '),
          ]
        }
        return [item.key_verbose || item.key || item.name || '', item.value ?? item.realValue ?? '']
      })
      .filter(Boolean)
  } else if (Array.isArray(content.name) && Array.isArray(content.value)) {
    rows = content.name.map((name, index) => [name, content.value[index]?.value ?? content.value[index]])
  }
  return rows.length ? nativeTable(['项目', '数值'], rows, { context, tableWidth: context.tableWidth }) : null
}

const chartTitleText = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '')

const chartImageTitles = (content) => {
  // 与导出图片的标题来源保持一致；环图的业务标题位于 graphic，不能误用中心统计文字。
  switch (content?.type) {
    case 'e-chart': {
      const titles = content.option?.title
      return (Array.isArray(titles) ? titles : [titles])
        .filter((title) => title?.show !== false)
        .map((title) => chartTitleText(title?.text))
    }
    case 'bar-graph':
    case 'general':
      return [chartTitleText(content.title || content.name_verbose || content.name)]
    case 'pie-graph':
      return [chartTitleText(content.title)]
    case 'multi-pie':
    case 'year-cve':
      return [chartTitleText(content.name_verbose || content.name)]
    case 'nightingle-rose':
      return [chartTitleText(content.name_verbose || content.name || content.title)]
    default:
      return []
  }
}

const chartBlocks = async (item, content, context) => {
  // 图表图片负责视觉还原，后附的原生表格保留可检索、可复制的数据内容。
  // e-chart.name 是 bar-graph 等内部标识，不能回退为面向用户的标题。
  const title = [content?.title, content?.name_verbose, content?.type === 'e-chart' ? '' : content?.name]
    .map(chartTitleText)
    .find(Boolean)
  const blocks = []
  const result = await loadAsset(
    context,
    { kind: 'chart', item },
    `图表 ${title || chartTitleText(content?.name) || item.type}`,
  )
  // 图片已展示的标题不再重复生成；生成失败时保留业务标题便于定位。
  if (title && (!result.asset || !chartImageTitles(content).includes(title))) blocks.push(titleParagraph(title, 3))
  if (result.asset) {
    blocks.push(
      new Paragraph({
        children: [imageRun(result.asset)],
        alignment: AlignmentType.CENTER,
        spacing: { before: 100, after: 160 },
      }),
    )
  } else {
    blocks.push(warningParagraph(result.error), codeParagraph(item.content))
  }
  const summary = chartSummary(content, context)
  if (summary) blocks.push(summary)
  return blocks
}

const renderRawItem = async (item, context) => {
  let content
  try {
    content = parseJson(item.content)
  } catch (error) {
    context.warn(`raw 内容解析失败：${error?.message || error}`)
    return [warningParagraph('raw 内容无法解析，已保留原文'), codeParagraph(item.content)]
  }
  if (!content || typeof content !== 'object') {
    context.warn('raw 内容不是对象')
    return [warningParagraph('raw 内容格式异常，已保留原文'), codeParagraph(item.content)]
  }
  // raw 内部类型与页面报告组件一一对应；未知类型保留原始数据并给出降级提示。
  switch (content.type) {
    case 'report-cover':
      // 在线报告将封面配置作为隐藏元数据，Word 正文同步跳过，避免额外生成风险等级章节。
      return []
    case 'fix-list':
      return foldDetails(content.data, context)
    case 'fix-array-list': {
      const blocks = [
        titleParagraph(
          `${content.title || '修复建议'}（共${Array.isArray(content.data) ? content.data.length : 0}个）`,
          3,
        ),
      ]
      for (const detail of Array.isArray(content.data) ? content.data : [])
        blocks.push(...(await foldDetails(detail, context)))
      return blocks
    }
    case 'info-risk-list':
    case 'risk-list':
    case 'potential-risks-list': {
      const { headers, rows } = structuredRows(content)
      return adaptiveNativeTable(headers, rows, { context, tableWidth: context.tableWidth, preferDetails: true })
    }
    case 'search-json-table': {
      const { headers, rows } = structuredRows(content, true)
      return adaptiveNativeTable(headers, rows, {
        context,
        mergeFirstColumn: true,
        tableWidth: context.tableWidth,
      })
    }
    case 'card': {
      const title = content.name_verbose || content.name || '统计卡片'
      const data = Array.isArray(content.data) ? content.data : []
      return [
        titleParagraph(title, 3),
        nativeTable(
          ['项目', '数值'],
          data.map((entry) => [entry.key_verbose || entry.key || '', entry.value]),
          { context, tableWidth: context.tableWidth },
        ),
      ]
    }
    case 'bar-graph':
    case 'pie-graph':
    case 'multi-pie':
    case 'nightingle-rose':
    case 'general':
    case 'e-chart':
    case 'year-cve':
      return chartBlocks(item, content, context)
    default:
      context.warn(`不支持的 raw 类型：${content.type || '无类型'}`)
      return [
        warningParagraph(`不支持的 raw 类型：${content.type || '无类型'}，已保留原始数据`),
        codeParagraph(item.content),
      ]
  }
}

const renderItem = async (item, context) => {
  if (!item || typeof item !== 'object') {
    context.warn('报告项不是对象')
    return [warningParagraph('报告项格式异常，已保留原始数据'), codeParagraph(item)]
  }
  // 顶层只处理正式报告协议中的类型，解析失败时保留可审计的原文而不是静默丢弃。
  switch (item.type) {
    case 'markdown':
      return markdownBlocks(item.content, context)
    case 'json-table': {
      try {
        const content = parseJson(item.content)
        return adaptiveNativeTable(content.header, content.data, {
          context,
          tableWidth: context.tableWidth,
          preferDetails: true,
        })
      } catch (error) {
        context.warn(`json-table 解析失败：${error?.message || error}`)
        return [warningParagraph('表格数据无法解析，已保留原文'), codeParagraph(item.content)]
      }
    }
    case 'pie-graph':
    case 'bar-graph': {
      let content
      try {
        content = parseJson(item.content)
      } catch (_) {
        content = null
      }
      return chartBlocks(item, { data: content }, context)
    }
    case 'raw':
      return renderRawItem(item, context)
    default:
      context.warn(`不支持的报告项类型：${item.type || '无类型'}`)
      return [
        warningParagraph(`不支持的报告项类型：${item.type || '无类型'}，已保留原始数据`),
        codeParagraph(item.content),
      ]
  }
}

const isTableBlock = (block) => block instanceof Table || block?.__yakitDirectTable === true

const appendBlocks = (children, blocks) => {
  for (const block of blocks) {
    if (isTableBlock(children.at(-1)) && isTableBlock(block)) {
      children.push(paragraph('', { before: 0, after: 0, line: 240 }))
    }
    children.push(block)
  }
}

const xmlEscape = (value) =>
  Array.from(safeText(value))
    .map((character) => {
      const codePoint = character.codePointAt(0)
      return codePoint === 0x09 ||
        codePoint === 0x0a ||
        codePoint === 0x0d ||
        (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
        (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
        (codePoint >= 0x10000 && codePoint <= 0x10ffff)
        ? character
        : '�'
    })
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const directTextXml = (value, color) => {
  const lines = safeText(value).split('\n')
  return (
    lines
      .map((line, index) => `${index ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEscape(line || ' ')}</w:t>`)
      .join('')
      .replace(
        /^/,
        `<w:r><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}"/>${
          color ? `<w:color w:val="${color}"/>` : ''
        }</w:rPr>`,
      ) + '</w:r>'
  )
}

const directCellXml = (value, width, options = {}) => {
  const cell = cellValue(value)
  // ECMA-376 要求 tcW、vMerge、shd、vAlign 按此顺序出现，缺省项不输出。
  const properties = [
    `<w:tcW w:w="${width}" w:type="dxa"/>`,
    options.merge ? `<w:vMerge${options.merge === 'restart' ? ' w:val="restart"' : ''}/>` : '',
    options.header ? `<w:shd w:val="clear" w:fill="${COLORS.header}"/>` : '',
    '<w:vAlign w:val="center"/>',
  ].join('')
  return `<w:tc><w:tcPr>${properties}</w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="260"/></w:pPr>${directTextXml(
    options.merge === 'continue' ? '' : cell.text,
    cell.color,
  )}</w:p></w:tc>`
}

const directTableXml = ({ headers, rows, options, columnWidths }) => {
  const border = (name) => `<w:${name} w:val="single" w:sz="4" w:color="${COLORS.border}"/>`
  const grid = columnWidths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')
  const header = headers.map((value, index) => directCellXml(value, columnWidths[index], { header: true })).join('')
  const body = []
  let mergeEnd = -1
  rows.forEach((row, rowIndex) => {
    let firstMerge
    if (options.mergeFirstColumn) {
      if (rowIndex <= mergeEnd) {
        firstMerge = 'continue'
      } else {
        let next = rowIndex + 1
        while (next < rows.length && rows[next][0]?.text === row[0]?.text) next += 1
        const count = next - rowIndex
        if (count > 1) {
          firstMerge = 'restart'
          mergeEnd = rowIndex + count - 1
        }
      }
    }
    const rowText = row.map((value) => value.text).join('\n')
    const rowProperties =
      rowText.length <= 500 && rowText.split('\n').length <= 10 ? '<w:trPr><w:cantSplit/></w:trPr>' : ''
    body.push(
      `<w:tr>${rowProperties}${row
        .map((value, columnIndex) =>
          directCellXml(value, columnWidths[columnIndex], {
            merge: columnIndex === 0 ? firstMerge : undefined,
          }),
        )
        .join('')}</w:tr>`,
    )
  })
  return `<w:tbl><w:tblPr><w:tblW w:w="${
    options.tableWidth
  }" w:type="dxa"/><w:tblBorders>${border('top')}${border('left')}${border('bottom')}${border('right')}${border(
    'insideH',
  )}${border(
    'insideV',
  )}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${header}</w:tr>${body.join(
    '',
  )}</w:tbl>`
}

const injectDirectTables = (buffer, tables) => {
  // 仅替换本次生成的随机占位段落；XML 文本在注入前统一转义，避免破坏文档结构。
  if (!tables.length) return buffer
  const zip = new AdmZip(buffer)
  const entry = zip.getEntry('word/document.xml')
  if (!entry) throw new Error('DOCX 缺少 word/document.xml')
  let documentXml = entry.getData().toString('utf8')
  for (const table of tables) {
    const marker = xmlEscape(table.placeholder)
    const paragraphPattern = new RegExp(
      `<w:p(?:\\s[^>]*)?>(?:(?!<\\/w:p>)[\\s\\S])*?${marker}(?:(?!<\\/w:p>)[\\s\\S])*?<\\/w:p>`,
    )
    if (!paragraphPattern.test(documentXml)) throw new Error(`DOCX 大表格占位符丢失：${table.placeholder}`)
    documentXml = documentXml.replace(paragraphPattern, () => directTableXml(table))
  }
  zip.updateFile('word/document.xml', Buffer.from(documentXml, 'utf8'))
  return zip.toBuffer()
}

const buildReportDocument = async (report, options = {}) => {
  // JsonRaw 是正式导出的唯一内容源；纵向 A4 内通过表格分组和详情布局承载全部数据。
  options.onProgress?.({ stage: 'parsing' })
  const warnings = []
  const context = {
    renderAsset: options.renderAsset,
    onProgress: options.onProgress,
    assetCount: 0,
    largeTables: [],
    warn: (message) => {
      if (!warnings.includes(message)) warnings.push(message)
    },
  }
  let items
  try {
    items = parseJson(report?.JsonRaw)
    if (!Array.isArray(items)) throw new Error('JsonRaw 不是数组')
  } catch (error) {
    throw new Error(`报告数据无法解析：${error?.message || error}`)
  }
  context.tableWidth = PORTRAIT_TABLE_WIDTH

  const children = [
    new Paragraph({
      children: [textRun(report?.Title || '报告', { size: 40, bold: true })],
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { before: 400, after: 300 },
    }),
    paragraph(`来源：${report?.From || '-'}    发起人：${report?.Owner || '-'}`, {
      alignment: AlignmentType.CENTER,
      color: COLORS.secondary,
    }),
  ]

  for (let index = 0; index < items.length; index += 1) {
    try {
      const rendered = await renderItem(items[index], context)
      appendBlocks(children, rendered)
    } catch (error) {
      const message = `第 ${index + 1} 个报告项转换失败：${error?.message || error}`
      context.warn(message)
      children.push(warningParagraph(message), codeParagraph(items[index]))
    }
    options.onProgress?.({ stage: 'document', completed: index + 1, total: items.length })
  }

  if (warnings.length) {
    children.push(titleParagraph('导出警告', 2))
    warnings.forEach((warning) => children.push(warningParagraph(warning)))
  }

  const document = new Document({
    title: report?.Title || '报告',
    subject: 'Yakit 报告',
    creator: 'Yakit',
    description: '由 Yakit 原生 DOCX 导出生成',
    styles: {
      default: {
        document: { run: { font: FONT, size: 21, color: COLORS.text }, paragraph: { spacing: { line: 320 } } },
        title: { run: { font: FONT, size: 40, bold: true, color: COLORS.text } },
        heading1: { run: { font: FONT, size: 32, bold: true, color: COLORS.text } },
        heading2: { run: { font: FONT, size: 28, bold: true, color: COLORS.text } },
        heading3: { run: { font: FONT, size: 25, bold: true, color: COLORS.text } },
        heading4: { run: { font: FONT, size: 23, bold: true, color: COLORS.text } },
        heading5: { run: { font: FONT, size: 22, bold: true, color: COLORS.text } },
        heading6: { run: { font: FONT, size: 21, bold: true, color: COLORS.text } },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              // 所有报告统一使用 A4 纵向，宽表在内容层完成分组，不改变整份文档的阅读方向。
              width: 11906,
              height: 16838,
              orientation: PageOrientation.PORTRAIT,
            },
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134, header: 567, footer: 567 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  textRun('第 ', { color: COLORS.secondary }),
                  new TextRun({ children: [PageNumber.CURRENT], font: FONT, color: COLORS.secondary }),
                  textRun(' 页', { color: COLORS.secondary }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  })

  options.onProgress?.({ stage: 'packing', completed: items.length, total: items.length })
  const packed = await Packer.toBuffer(document)
  const buffer = injectDirectTables(packed, context.largeTables)
  return { buffer, warnings }
}

module.exports = { buildReportDocument }
