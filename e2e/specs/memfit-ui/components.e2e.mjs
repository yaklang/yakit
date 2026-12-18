import assert from 'node:assert/strict'
import { capture } from '../../fixtures/memfit-ui/capture.mjs'
import { examples } from '../../fixtures/memfit-ui/examples.mjs'

const button = (label) => $(`//button[normalize-space(.)='${label}']`)
const regionButton = (region, label) => region.$(`.//button[normalize-space(.)='${label}']`)
const show = async (name, options = {}) => {
  await browser.execute((name, options) => window.memfitUITest.show(name, options), name, options)
  await $(
    `main[data-example="${name === 'question' ? 'ui-question:question' : `ui-component:${name}`}"]`,
  ).waitForExist()
  await (
    name === 'question' ? $('[data-testid="composer"] section') : $('section[aria-label="交互组件"]')
  ).waitForDisplayed()
}
const messages = () => browser.execute(() => window.memfitUITest.messages.filter((event) => event.IsFreeInput))
const replaceInput = async (element, value) => {
  // WebDriver clear() does not dispatch the input event needed by controlled fields.
  await element.click()
  await browser.keys([process.platform === 'darwin' ? 'Meta' : 'Control', 'a'])
  await browser.keys('Backspace')
  await element.addValue(value)
}
const setTheme = async (theme) => {
  await browser.electron.execute(
    (electron, width) => electron.BrowserWindow.getAllWindows()[0].setContentSize(width, 850),
    theme === 'dark' ? 800 : 1100,
  )
  await browser.execute((theme) => window.memfitUITest.theme(theme), theme)
}
const assertQuestionOverlay = async () => {
  const bounds = await browser.execute(() => {
    const section = document.querySelector('[data-testid="composer"] section')
    const panel = section.parentElement.parentElement
    const rect = panel.getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      viewport: innerWidth,
      height: innerHeight,
      scroll: panel.scrollWidth,
      client: panel.clientWidth,
    }
  })
  assert.ok(
    bounds.left >= 0 && bounds.right <= bounds.viewport && bounds.top >= 0 && bounds.bottom <= bounds.height,
    'Question overlay stays in the viewport',
  )
  assert.ok(bounds.scroll <= bounds.client + 1, 'Question overlay has no horizontal overflow')
  assert.equal(await $('[data-testid="history"]').$$('input, textarea, select').length, 0)
}
const overlayVisible = (selector) =>
  browser.execute((selector) => {
    const element = document.querySelector(selector)
    if (!element) return false
    const style = getComputedStyle(element)
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity) > 0 &&
      element.getBoundingClientRect().height > 0
    )
  }, selector)

describe('Memfit real Chromium component regression', () => {
  before(async () => {
    await browser.waitUntil(async () => browser.execute(() => !!window.memfitUITest || window.memfitUIErrors?.length))
    assert.deepEqual(await browser.execute(() => window.memfitUIErrors), [])
    const names = await browser.execute(() => window.memfitUITest.registeredComponents)
    assert.deepEqual(names.sort(), Object.keys(examples).sort())
  })
  afterEach(async () => {
    assert.deepEqual(await browser.execute(() => window.memfitUITest.errors), [], 'No renderer exceptions')
  })

  for (const theme of ['light', 'dark']) {
    for (const name of Object.keys(examples)) {
      it(`${theme} renders ${name} without fallback or overflow`, async () => {
        await setTheme(theme)
        await show(name)
        const card = $('section[aria-label="交互组件"]')
        assert.ok((await card.getText()).trim().length)
        assert.ok(!(await card.getText()).includes('文本降级'))
        assert.ok(!(await card.getText()).includes('部分组件已降级'))
        const bounds = await browser.execute(() => {
          const card = document.querySelector('section[aria-label="交互组件"]')
          const rect = card.getBoundingClientRect()
          return {
            width: rect.width,
            height: rect.height,
            right: rect.right,
            viewport: innerWidth,
            scroll: card.scrollWidth,
            client: card.clientWidth,
            theme: getComputedStyle(card).getPropertyValue('--Colors-Use-Neutral-Text-1-Title').trim(),
          }
        })
        assert.ok(bounds.width > 100 && bounds.height > 20 && bounds.right <= bounds.viewport)
        assert.ok(bounds.scroll <= bounds.client + 1, `${name} overflows`)
        assert.ok(bounds.theme, 'Production theme tokens loaded')
        assert.equal((await messages()).length, 0)
        assert.equal(await $('[data-testid="composer"]').isExisting(), false)
        await capture(`${theme}-${name}`)
      })
    }
  }

  for (const theme of ['light', 'dark']) {
    it(`${theme} tables retain grid borders, cell spacing and header backgrounds`, async () => {
      await setTheme(theme)
      for (const name of ['DataTable', 'ComparisonTable', 'BarChart', 'LineChart']) {
        await show(name)
        if (name.endsWith('Chart')) await $('main details summary').click()
        const actual = await browser.execute(() => {
          const table = document.querySelector('main table')
          const probe = document.createElement('div')
          probe.style.border = '1px solid var(--Colors-Use-Neutral-Border)'
          probe.style.background = 'var(--Colors-Use-Neutral-Bg)'
          table.parentElement.appendChild(probe)
          const expected = {
            borderColor: getComputedStyle(probe).borderColor,
            background: getComputedStyle(probe).backgroundColor,
          }
          probe.remove()
          return {
            expected,
            collapse: getComputedStyle(table).borderCollapse,
            cells: Array.from(table.querySelectorAll('th, td')).map((cell) => {
              const style = getComputedStyle(cell)
              return {
                tag: cell.tagName,
                borderWidth: style.borderWidth,
                borderStyle: style.borderStyle,
                borderColor: style.borderColor,
                padding: style.padding,
                align: style.textAlign,
                background: style.backgroundColor,
              }
            }),
          }
        })
        assert.equal(actual.collapse, 'collapse', `${name}: collapsed grid`)
        assert.ok(actual.cells.some((cell) => cell.tag === 'TH') && actual.cells.some((cell) => cell.tag === 'TD'))
        for (const cell of actual.cells) {
          const label = `${theme}/${name}/${cell.tag}`
          assert.equal(cell.borderWidth, '1px', `${label}: visible cell border`)
          assert.equal(cell.borderStyle, 'solid', `${label}: solid grid`)
          assert.equal(cell.borderColor, actual.expected.borderColor, `${label}: theme border color`)
          assert.equal(cell.padding, '8px', `${label}: cell spacing`)
          assert.equal(cell.align, 'left', `${label}: left-aligned content`)
          if (cell.tag === 'TH')
            assert.equal(cell.background, actual.expected.background, `${label}: header background`)
        }
      }
    })
  }

  it('real chart geometry and legend survive reparsing', async () => {
    await show('BarChart')
    assert.equal(await $$('rect[data-point]').length, 3)
    await button('本次').click()
    assert.equal(await $$('rect[data-point]').length, 1)
    await browser.execute(() => window.memfitUITest.reparse())
    assert.equal(await button('本次').getAttribute('aria-pressed'), 'false')
    assert.equal((await messages()).length, 0)
    await show('LineChart')
    assert.equal(await $$('circle[data-point]').length, 3)
  })

  for (const mode of ['blocking', 'async']) {
    it(`${mode} form uses the composer overlay and submits exactly once`, async () => {
      await show('question', { mode, form: true })
      const region = $('[data-testid="composer"] section')
      await region.$('input[type="text"]').setValue('测试用户')
      await browser.execute(() => window.memfitUITest.remount())
      await expect(region.$('input[type="text"]')).toHaveValue('测试用户')
      await capture(`question-form-${mode}`)
      await browser.execute(() => {
        const input = document.querySelector('[data-testid="composer"] section input')
        input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
        input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      })
      assert.equal((await messages()).length, 0)
      await browser.execute(() => {
        const button = Array.from(document.querySelectorAll('[data-testid="composer"] section button')).find(
          (button) => button.textContent.trim() === '提交',
        )
        for (let index = 0; index < 15; index++) button.click()
      })
      await region.waitForExist({ reverse: true })
      const sent = await messages()
      assert.equal(sent.length, 1)
      const receipt = JSON.parse(sent[0].UserInteraction)
      assert.equal(receipt.source, 'questionnaire')
      assert.deepEqual(receipt.values, { name: '测试用户' })
      await expect($('[data-testid="history"]')).toHaveText(expect.stringContaining('姓名：测试用户'))
      await browser.execute(() => window.memfitUITest.remount())
      assert.equal(await button('提交').isExisting(), false)
      assert.equal(await button('跳过此题').isExisting(), false)
    })

    it(`${mode} typed form validates fields and sends typed values through ask`, async () => {
      const theme = mode === 'async' ? 'light' : 'dark'
      await setTheme(theme)
      await show('question', { mode, form: 'typed' })
      const region = $('[data-testid="composer"] section')
      await assertQuestionOverlay()
      assert.equal((await messages()).length, 0, 'Defaults are not automatic answers')
      await capture(`ask-${mode}-form-${theme}-empty`)
      await region.$('input[id$="_name"]').setValue('x')
      await button('提交').click()
      await region.$('.ant-form-item-explain-error').waitForDisplayed()
      assert.equal((await messages()).length, 0, 'Invalid values cannot be sent')
      await capture(`ask-${mode}-form-${theme}-invalid`)
      await replaceInput(region.$('input[id$="_name"]'), '架构分析')
      await expect(region.$('input[type="radio"][value="测试"]')).toBeSelected()
      await region.$('label*=生产').click()
      await replaceInput(region.$('input[role="spinbutton"]'), '3')
      await region.$('label*=启用备份').click()
      await region.$('label*=数据流').click()
      await region.$('label*=部署方式').click()
      await browser.execute(() => window.memfitUITest.remount())
      await expect(region.$('input[id$="_name"]')).toHaveValue('架构分析')
      await expect(region.$('input[type="radio"][value="生产"]')).toBeSelected()
      await expect(region.$('input[role="spinbutton"]')).toHaveValue('3')
      await capture(`ask-${mode}-form-${theme}-filled`)
      await button('提交').click()
      await region.waitForExist({ reverse: true })
      const sent = await messages()
      assert.equal(sent.length, 1)
      assert.deepEqual(JSON.parse(sent[0].UserInteraction).values, {
        name: '架构分析',
        environment: '生产',
        replicas: 3,
        backup: true,
        focus: ['数据流', '部署方式'],
      })
      assert.equal(JSON.parse(sent[0].UserInteraction).source, 'questionnaire')
      assert.equal(await button('提交').isExisting(), false)
      assert.equal(await button('跳过此题').isExisting(), false)
      await expect($('[data-testid="history"]')).toHaveText(expect.stringContaining('环境：生产'))
      await capture(`ask-${mode}-form-${theme}-submitted`)
    })
  }

  it('table sorting and filtering stay local and preserve their state', async () => {
    await show('DataTable')
    await $('button[aria-label="排序：问题数量"]').click()
    await expect($('tbody tr')).toHaveText(expect.stringContaining('管理界面'))
    await $('input[aria-label="筛选：模块"]').setValue('管理')
    await browser.execute(() => window.memfitUITest.reparse())
    await expect($('input[aria-label="筛选：模块"]')).toHaveValue('管理')
    assert.equal(await $$('tbody tr').length, 1)
    assert.equal(await $$('input[type="checkbox"]').length, 0)
    assert.equal(await button('提交到对话').isExisting(), false)
    assert.equal((await messages()).length, 0)
  })

  it('tabs and portal overlays work with real focus and Escape', async () => {
    await show('Tabs')
    await $('[role="tab"][aria-selected="false"]').click()
    await expect($('[role="tabpanel"][aria-hidden="false"]')).toHaveText('200 OK')
    await browser.execute(() => window.memfitUITest.reparse())
    await expect($('[role="tab"][aria-selected="true"]')).toHaveText('响应')
    await show('Popover')
    await button('查看原始字段').click()
    await browser.waitUntil(() => overlayVisible('.ant-popover'))
    await capture('popover-open')
    await browser.keys('Escape')
    await expect(button('查看原始字段')).toHaveAttribute('aria-expanded', 'false')
    await browser.waitUntil(async () => !(await overlayVisible('.ant-popover')))
    await show('Tooltip')
    // Chromium 152 does not fire mouseenter for a trigger that mounts under a stationary pointer.
    await $('body').moveTo({ x: 1, y: 1 })
    await button('术语解释').moveTo()
    await browser.waitUntil(() => overlayVisible('.ant-tooltip'))
    await capture('tooltip-open')
    await browser.keys('Escape')
    await browser.waitUntil(async () => !(await overlayVisible('.ant-tooltip')))
    assert.equal((await messages()).length, 0)
  })

  for (const theme of ['light', 'dark']) {
    for (const mode of ['blocking', 'async']) {
      it(`${theme} ${mode} question supports paging, IME, draft and terminal summary`, async () => {
        await setTheme(theme)
        await show('question', { mode })
        const region = $('[data-testid="composer"] section')
        await assertQuestionOverlay()
        await expect(region).toHaveText(
          expect.stringContaining(mode === 'blocking' ? '需要你的回答才能继续' : '任务继续进行'),
        )
        await capture(`ask-${mode}-questions-${theme}-single`)
        assert.equal(await region.$$('input:checked').length, 0)
        assert.equal(await $('[data-testid="history"]').$$('input').length, 0)
        await region.$('textarea').setValue('架构师')
        await browser.execute(() => {
          const input = document.querySelector('[data-testid="composer"] section textarea')
          input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
          input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
        })
        assert.equal((await messages()).length, 0)
        await browser.keys('Escape')
        await region.$('textarea').waitForExist({ reverse: true })
        await regionButton(region, '展开问题').click()
        await expect(region.$('textarea')).toHaveValue('架构师')
        await button('下一题').click()
        assert.equal(await region.$('textarea').isExisting(), false)
        await region.$$('input[type="checkbox"]')[0].click()
        await region.$$('input[type="checkbox"]')[1].click()
        await capture(`ask-${mode}-questions-${theme}-multiple`)
        await button('下一题').click()
        await region.$('label.ant-radio-button-wrapper').click()
        await capture(`ask-${mode}-questions-${theme}-last`)
        await button('提交').click()
        await region.waitForExist({ reverse: true })
        const sent = await messages()
        assert.equal(sent.length, 1)
        const receipt = JSON.parse(sent[0].UserInteraction)
        assert.equal(receipt.answers[0].text, '架构师')
        assert.deepEqual(receipt.answers[1].selected, ['data', 'deploy'])
        await expect($('[data-testid="history"]')).toHaveText(expect.stringContaining('已回答'))
        assert.equal(await button('提交').isExisting(), false)
        assert.equal(await button('跳过此题').isExisting(), false)
        await capture(`ask-${mode}-questions-${theme}-submitted`)
      })
    }
  }

  for (const theme of ['light', 'dark']) {
    it(`${theme} question options have separate rows, hover, selection and keyboard focus feedback`, async () => {
      await setTheme(theme)
      await show('question')
      const region = $('[data-testid="composer"] section')
      const appearance = (element) =>
        browser.execute((element) => {
          const style = getComputedStyle(element)
          const rect = element.getBoundingClientRect()
          return {
            border: style.borderWidth,
            borderColor: style.borderColor,
            background: style.backgroundColor,
            cursor: style.cursor,
            shadow: style.boxShadow,
            top: rect.top,
            bottom: rect.bottom,
            height: rect.height,
          }
        }, element)
      for (const kind of ['radio', 'checkbox']) {
        if (kind === 'checkbox') await button('下一题').click()
        await regionButton(region, '收起').moveTo()
        const selector = kind === 'radio' ? 'label.ant-radio-button-wrapper' : 'label.ant-checkbox-wrapper'
        const rows = await region.$$(selector)
        const first = await appearance(rows[0])
        const second = await appearance(rows[1])
        assert.equal(first.border, '1px', `${kind}: each option has a visible boundary`)
        assert.equal(second.border, '1px', `${kind}: the next option has a visible boundary`)
        assert.equal(first.cursor, 'pointer', `${kind}: the whole row is clickable`)
        assert.ok(first.height > second.height, `${kind}: descriptions grow the row instead of overflowing`)
        assert.ok(second.top - first.bottom >= 7, `${kind}: option rows stay separated`)
        await rows[0].moveTo()
        await browser.waitUntil(async () => (await appearance(rows[0])).background !== first.background, {
          timeoutMsg: `${kind}: hovering should highlight the whole row`,
        })
        await capture(`ask-${kind}-${theme}-hover`)
        await rows[0].click()
        await regionButton(region, '收起').moveTo()
        await expect(rows[0].$('input')).toBeChecked()
        const selected = await appearance(rows[0])
        assert.notEqual(selected.background, first.background, `${kind}: selection keeps a background highlight`)
        assert.notEqual(selected.borderColor, first.borderColor, `${kind}: selection keeps a highlighted border`)
        await browser.keys('ArrowDown')
        assert.equal(
          await browser.execute((element) => document.activeElement === element.querySelector('input'), rows[1]),
          true,
          `${kind}: the keyboard can move focus to the next option`,
        )
        assert.notEqual((await appearance(rows[1])).shadow, 'none', `${kind}: keyboard focus is visible`)
        await capture(`ask-${kind}-${theme}-selected-focus`)
      }
      assert.equal((await messages()).length, 0, 'Hovering, selecting and focusing do not submit answers')
    })
  }

  for (const mode of ['blocking', 'async']) {
    it(`${mode} form can be dismissed without sending an answer`, async () => {
      await show('question', { mode, form: true })
      const region = $('[data-testid="composer"] section')
      await region.$('input').setValue('未提交草稿')
      await button(mode === 'blocking' ? '取消等待' : '跳过此题').click()
      await region.waitForExist({ reverse: true })
      assert.equal((await messages()).length, 0)
      await expect($('[data-testid="history"]')).toHaveText(
        expect.stringContaining(mode === 'blocking' ? '已取消' : '已跳过'),
      )
      await browser.execute(() => window.memfitUITest.remount())
      assert.equal(await button('提交').isExisting(), false)
      await capture(`ask-${mode}-form-closed`)
    })
  }

  it('interacting with an async form permanently cancels its deadline', async () => {
    await show('question', { form: true, deadline: Date.now() + 1500 })
    const region = $('[data-testid="composer"] section')
    await region.$('input').setValue('保留草稿')
    const touched = await browser.execute(() =>
      window.memfitUITest.messages.some(
        (event) => event.SyncJsonInput && JSON.parse(event.SyncJsonInput).operation === 'touch',
      ),
    )
    assert.equal(touched, true)
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const item = document.querySelector('[data-testid="composer"] section')
        return !!item && !item.textContent.includes('秒后')
      }),
    )
    await browser.executeAsync((done) => setTimeout(done, 1800))
    await expect(region.$('input')).toHaveValue('保留草稿')
    assert.equal((await messages()).length, 0)
    assert.equal(
      await browser.execute(() =>
        window.memfitUITest.messages.some(
          (event) => event.SyncJsonInput && JSON.parse(event.SyncJsonInput).operation === 'expire',
        ),
      ),
      false,
    )
  })

  for (const forbidden of ['ParameterForm', 'action', 'bindings']) {
    it(`render_ui silently discards ${forbidden} and keeps diagnostics internal`, async () => {
      await show('Text')
      const document = structuredClone(examples.Text)
      document.fallback = '这段错误降级文案不应该显示给用户。'
      if (forbidden === 'ParameterForm') document.nodes[0].component = forbidden
      else document.nodes[0][forbidden] = { type: 'submit_to_chat' }
      await browser.execute((source) => window.memfitUITest.setSource(source, true), JSON.stringify(document))
      await $('section[aria-label="交互组件"]').waitForExist({ reverse: true })
      await expect($('main')).toHaveText('')
      await browser.waitUntil(async () =>
        browser.execute(() =>
          window.memfitUITest.messages.some(
            (event) => event.SyncJsonInput && JSON.parse(event.SyncJsonInput).operation === 'diagnostics',
          ),
        ),
      )
      // AntD retains a body-level hidden textarea for autosizing. Check generated content.
      assert.deepEqual(
        await browser.execute(() =>
          Array.from(document.querySelectorAll('main input, main textarea, main select')).map(
            (element) => element.outerHTML,
          ),
        ),
        [],
      )
      assert.equal(await button('提交').isExisting(), false)
      assert.equal((await messages()).length, 0)
    })
  }

  it('expired question is recoverable from history', async () => {
    await show('question', { deadline: Date.now() + 2500 })
    await $('[data-testid="composer"] section').waitForExist({ reverse: true })
    await $('[data-testid="history"] button').click()
    await $('[data-testid="composer"] section textarea').waitForDisplayed()
    assert.equal((await messages()).length, 0)
  })

  it('unsupported catalog renders readable fallback instead of a blank card', async () => {
    await show('Text')
    const document = {
      ...examples.Text,
      catalogVersion: 'future-version',
      fallback: '客户端暂不支持，以下为文字说明。',
    }
    await browser.execute((source) => window.memfitUITest.setSource(source, true), JSON.stringify(document))
    await expect($('section[aria-label="交互组件"]')).toHaveText(expect.stringContaining(document.fallback))
    assert.equal((await messages()).length, 0)
  })
})
