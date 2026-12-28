import type React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { QuestionCard } from '../QuestionCard/QuestionCard'
import { QuestionSummary } from '../QuestionSummary/QuestionSummary'
import { readQuestionForm } from '../formValidation'
import { groupFields, stringListIssue, sanitizeFormValues } from '../QuestionFormFields/QuestionFormFields'
import { matchesSchema } from '../../interactive-ui/validate'
import { AIChatQSDataTypeEnum } from '../../hooks/aiRender'
import { SystemInfo } from '@/constants/hardware'
import type * as ElectronBridge from '@/services/electronBridge'
const send = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const native = vi.hoisted(() => ({
  isYTrayBrowserEndpoint: vi.fn(),
  openYTrayBrowserHandoff: vi.fn(),
}))
vi.mock('@/services/electronBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof ElectronBridge>()),
  yakitManagedBrowser: native,
}))
beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})
vi.mock('../../hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: { sendUIInteraction: send, persistUIState: vi.fn() },
}))
vi.mock('../../hooks/persist/contentPersistHelper', () => ({ upsertSessionContent: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', async () => {
  const { default: locale } = await import('@/locales/zh/aiAgent.json')
  return {
    useI18nNamespaces: () => ({
      t: (key: string, options?: Record<string, unknown>) => {
        const [namespace, id] = key.split('.')
        const labels = locale[namespace as 'InteractiveUI' | 'AIBrowserHandoffCard']
        const label = (labels as Record<string, string>)?.[id] || key
        return label.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''))
      },
    }),
  }
})

const item = (): React.ComponentProps<typeof QuestionCard>['item'] => ({
  id: 'ui-question:form',
  type: AIChatQSDataTypeEnum.UI_QUESTION,
  chatType: 'reAct',
  Timestamp: 0,
  AIService: '',
  AIModelName: '',
  data: {
    sessionId: 'session',
    request: {
      id: 'form',
      taskId: 'task',
      mode: 'async',
      state: 'pending',
      touched: false,
      form: {
        title: '参数设置',
        schema: {
          type: 'object',
          properties: { name: { type: 'string', title: '姓名', minLength: 1 } },
          required: ['name'],
        },
      },
    },
  },
})
const answers = () => send.mock.calls.filter((call) => call[1].IsFreeInput)
afterEach(() => {
  cleanup()
  send.mockReset()
  send.mockResolvedValue(undefined)
})

describe('form field rows', () => {
  it('reserves a full row for radio groups between compact fields', () => {
    expect(
      groupFields({
        title: '参数',
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            mode: { type: 'string', enum: ['自动', '手动', '稍后决定'] },
            count: { type: 'integer' },
          },
        },
      }),
    ).toEqual([
      { compact: true, keys: ['name'] },
      { compact: false, keys: ['mode'] },
      { compact: true, keys: ['count'] },
    ])
  })
  it('keeps a long title on its own row and leaves short fields side by side', () => {
    expect(
      groupFields({
        title: '主机扫描参数',
        fieldOrder: ['target', 'ports', 'mode'],
        schema: {
          type: 'object',
          properties: {
            target: { type: 'string', title: '扫描目标（单个 IP、CIDR 或域名，多个用逗号分隔）' },
            ports: { type: 'string', title: '端口范围' },
            mode: { type: 'string', title: '扫描模式' },
          },
        },
      }),
    ).toEqual([
      { compact: false, keys: ['target'] },
      { compact: true, keys: ['ports', 'mode'] },
    ])
  })
})

describe('forms use the clarification channel', () => {
  it.each(
    [
      ['only'],
      ['line1\nline2', 'ok'],
      ['line1\rline2', 'ok'],
      ['这段中文选项超过十二个汉字', '短选项'],
      ['one', 'two', 'three', 'four', 'five'],
      ['short', 'a long choice that would crowd the form'],
    ].map((options) => ({ options })),
  )('keeps larger or verbose enums in a select', ({ options }) => {
    const data = item()
    data.data.request.form!.schema.properties = { name: { type: 'string', enum: options } }
    render(<QuestionCard item={data} />)
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
  })
  it('does not replay a local touch or offer a late reply on a collapsed blocking timeout', () => {
    const data = item()
    Object.assign(data.data.request, { state: 'expired', mode: 'blocking', touched: false })
    data.uiState = { answers: {}, page: 0, collapsed: true, touched: true }
    render(<QuestionCard item={data} />)
    expect(screen.getByText('已自动跳过')).toBeInTheDocument()
    expect(screen.queryByText(/仍可补答/)).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })
  it('closes a timed out blocking form even if the user had started answering', () => {
    const data = item()
    Object.assign(data.data.request, { state: 'expired', mode: 'blocking', touched: true })
    render(<QuestionCard item={data} />)
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
  it('displays the registered recipient and submits values behind titled MCP choices', async () => {
    const data = item()
    data.data.request.replyTo = { kind: 'tool', serverName: 'calendar-local' }
    data.data.request._meta = { serverName: 'forged-name' }
    const form = data.data.request.form!
    form.schema = {
      type: 'object',
      required: ['day', 'shift'],
      properties: {
        day: { type: 'string', title: '日期', format: 'date' },
        shift: {
          type: 'string',
          title: '时段',
          oneOf: [
            { const: 'am', title: '上午' },
            { const: 'pm', title: '下午' },
          ],
        },
        extras: { type: 'array', title: '提醒', items: { anyOf: [{ const: 'alarm', title: '响铃提醒' }] } },
      },
    }
    expect(readQuestionForm(form)).toBeDefined()
    expect(matchesSchema(form.schema, { day: '2025-02-30', shift: 'am' })).toBe(false)
    render(<QuestionCard item={data} />)
    expect(screen.getByText('答复将发送给 calendar-local')).toBeInTheDocument()
    expect(screen.queryByText(/forged-name/)).toBeNull()
    fireEvent.change(screen.getByLabelText(/日期/), { target: { value: '2025-02-28' } })
    fireEvent.click(screen.getByRole('radio', { name: '下午' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '响铃提醒' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '提交' })))
    expect(answers()).toHaveLength(1)
    expect(answers()[0][1].FreeInput).toBe('')
    expect(JSON.parse(answers()[0][1].UserInteraction).values).toEqual({
      day: '2025-02-28',
      shift: 'pm',
      extras: ['alarm'],
    })
  })

  it('offers target-tab focus only for a verified local YTray form and keeps submission separate', async () => {
    const data = item()
    const request = data.data.request
    const id = '0123456789abcdef0123456789abcdef'
    const endpoint = 'a'.repeat(64)
    request._meta = { 'com.yaklang/ytray-browser-handoff': { id } }
    request.replyTo = { kind: 'tool', serverName: 'fixture', endpointSha256: endpoint }
    const previous = SystemInfo.mode
    try {
      native.isYTrayBrowserEndpoint.mockResolvedValue(false)
      SystemInfo.mode = 'remote'
      let view = render(<QuestionCard item={data} />)
      expect(native.isYTrayBrowserEndpoint).not.toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: /打开.*浏览器/ })).toBeNull()
      view.unmount()
      SystemInfo.mode = 'local'
      await act(async () => {
        view = render(<QuestionCard item={data} />)
      })
      expect(native.isYTrayBrowserEndpoint).toHaveBeenCalledWith(endpoint)
      expect(screen.queryByRole('button', { name: /打开.*浏览器/ })).toBeNull()
      view.unmount()
      native.isYTrayBrowserEndpoint.mockResolvedValue(true)
      render(<QuestionCard item={data} />)
      const open = await screen.findByRole('button', { name: /打开.*浏览器/ })
      expect(native.openYTrayBrowserHandoff).not.toHaveBeenCalled()
      await act(async () => {
        fireEvent.click(open)
      })
      expect(native.openYTrayBrowserHandoff).toHaveBeenCalledWith(id, endpoint)
      expect(answers()).toHaveLength(0)
      expect(screen.getByRole('button', { name: '提交' })).toBeEnabled()
    } finally {
      SystemInfo.mode = previous
    }
  })
  it('preserves drafts across rerender/remount and submits only once after validation', async () => {
    const data = item()
    const view = render(<QuestionCard item={data} floating />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(answers()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText(/姓名/), { target: { value: '小明' } })
    view.rerender(<QuestionCard item={{ ...data }} floating />)
    expect(screen.getByLabelText(/姓名/)).toHaveValue('小明')
    view.unmount()
    render(<QuestionCard item={data} floating />)
    expect(screen.getByLabelText(/姓名/)).toHaveValue('小明')
    const button = screen.getByRole('button', { name: '提交' })
    await act(async () => {
      for (let i = 0; i < 15; i++) fireEvent.click(button)
    })
    expect(answers()).toHaveLength(1)
    expect(JSON.parse(answers()[0][1].UserInteraction)).toMatchObject({
      source: 'questionnaire',
      requestId: 'form',
      values: { name: '小明' },
    })
    expect(answers()[0][1].FreeInput).toBe('对追问的回答：参数设置\n姓名：小明')
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
    expect(screen.queryByRole('button', { name: '跳过此题' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '查看回答' }))
    expect(screen.getByText(/姓名：小明/)).toBeInTheDocument()
  })
  it('retries a failed receipt with the same ID', async () => {
    send.mockImplementation(async (_session, event) => {
      if (event.IsFreeInput && answers().length === 1) throw new Error('断开')
    })
    render(<QuestionCard item={item()} />)
    fireEvent.change(screen.getByLabelText(/姓名/), { target: { value: '小明' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(screen.getByText('Error: 断开')).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(answers()).toHaveLength(2)
    expect(JSON.parse(answers()[0][1].UserInteraction).id).toBe(JSON.parse(answers()[1][1].UserInteraction).id)
  })
  it('preserves typed number, boolean, enum and array values; defaults do not submit', async () => {
    const data = item()
    const form = data.data.request.form!
    Object.assign(form.schema.properties!, {
      retries: { type: 'integer', title: '重试次数', minimum: 0, maximum: 5, default: 2 },
      enabled: { type: 'boolean', title: '启用', default: false },
      mode: { type: 'number', title: '模式', enum: [1, 2], default: 1 },
      focus: { type: 'array', title: '关注方面', minItems: 1, items: { type: 'string', enum: ['模块职责', '数据流'] } },
    })
    form.fieldOrder = ['focus', 'name']
    form.initial = { name: '小明' }
    const normalized = readQuestionForm(form)!
    expect(normalized.schema.properties!.focus).toMatchObject({ uniqueItems: true })
    expect(matchesSchema(normalized.schema, { name: '小明', focus: [] })).toBe(false)
    expect(matchesSchema(normalized.schema, { name: '小明', focus: ['数据流', '数据流'] })).toBe(false)
    const view = render(<QuestionCard item={data} />)
    expect(view.container.querySelector('input')).toHaveAttribute('type', 'checkbox')
    expect(answers()).toHaveLength(0)
    fireEvent.click(screen.getByRole('checkbox', { name: '数据流' }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('switch', { name: '启用' }))
    fireEvent.click(screen.getByRole('radio', { name: '2' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(JSON.parse(answers()[0][1].UserInteraction).values).toEqual({
      name: '小明',
      retries: 3,
      enabled: true,
      mode: 2,
      focus: ['数据流'],
    })
  })
  it('omits empty optional numbers and rejects boolean values outside enum', async () => {
    const data = item()
    const form = data.data.request.form!
    Object.assign(form.schema.properties!, {
      retries: { type: 'integer', title: '重试次数', minimum: 0, maximum: 5 },
      confirm: { type: 'boolean', title: '确认', enum: [true] },
    })
    expect(sanitizeFormValues(form, { name: '小明', retries: null, confirm: false })).toEqual({ name: '小明' })
    expect(matchesSchema(form.schema, { name: '小明' })).toBe(true)
    expect(matchesSchema(form.schema, { name: '小明', retries: null })).toBe(false)
    expect(matchesSchema(form.schema, { name: '小明', confirm: false })).toBe(false)
    form.schema.required = ['name', 'confirm']
    expect(sanitizeFormValues(form, { name: '小明', confirm: false })).toEqual({ name: '小明', confirm: false })
    render(<QuestionCard item={data} />)
    fireEvent.change(screen.getByLabelText(/姓名/), { target: { value: '小明' } })
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(answers()).toHaveLength(0)
    fireEvent.click(screen.getByRole('switch', { name: '确认' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(JSON.parse(answers()[0][1].UserInteraction).values).toEqual({ name: '小明', confirm: true })
  })
  const sectionsForm = () => {
    const data = item()
    data.data.request.form = {
      title: '报告章节',
      schema: {
        type: 'object',
        properties: {
          sections: {
            type: 'array',
            title: '章节',
            minItems: 1,
            maxItems: 3,
            uniqueItems: true,
            items: { type: 'string' },
          },
        },
        required: ['sections'],
        additionalProperties: false,
      },
      initial: { sections: ['概览'] },
    }
    return data
  }
  it('edits a string array that has no enum', async () => {
    render(<QuestionCard item={sectionsForm()} />)
    fireEvent.change(screen.getByDisplayValue('概览'), { target: { value: '结论' } })
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    fireEvent.change(screen.getAllByRole('textbox')[1], { target: { value: '建议' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(JSON.parse(answers()[0][1].UserInteraction).values).toEqual({ sections: ['结论', '建议'] })
  })
  it('drops blank string-list rows and rejects empty or duplicate items', async () => {
    expect(stringListIssue([''], 1, true)).toBe('emptyItem')
    expect(stringListIssue(['', ''], 1, true)).toBe('emptyItem')
    expect(stringListIssue(['结论', ''], 1, true)).toBeUndefined()
    expect(stringListIssue(['结论', '结论'], 1, true)).toBe('duplicateItem')
    render(<QuestionCard item={sectionsForm()} />)
    expect(screen.getByRole('button', { name: '删除' })).toBeDisabled()
    fireEvent.change(screen.getByDisplayValue('概览'), { target: { value: '' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(answers()).toHaveLength(0)
    expect(document.querySelector('.ant-form-item-has-error')).toBeTruthy()
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '结论' } })
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(JSON.parse(answers()[0][1].UserInteraction).values).toEqual({ sections: ['结论'] })
    send.mockClear()
    cleanup()
    render(<QuestionCard item={sectionsForm()} />)
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    fireEvent.change(screen.getAllByRole('textbox')[1], { target: { value: '概览' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(answers()).toHaveLength(0)
    expect(document.querySelector('.ant-form-item-has-error')).toBeTruthy()
  })
  it('hides add at maxItems for a string list', () => {
    render(<QuestionCard item={sectionsForm()} />)
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    expect(screen.getAllByRole('textbox')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: '添加' })).toBeNull()
    expect(screen.getAllByRole('button', { name: '删除' }).every((button) => !button.hasAttribute('disabled'))).toBe(
      true,
    )
  })
  it('IME does not submit, Escape keeps drafts and a real interaction cancels the deadline', async () => {
    const data = item()
    data.data.request.deadline = Date.now() + 10000
    render(<QuestionCard item={data} />)
    const input = screen.getByLabelText(/姓名/)
    fireEvent.compositionStart(input)
    fireEvent.change(input, { target: { value: '小明' } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 })
    fireEvent.compositionEnd(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(answers()).toHaveLength(0)
    expect(send.mock.calls.some((call) => JSON.parse(call[1].SyncJsonInput || '{}').operation === 'touch')).toBe(true)
    fireEvent.keyDown(input, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: '展开问题' }))
    expect(screen.getByLabelText(/姓名/)).toHaveValue('小明')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '跳过此题' }))
    })
    expect(answers()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
  })
  it('restores accepted form values without local drafts', () => {
    const data = item()
    data.data.request.state = 'submitted'
    data.data.request.values = { name: '已接受' }
    render(
      <>
        <QuestionSummary item={data} />
        <QuestionCard item={data} />
      </>,
    )
    expect(screen.getByText(/姓名：已接受/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
  })
  it.each([
    { type: 'object', properties: { name: { type: 'array' } } },
    { type: 'object', properties: { name: { type: 'string' } }, required: ['missing'] },
    { type: 'object', properties: { name: { type: 'number', minimum: 10, maximum: 1 } } },
    { type: 'object', properties: { name: { type: 'string', 'ui:widget': 'FileUpload' } } },
  ])('rejects unusable or executable schema extensions: %j', (schema) => {
    const data = item()
    data.data.request.form!.schema = schema as any
    expect(readQuestionForm(data.data.request.form!)).toBeUndefined()
    render(<QuestionCard item={data} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
  })
})

it.each(['拒绝', '允许本次共享'])(
  'uses the standard form and submits the explicit file choice %s only on confirmation',
  async (choice) => {
    const data = item()
    const request = data.data.request
    const paths = Array.from({ length: 12 }, (_, i) => 'C:\\Work\\本地测试图片-123456789-' + i + '.png')
    request.mode = 'blocking'
    request.replyTo = { kind: 'tool', serverName: 'local' }
    request.form = {
      title: '允许这个网站使用 12 个本地文件吗？',
      schema: {
        type: 'object',
        description: ['https://example.test', ...paths, '仅限当前标签页'].join('\n'),
        properties: { file_access: { type: 'string', title: '文件共享', enum: ['拒绝', '允许本次共享'] } },
        required: ['file_access'],
      },
    }
    render(<QuestionCard item={data} />)
    const details = screen.getByText(/https:\/\/example.test/)
    expect(details.textContent).toContain(paths[11])
    fireEvent.keyDown(details, { key: 'Enter' })
    expect(answers()).toHaveLength(0)
    const option = screen.getByRole('radio', { name: choice })
    fireEvent.click(option)
    await act(async () => {
      fireEvent.keyDown(option, { key: 'Enter' })
    })
    expect(answers()).toHaveLength(0)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(answers()).toHaveLength(1)
    const reply = answers()[0][1]
    expect(reply.FreeInput).toBe('')
    expect(JSON.parse(reply.UserInteraction)).toMatchObject({ requestId: 'form', values: { file_access: choice } })
  },
)

it('keeps the tool question and registered recipient visible in history without repeating local paths', () => {
  const data = item()
  const request = data.data.request
  request.replyTo = { kind: 'tool', serverName: 'files-local' }
  request.state = 'submitted'
  request.form!.title = '允许 example.test 使用本地文件吗？'
  request.form!.schema.description = 'C:\\Work\\private.png'
  request.values = { name: '允许本次共享' }
  render(<QuestionSummary item={data} readOnly />)
  expect(screen.getByText(request.form!.title)).toBeInTheDocument()
  expect(screen.getByText(/files-local/)).toBeInTheDocument()
  expect(screen.getByText(/允许本次共享/)).toBeInTheDocument()
  expect(screen.queryByText(/private.png/)).toBeNull()
})
