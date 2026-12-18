import type React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuestionCard } from '../QuestionCard/QuestionCard'
import { AIChatQSDataTypeEnum } from '../../hooks/aiRender'
import type { QuestionRequest } from '../../interactive-ui/types'
import { questionText } from '../../interactive-ui/utils'
import { callBrowserExtensionCapability } from '@/pages/browserExtension/browserExtensionClient'

const send = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('@/pages/browserExtension/browserExtensionClient', () => ({ callBrowserExtensionCapability: vi.fn() }))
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
        const labels = locale[namespace as 'InteractiveUI' | 'AIBrowserHandoffCard'] as
          | Record<string, string>
          | undefined
        const label = labels?.[id] || key
        return label.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''))
      },
    }),
  }
})

const request = (): QuestionRequest & { questions: NonNullable<QuestionRequest['questions']> } => ({
  id: 'q',
  taskId: 'task',
  state: 'pending',
  mode: 'async',
  touched: false,
  deadline: Date.now() + 5000,
  questions: [
    {
      id: 'scope',
      title: '范围',
      prompt: '选择范围',
      multiple: false,
      allowFreeText: true,
      options: [
        { id: 'a', label: '前端', recommended: true },
        { id: 'b', label: '后端' },
      ],
    },
  ],
})
const item = (q = request()): React.ComponentProps<typeof QuestionCard>['item'] => ({
  id: 'ui-question:q',
  type: AIChatQSDataTypeEnum.UI_QUESTION,
  chatType: 'reAct',
  Timestamp: 0,
  AIService: '',
  AIModelName: '',
  data: { sessionId: 'session', request: q },
})

const handoffItem = (reason: 'captcha' | 'qr_code' = 'captcha') => {
  const q = request()
  q.mode = 'blocking'
  q.deadline = undefined
  q.questions[0] = {
    ...q.questions[0],
    allowFreeText: false,
    options: [{ id: 'completed', label: '我已完成' }],
  }
  const data = item(q)
  data.data.browserHandoff = {
    handoffId: 'handoff',
    deviceId: 'browser',
    reason,
    state: 'waiting_for_user',
    tabId: 1,
    frameId: 0,
  }
  return data
}

describe('browser handoff in the clarification panel', () => {
  beforeEach(() => {
    send.mockClear()
    vi.mocked(callBrowserExtensionCapability).mockReset()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('keeps the question pending after a failed confirmation and resolves the original handoff on retry', async () => {
    vi.mocked(callBrowserExtensionCapability)
      .mockRejectedValueOnce(new Error('browser unavailable'))
      .mockResolvedValueOnce(undefined)
    render(<QuestionCard item={handoffItem()} floating />)
    const submit = screen.getByRole('button', { name: '提交' })
    expect(submit).toBeDisabled()
    expect(screen.queryByRole('button', { name: '跳过此题' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /我已完成/ }))
    await act(async () => {
      fireEvent.click(submit)
    })
    expect(screen.getByRole('alert')).toHaveTextContent('browser unavailable')
    await act(async () => {
      fireEvent.click(submit)
    })
    expect(screen.getByText('已回答')).toBeInTheDocument()
    expect(callBrowserExtensionCapability).toHaveBeenCalledWith(
      'browser',
      'browser.handoff.resolve',
      { handoffId: 'handoff', outcome: 'completed' },
      20_000,
    )
    expect(send).not.toHaveBeenCalled()
  })

  it('cancels the original browser handoff from the clarification panel', async () => {
    vi.mocked(callBrowserExtensionCapability).mockResolvedValueOnce(undefined)
    render(<QuestionCard item={handoffItem()} floating />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '取消等待' }))
    })

    expect(callBrowserExtensionCapability).toHaveBeenCalledWith(
      'browser',
      'browser.handoff.resolve',
      { handoffId: 'handoff', outcome: 'cancelled' },
      20_000,
    )
    expect(screen.getByText('已取消等待')).toBeInTheDocument()
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['png', 'WebP'])('displays a local %s QR code and opens the tab only on request', async (format) => {
    vi.useFakeTimers()
    const qr = 'data:image/' + format + ';base64,AA=='
    vi.mocked(callBrowserExtensionCapability).mockImplementation(async (_id, method) =>
      method === 'browser.handoff.presentation.get'
        ? {
            state: 'waiting_for_user',
            dataUrl: qr,
            title: 'Current sign-in page',
            url: 'https://login.example.test:8443/continue',
          }
        : undefined,
    )
    const data = handoffItem('qr_code')
    const view = render(<QuestionCard item={data} floating />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000)
    })
    expect(screen.getByRole('img', { name: /登录二维码/ })).toHaveAttribute('src', qr)
    expect(screen.getByText('Current sign-in page · login.example.test:8443')).toBeVisible()
    expect(JSON.stringify(data)).not.toContain(qr)
    expect(
      vi
        .mocked(callBrowserExtensionCapability)
        .mock.calls.every(([, method]) => method === 'browser.handoff.presentation.get'),
    ).toBe(true)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '打开 浏览器' }))
    })
    expect(callBrowserExtensionCapability).toHaveBeenCalledWith(
      'browser',
      'browser.handoff.focus',
      { handoffId: 'handoff' },
      20_000,
    )
    const calls = vi.mocked(callBrowserExtensionCapability).mock.calls.length
    view.unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(callBrowserExtensionCapability).toHaveBeenCalledTimes(calls)
  })
})

describe('structured questions', () => {
  beforeEach(() => {
    send.mockClear()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  it('does not submit a recommendation; permits text-only answers and protects IME', async () => {
    vi.useFakeTimers()
    render(<QuestionCard item={item()} />)
    expect(screen.getAllByRole('radio').every((node) => !(node as HTMLInputElement).checked)).toBe(true)
    const input = screen.getByLabelText('自己的答案')
    fireEvent.compositionStart(input)
    fireEvent.change(input, { target: { value: '都需要' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
    expect(send.mock.calls.every((call) => !call[1].IsFreeInput)).toBe(true)
    fireEvent.compositionEnd(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(send.mock.calls.every((call) => !call[1].IsFreeInput)).toBe(true)
    await act(async () => {
      vi.advanceTimersByTime(60)
    })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    const submission = send.mock.calls.find((call) => call[1].IsFreeInput)![1]
    expect(submission.FreeInput).toContain('都需要')
    expect(JSON.parse(submission.UserInteraction).answers[0].selected).toEqual([])
  })
  it('permanently cancels expiry on real interaction; Esc keeps the draft', async () => {
    vi.useFakeTimers()
    const data = item()
    render(<QuestionCard item={data} />)
    fireEvent.keyDown(screen.getByRole('region'), { key: '2' })
    fireEvent.keyDown(screen.getByRole('region'), { key: 'Escape' })
    await act(async () => {
      vi.advanceTimersByTime(10000)
    })
    expect(send.mock.calls.some((call) => call[1].IsFreeInput)).toBe(false)
    expect(send.mock.calls.some((call) => call[1].SyncJsonInput?.includes('expire'))).toBe(false)
    fireEvent.click(screen.getByText('展开问题'))
    expect(screen.getAllByRole('radio')[1]).toBeChecked()
  })
  it('honors allowFreeText and submits placeholders only when some answer exists', async () => {
    const q = request()
    q.questions[0].allowFreeText = false
    render(<QuestionCard item={item(q)} />)
    expect(screen.queryByLabelText('自己的答案')).toBeNull()
    expect(questionText(q, [])).toBe('')
    await act(async () => {
      fireEvent.click(screen.getByText('跳过此题'))
    })
    expect(send.mock.calls.find((call) => call[1].IsFreeInput)![1].FreeInput).toBe('')
  })
  it('shows a read-only answer after acknowledgement, stale snapshots and remounts', async () => {
    const data = item()
    const view = render(<QuestionCard item={data} />)
    fireEvent.click(screen.getByRole('radio', { name: /后端/ }))
    await act(async () => {
      for (let i = 0; i < 15; i++) fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(send.mock.calls.filter((call) => call[1].IsFreeInput)).toHaveLength(1)
    const stale = { ...data, data: { ...data.data, request: { ...data.data.request, state: 'pending' as const } } }
    view.rerender(<QuestionCard item={stale} />)
    expect(screen.getByText('已回答')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '查看回答' }))
    expect(screen.getByText('后端')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
    expect(screen.queryByRole('button', { name: '跳过此题' })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    view.unmount()
    render(<QuestionCard item={stale} />)
    expect(screen.getByText('已回答')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
  })
  it.each(['blocking', undefined] as const)('closes a touched question on expiry with mode %s', (mode) => {
    const q = request()
    Object.assign(q, { mode, touched: true })
    q.questions.push({ ...q.questions[0], id: 'unanswered' })
    const data = item(q)
    data.uiState = {
      answers: { scope: { questionId: 'scope', selected: ['a'], text: '未提交草稿' } },
      page: 0,
      touched: true,
      collapsed: false,
    }
    const view = render(<QuestionCard item={data} />)
    view.rerender(<QuestionCard item={{ ...data, data: { ...data.data, request: { ...q, state: 'expired' } } }} />)
    expect(screen.queryByText(/仍可补答/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '展开问题' }))
    expect(screen.getAllByText('已自动跳过')).toHaveLength(2)
    expect(screen.queryByText(/未提交草稿|回答已提交/)).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })

  it('keeps late answers available only for explicitly async questions', () => {
    const q = request()
    q.state = 'expired'
    render(<QuestionCard item={item(q)} />)
    expect(screen.getByText(/仍可补答/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '展开问题' }))
    expect(screen.getAllByRole('radio')).toHaveLength(2)
  })

  it.each(['cancelled', 'skipped'] as const)('does not present a draft as a %s answer', (state) => {
    const data = item({ ...request(), state })
    data.uiState = {
      answers: { scope: { questionId: 'scope', selected: [], text: '未提交草稿' } },
      page: 0,
      touched: true,
      collapsed: false,
    }
    render(<QuestionCard item={data} />)
    expect(screen.queryByText(/未提交草稿|回答已提交/)).toBeNull()
  })
  it('restores accepted answers without a local draft', () => {
    const q = request()
    q.state = 'submitted'
    q.answers = [{ questionId: 'scope', selected: ['a'], text: '优先接口' }]
    render(<QuestionCard item={item(q)} />)
    fireEvent.click(screen.getByRole('button', { name: '查看回答' }))
    expect(screen.getByText('前端；优先接口')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '跳过此题' })).toBeNull()
  })
  it('submits earlier answers with a skipped placeholder and removes all editing controls', async () => {
    const q = request()
    q.questions.push({ ...q.questions[0], id: 'detail', title: '详细程度' })
    render(<QuestionCard item={item(q)} />)
    fireEvent.keyDown(screen.getByRole('region'), { key: '2' })
    fireEvent.keyDown(screen.getByRole('region'), { key: 'ArrowRight' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '跳过此题' }))
    })
    fireEvent.click(screen.getByRole('button', { name: '查看回答' }))
    expect(screen.getByText('后端')).toBeInTheDocument()
    expect(screen.getByText('未选择')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提交' })).toBeNull()
  })
  it.each([false, true])('将跳过与进度放在翻页操作左侧（悬浮：%s）', (floating) => {
    const q = request()
    q.deadline = undefined
    q.questions.push({ ...q.questions[0], id: 'detail', title: '详细程度' })
    render(<QuestionCard item={item(q)} floating={floating} />)

    const skip = screen.getByRole('button', { name: '跳过此题' })
    const progress = screen.getByRole('progressbar')
    const next = screen.getByRole('button', { name: '下一题' })
    const left = skip.parentElement
    const right = next.parentElement
    expect(left).toContainElement(progress)
    expect(left?.nextElementSibling).toBe(right)
    expect(progress).toHaveAttribute('aria-valuenow', '1')

    fireEvent.click(next)
    expect(progress).toHaveAttribute('aria-valuenow', '2')
    expect(right).toContainElement(screen.getByRole('button', { name: '上一题' }))
    expect(right).toContainElement(screen.getByRole('button', { name: '提交' }))
    fireEvent.click(screen.getByRole('button', { name: '上一题' }))
    fireEvent.click(skip)
    expect(progress).toHaveAttribute('aria-valuenow', '2')
  })
  it('preserves the receipt ID and permits retry after a failed submission', async () => {
    const q = request()
    q.touched = true
    send.mockRejectedValueOnce(new Error('连接中断'))
    render(<QuestionCard item={item(q)} />)
    fireEvent.click(screen.getByRole('radio', { name: /后端/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    expect(screen.getByText('Error: 连接中断')).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '提交' }))
    })
    const attempts = send.mock.calls.filter((call) => call[1].IsFreeInput)
    expect(attempts).toHaveLength(2)
    expect(JSON.parse(attempts[0][1].UserInteraction).id).toBe(JSON.parse(attempts[1][1].UserInteraction).id)
    expect(screen.getByText('已回答')).toBeInTheDocument()
  })
  it('supports multi-select and keyboard focus with project controls', () => {
    const q = request()
    q.questions[0].multiple = true
    render(<QuestionCard item={item(q)} />)
    const region = screen.getByRole('region')
    fireEvent.keyDown(region, { key: '1' })
    fireEvent.keyDown(region, { key: '2' })
    expect(screen.getAllByRole('checkbox').every((input) => (input as HTMLInputElement).checked)).toBe(true)
    fireEvent.keyDown(region, { key: 'ArrowDown' })
    expect(screen.getAllByRole('checkbox')[0]).toHaveFocus()
    fireEvent.keyDown(screen.getAllByRole('checkbox')[0], { key: 'ArrowDown' })
    expect(screen.getAllByRole('checkbox')[1]).toHaveFocus()
  })
  it('expires untouched requests and allows reopening', async () => {
    vi.useFakeTimers()
    render(<QuestionCard item={item()} />)
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    expect(send.mock.calls.some((call) => call[1].SyncJsonInput?.includes('expire'))).toBe(true)
    expect(screen.getByText('展开问题')).toBeTruthy()
  })
})
