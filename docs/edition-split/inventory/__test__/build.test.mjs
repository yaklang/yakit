import { readFileSync } from 'node:fs'
import { JSDOM, VirtualConsole } from 'jsdom'
import { describe, expect, it, onTestFinished } from 'vitest'
import { buildInventory } from '../build.mjs'

const input = readFileSync(new URL('../pages.json', import.meta.url), 'utf8')
const inventory = () => JSON.parse(input)
const { html } = buildInventory(inventory())

function pendingView(data, edition = 'yakitEE') {
  const { directViews, reconciliation } = data.implementationAudit
  const row = directViews.find((x) => x.identifier === 'CeApiKeysListModal')
  const cell = row.editions[edition]
  const { merged } = reconciliation
  merged.directViewCells[cell.status]--
  merged.directViewCells.待核实++
  merged.pendingDirectViewCells++
  cell.status = '待核实'
  cell.gap = '需核对企业账号权限'
  const item = {
    identifier: row.identifier,
    component: row.component,
    editions: [edition],
    topic: '权限复验',
    category: '账号权限',
    missing: [cell.gap],
    nextStep: '复查打开条件',
  }
  reconciliation.unresolved.push(item)
  return item
}

describe('清单生成校验', () => {
  it('拒绝缺少组件的路由', () => {
    const data = inventory()
    delete data.routes.find((x) => x.route === 'DNSLog').component
    expect(() => buildInventory(data)).toThrow(/DNSLog.*component/)
  })

  it.each([undefined, null, '  ', 123])('拒绝直接视图的无效组件 %j', (value) => {
    const data = inventory()
    data.implementationAudit.directViews[0].component = value
    expect(() => buildInventory(data)).toThrow(/component/)
  })

  it.each(['route', 'path'])('拒绝路由缺少 %s', (field) => {
    const data = inventory()
    delete data.routes[0][field]
    expect(() => buildInventory(data)).toThrow('缺少有效的 ' + field)
  })

  it('直接视图必须有独立标识', () => {
    const data = inventory()
    delete data.implementationAudit.directViews[0].identifier
    expect(() => buildInventory(data)).toThrow(/缺少有效的 identifier/)
  })

  it('原盘点保留行号，当前引用即使行号存在也要改用路径', () => {
    const data = inventory()
    const cell = data.routes[1].editions.yakit
    const file = 'app/renderer/src/main/src/editions/yakit/index.ts'
    cell.original = { sources: [file + '#L999999'] }
    cell.sources = [file]
    expect(() => buildInventory(data)).not.toThrow()
    cell.sources = [file + '#L1']
    expect(() => buildInventory(data)).toThrow(file + '#L1')
  })

  it('校验路径形式的源码文件是否存在', () => {
    const data = inventory()
    data.routes[0].paths[0].sources = ['app/nonexistent-inventory-source.ts']
    expect(() => buildInventory(data)).toThrow('nonexistent-inventory-source.ts')
  })

  it.each([{ keywords: undefined }, { keywords: [] }, { keywords: ['  '] }, { keywords: [123] }])(
    '拒绝无效的路由源码关键字 $keywords',
    ({ keywords }) => {
      const data = inventory()
      data.routes[0].source = { file: 'app/renderer/src/main/src/routes/newRoute.tsx', keywords }
      expect(() => buildInventory(data)).toThrow(/newRoute\.tsx.*源码关键字/)
    },
  )

  it('拒绝把单个路径当作引用数组', () => {
    const data = inventory()
    data.routes[0].paths[0].sources = 'app/renderer/src/main/src/routes/newRoute.tsx'
    expect(() => buildInventory(data)).toThrow('sources 必须是源码引用数组')
  })

  it('争议记录的每个关键字都必须能在对应源码中找到', () => {
    const data = inventory()
    data.implementationAudit.reconciliation.disputes[0].evidence = [
      { file: 'app/renderer/src/main/src/routes/newRoute.tsx', keywords: ['RouteToPage', 'YakitRoute.RemovedView'] },
    ]
    expect(() => buildInventory(data)).toThrow(/newRoute\.tsx.*YakitRoute\.RemovedView/)
  })

  it('拒绝同一版本格的重复拆版规则', () => {
    const data = inventory()
    data.splitReview.push(data.splitReview[0])
    expect(() => buildInventory(data)).toThrow(/拆版对照版本无效或重复/)
  })

  it('同一路由有多个实现时，拆版规则不能省略组件', () => {
    const data = inventory()
    data.splitReview.push({ targets: ['NewHome'], editions: ['yakit'] })
    expect(() => buildInventory(data)).toThrow(/无法唯一定位拆版对照项 NewHome/)
  })

  it('待核实格必须有对应记录', () => {
    const data = inventory()
    pendingView(data)
    data.implementationAudit.reconciliation.unresolved.pop()
    expect(() => buildInventory(data)).toThrow(/CeApiKeysListModal.*yakitEE/)
  })

  it('已判定的版本格不能出现在待核实列表', () => {
    const data = inventory()
    pendingView(data).editions.push('irifyEE')
    expect(() => buildInventory(data)).toThrow(/CeApiKeysListModal.*irifyEE.*待核实/)
  })

  it('待核实项必须且只能匹配一个实现', () => {
    const data = inventory()
    const item = pendingView(data)
    const views = data.implementationAudit.directViews
    views.push(views.find((x) => x.identifier === item.identifier))
    expect(() => buildInventory(data)).toThrow(/待核实.*无法唯一定位页面/)
  })

  it('待核实项必须有说明，供搜索和详情展示', () => {
    const data = inventory()
    delete pendingView(data).missing
    expect(() => buildInventory(data)).toThrow(/缺少待核实说明/)
  })

  it.each(['identifier', 'component'])('拒绝找不到对应页面的额外待核实项，核对 %s', (field) => {
    const data = inventory()
    const item = pendingView(data)
    data.implementationAudit.reconciliation.unresolved.push({ ...item, [field]: 'RemovedView' })
    expect(() => buildInventory(data)).toThrow(/待核实.*RemovedView/)
  })

  it.each([{ editions: [] }, { editions: ['yakitEE', 'unknown'] }, { editions: ['yakitEE', 'yakitEE'] }])(
    '拒绝无效的待核实版本列表 $editions',
    ({ editions }) => {
      const data = inventory()
      pendingView(data).editions = editions
      expect(() => buildInventory(data)).toThrow(/待核实.*版本/)
    },
  )
})

// 模拟已发出的旧清单含有不完整的数据，单独验证浏览器端的容错。
function legacyPage(data) {
  const json = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')
  const page = html.replace(json(inventory()), () => json(data))
  expect(page).not.toBe(html)
  return page
}

function openPage(hash, content = html) {
  const errors = []
  const virtualConsole = new VirtualConsole()
  virtualConsole.on('jsdomError', (err) => errors.push(err.cause || err.detail || err))
  const { window } = new JSDOM(content, {
    url: new URL('../index.html#' + hash, import.meta.url).href,
    runScripts: 'dangerously',
    virtualConsole,
    beforeParse(w) {
      w.scrollTo = () => {}
      w.HTMLDialogElement.prototype.showModal = function () {
        this.open = true
      }
    },
  })
  onTestFinished(() => {
    window.close()
    expect(errors).toEqual([])
  })
  const find = (selector) => window.document.querySelector(selector)
  const rows = () => Array.from(window.document.querySelectorAll('#results tr.data'))
  function search(value) {
    const input = find('#search')
    input.value = value
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  }
  return { find, rows, search }
}

describe('离线清单交互', () => {
  it('合并同一文件的源码依据，保留简单路径和不重复的关键字', () => {
    const data = inventory()
    const cell = data.routes.find((x) => x.route === 'Rule_Management').editions.yakit
    const entry = 'app/renderer/src/main/src/editions/yakit/index.ts'
    const file = 'app/renderer/src/main/src/routes/newRoute.tsx'
    cell.review.sources = [entry, { file, keywords: ['RouteToPage'] }]
    cell.sources = [{ file, keywords: ['RouteToPage', 'YakitRoute.Rule_Management'] }]
    const { find, search } = openPage('all', buildInventory(data).html)
    search('Rule_Management')
    find('#results button.pill[data-e="yakit"]').click()
    const evidence = find('#detail .sources')
    expect(evidence.querySelector('summary').textContent).toContain('2 个文件')
    const source = evidence.querySelector('.source')
    expect(source.firstChild.textContent).toBe(entry)
    expect(source.lastChild.textContent).toBe(file + '　RouteToPage · YakitRoute.Rule_Management')
  })

  it.each(['all', 'side'])('旧清单的 %s 列表缺少组件时仍能搜索', (hash) => {
    const data = inventory()
    const items = hash === 'side' ? data.implementationAudit.directViews : data.routes
    const row = hash === 'side' ? items[0] : items.find((x) => x.route === 'DNSLog')
    delete row.component
    const { rows, search } = openPage(hash, legacyPage(data))
    expect(rows()).toHaveLength(items.length)
    search('不存在的组件')
    expect(rows()).toHaveLength(0)
    search(row.route || row.identifier)
    expect(rows()).toHaveLength(1)
  })

  it('旧清单的待核实项找不到页面时给出提示，其他项仍可查看', () => {
    const data = inventory()
    const item = pendingView(data)
    data.implementationAudit.reconciliation.unresolved.push({ ...item, identifier: 'RemovedView' })
    const { find } = openPage('pending', legacyPage(data))
    expect(find('#results').textContent).toContain('未找到对应页面')
    find('#results [data-open][data-e="yakitEE"]').click()
    expect(find('#detail').textContent).toContain('API Key 列表')
  })

  it('优先精确匹配路由和组件，空查询恢复全部页面', () => {
    const { rows, search } = openPage('all')
    const count = inventory().routes.length
    expect(rows()).toHaveLength(count)
    search(' db_httphistory ')
    expect(rows()).toHaveLength(1)
    expect(rows()[0].textContent).toContain('DB_HTTPHistory')
    search('NewHome')
    expect(rows()).toHaveLength(2)
    search('IRifyHome')
    expect(rows()).toHaveLength(1)
    search('  ')
    expect(rows()).toHaveLength(count)
  })

  it('总表和切换版本后的详情显示一致', () => {
    const { find, search } = openPage('all')
    search('Rule_Management')
    const statuses = ['待移除', '待移除', '不可达', '可达', '可达', '待移除']
    const cells = find('#results').querySelectorAll('button.pill[data-e]')
    expect(Array.from(cells, (el) => el.textContent)).toEqual(statuses)
    cells[0].click()
    expect(find('#detail h2 .pill').textContent).toBe('待移除')
    find('#detail [data-pick="irify"]').click()
    expect(find('#detail h2 .pill').textContent).toBe('可达')
  })

  it('工作树只在两版 IRify 和 Memfit 保留，只有 Memfit 提供菜单和标签搜索', () => {
    const { find, search, rows } = openPage('all')
    search('CodingWorktreesPage')
    expect(rows()).toHaveLength(1)
    const cells = rows()[0].querySelectorAll('button.pill[data-e]')
    const statuses = Object.fromEntries(Array.from(cells, (el) => [el.dataset.e, el.textContent]))
    expect(statuses).toEqual({
      yakit: '待移除',
      yakitEE: '待移除',
      yakitSE: '不可达',
      irify: '可达',
      irifyEE: '可达',
      memfit: '可达',
    })
    for (const cell of cells) {
      cell.click()
      const entries = Array.from(find('#detail').querySelectorAll('.list .item'), (item) => item.textContent)
      const edition = cell.dataset.e
      if (statuses[edition] !== '可达') {
        expect(entries).toEqual([])
        continue
      }
      expect(entries.filter((text) => text.includes('会话工作树'))).toHaveLength(1)
      expect(entries.some((text) => text.includes('AI 菜单'))).toBe(edition === 'memfit')
      expect(entries.some((text) => text.includes('标签栏'))).toBe(edition === 'memfit')
    }
  })

  it.each([
    ['yakit', 0],
    ['yakitEE', 1],
  ])('按链接指定的版本搜索入口说明 %s', (edition, count) => {
    const { rows, search } = openPage('review-' + edition)
    search('Java 反编译 → 编译进度')
    expect(rows()).toHaveLength(count)
  })

  it('账号权限类直接视图没有 paths，仍能按名称搜索并打开待核实详情', () => {
    const data = inventory()
    pendingView(data)
    pendingView(data, 'irifyEE').nextStep = '单独确认 IRify 企业版'
    const { find, search } = openPage('pending', buildInventory(data).html)
    search('API Key 列表')
    find('#results [data-open][data-e="yakitEE"]').click()
    expect(find('#detail h2 .pill').textContent).toBe('待核实')
    expect(find('#detail').textContent).toContain('需核对企业账号权限')
    expect(find('#detail').textContent).not.toContain('单独确认 IRify 企业版')
    find('#detail [data-pick="irifyEE"]').click()
    expect(find('#detail').textContent).toContain('单独确认 IRify 企业版')
  })
})
