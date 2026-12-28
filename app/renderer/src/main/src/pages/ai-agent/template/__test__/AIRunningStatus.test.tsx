import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChatStore } from '@/pages/ai-re-act/hooks/chatStore'
import { DefaultPlanItemDetailsData } from '@/pages/ai-re-act/hooks/defaultConstant'
import { AITaskStatus } from '@/pages/ai-re-act/hooks/grpcApi'
import type { AIExecutionStrategy } from '@/pages/ai-re-act/hooks/grpcApi'
import AIRunningStatus from '../AIRunningStatus/AIRunningStatus'
import styles from '../AIRunningStatus/AIRunningStatus.module.scss'
import emiter from '@/utils/eventBus/eventBus'

let store: ReturnType<typeof createChatStore>
let savedStrategy: AIExecutionStrategy
const meta = { syncIDMap: new Map<string, boolean>() }
const { onSend, setSetting, currentSessionId } = vi.hoisted(() => ({
  onSend: vi.fn(),
  setSetting: vi.fn(),
  currentSessionId: vi.fn(),
}))
vi.mock('@/pages/ai-agent/useContext/useDispatcher', () => ({ default: () => ({ onSend, setSetting }) }))
vi.mock('@/pages/ai-agent/useContext/useStore', () => ({
  default: () => ({
    activeChat: { SessionID: currentSessionId() },
    setting: { Strategy: savedStrategy },
  }),
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: currentSessionId }))
vi.mock('../AIRunningStatus/AIRunningStatus.module.scss', () => ({
  default: { dot: 'dot', round: 'round', time: 'time', review: 'review' },
}))
const serverTime = 1795413600
const initialPolicy = {
  server_time: serverTime,
  multi_agent: { enabled: true, effective: true, max_concurrency: 6, prefer_dispatch: false },
  goal: {
    enabled: true,
    effective: true,
    min_iterations: 0,
    acceptance_criteria: '',
    time_limit: { mode: 'deadline', configured_duration_seconds: 3600, deadline_at: 1795415400 },
  },
}
const rawData = {
  agentPolicySnapshot: initialPolicy as typeof initialPolicy | undefined,
  agentPolicySnapshotReceivedAtMs: 0,
  pendingGoalDurationSeconds: undefined as number | undefined,
}
const execution = { ...DefaultPlanItemDetailsData.execution, status: 'processing', execution_seconds: 756 }
const snapshot = { revision: 1, updated_at: 1, background_processes: [], execution }
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store,
  useCurrentRawData: () => rawData,
  useCurrentMeta: () => meta,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
  }),
}))

beforeEach(() => {
  meta.syncIDMap.clear()
  onSend.mockReset().mockReturnValue(true)
  setSetting.mockClear()
  currentSessionId.mockReturnValue('running-session')
  savedStrategy = { EnableMultiAgent: true, MaxSubAgents: 6 }
  store = createChatStore()
  store.setState({ execute: true })
  store.getState().updateCurrentChatStatus({ status: AITaskStatus.inProgress })
  rawData.agentPolicySnapshot = initialPolicy
  rawData.pendingGoalDurationSeconds = undefined
  rawData.agentPolicySnapshotReceivedAtMs = performance.now()
})

it.each([
  [59, '59s'],
  [60, '1m0s'],
  [3599, '59m59s'],
  [3600, '1h0m'],
  [2 * 3600 + 30 * 60 + 43, '2h30m'],
  [86400, '1d0h'],
  [86400 + 2 * 3600 + 30 * 60 + 43, '1d2h'],
] as const)('shows at most two elapsed units on the badge for %i seconds', (seconds, expected) => {
  store.setState({
    sessionSnapshot: { ...snapshot, current_round: 2, execution: { ...execution, execution_seconds: seconds } },
  })
  render(<AIRunningStatus />)
  const trigger = screen.getByRole('button', { name: `AIRunningStatus.label 2 ${expected}` })
  expect(trigger).toHaveTextContent(new RegExp(`· ${expected}$`))
})

it('ticks from execution_seconds independently of the goal deadline and its adjustments', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    rawData.agentPolicySnapshot = { ...initialPolicy, server_time: initialPolicy.goal.time_limit.deadline_at - 3541 }
    rawData.agentPolicySnapshotReceivedAtMs = performance.now()
    store.setState({ sessionSnapshot: { ...snapshot, current_round: 1 }, sessionSnapshotReceivedAtMs: Date.now() })
    const view = render(<AIRunningStatus />)
    const trigger = screen.getByRole('button', { name: 'AIRunningStatus.label 1 12m36s' })
    expect(trigger).toHaveAttribute('data-ai-running-status')
    expect(trigger.querySelector(':scope > span > [aria-hidden="true"] > .anticon svg')).toBeInTheDocument()
    expect(trigger).toHaveTextContent('· 12m36s')
    fireEvent.click(trigger)
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/59m1s$/)
    expect(screen.queryByRole('progressbar')).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(trigger).toHaveTextContent('· 12m37s')
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/59m0s$/)
    act(() => {
      rawData.agentPolicySnapshot = { ...initialPolicy, server_time: initialPolicy.goal.time_limit.deadline_at - 1 }
      rawData.agentPolicySnapshotReceivedAtMs = performance.now()
      store.getState().updateStateCount('agentPolicySnapshotUpdate')
    })
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/1s$/)
    const shorten = screen.getByRole('button', { name: '-15m' })
    expect(shorten).toBeEnabled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    const reached = screen.getByText('AIRunningStatus.targetReached')
    expect(
      reached.parentElement?.querySelector('[aria-hidden="true"] svg, svg[aria-hidden="true"]'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^AIRunningStatus.workSchedule/)).toBeNull()
    expect(shorten).toBeDisabled()
    fireEvent.click(shorten)
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '+15m' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'AIRunningStatus.stopAfterRound' })).toBeEnabled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(reached).toBeVisible()
    expect(trigger).toHaveTextContent('· 12m39s')
    act(() => {
      const deadline = initialPolicy.goal.time_limit.deadline_at
      rawData.agentPolicySnapshot = {
        ...initialPolicy,
        server_time: deadline + 1,
        goal: {
          ...initialPolicy.goal,
          time_limit: {
            ...initialPolicy.goal.time_limit,
            deadline_at: deadline + 900,
          },
        },
      }
      rawData.agentPolicySnapshotReceivedAtMs = performance.now()
      store.getState().updateStateCount('agentPolicySnapshotUpdate')
    })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText('AIRunningStatus.targetReached')).toBeNull()
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/14m59s$/)
    expect(shorten).toBeEnabled()
    view.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('calculates current round time from current_round_start_at instead of accumulated execution_seconds', () => {
  vi.useFakeTimers()
  try {
    const roundStartAt = Math.floor(Date.now() / 1000) - 95
    store.setState({
      sessionSnapshot: {
        ...snapshot,
        current_round: 3,
        current_round_start_at: roundStartAt,
        execution: { ...execution, execution_seconds: 9999 },
      },
      sessionSnapshotReceivedAtMs: Date.now() - 60000,
    })
    render(<AIRunningStatus />)
    const trigger = screen.getByRole('button', { name: 'AIRunningStatus.label 3 1m35s' })
    expect(trigger).toHaveTextContent(/· 1m35s$/)
    act(() => vi.advanceTimersByTime(1000))
    expect(trigger).toHaveTextContent(/· 1m36s$/)
  } finally {
    vi.useRealTimers()
  }
})

it('does not fall back to accumulated execution time when current_round_start_at is zero', () => {
  store.setState({
    sessionSnapshot: {
      ...snapshot,
      current_round: 2,
      current_round_start_at: 0,
    },
  })
  render(<AIRunningStatus />)
  const trigger = screen.getByRole('button', { name: 'AIRunningStatus.label 2 —' })
  expect(trigger).toHaveTextContent(/· —$/)
  expect(trigger).not.toHaveTextContent('12m36s')
})

it('hides a stale processing snapshot when the current task already finished', () => {
  store.setState({
    sessionSnapshot: snapshot,
    currentChatStatus: {
      questionID: 'question',
      coordinatorId: '',
      status: AITaskStatus.success,
    },
  })
  render(<AIRunningStatus />)
  expect(screen.queryByRole('status')).toBeNull()
})

it('keeps the running status visible while waiting for the first reply', () => {
  store.setState({
    sessionSnapshot: snapshot,
    pendingReply: true,
    currentChatStatus: {
      questionID: '',
      coordinatorId: '',
      status: AITaskStatus.created,
    },
  })
  render(<AIRunningStatus />)
  expect(screen.getByRole('status')).toBeInTheDocument()
})

it('recalibrates elapsed time when only the snapshot receipt timestamp changes', () => {
  vi.useFakeTimers()
  try {
    rawData.agentPolicySnapshotReceivedAtMs = performance.now()
    const receive = (seconds?: number) =>
      act(() => {
        store.setState({
          sessionSnapshot: { ...snapshot, current_round: 1, execution: { ...execution, execution_seconds: seconds } },
          sessionSnapshotReceivedAtMs: Date.now(),
        })
      })
    receive(10)
    const view = render(<AIRunningStatus />)
    const trigger = screen.getByRole('button', { name: /^AIRunningStatus.label 1 / })
    expect(trigger).toHaveTextContent(/· 10s$/)
    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(trigger).toHaveTextContent(/· 12s$/)
    act(() => {
      store.setState({ sessionSnapshotReceivedAtMs: Date.now() })
    })
    expect(trigger).toHaveTextContent(/· 10s$/)
    act(() => {
      vi.advanceTimersByTime(999)
    })
    expect(trigger).toHaveTextContent(/· 10s$/)
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(trigger).toHaveTextContent(/· 11s$/)
    receive(30)
    expect(trigger).toHaveTextContent(/· 30s$/)
    receive(0)
    expect(trigger).toHaveTextContent(/· 0s$/)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(trigger).toHaveTextContent(/· 1s$/)
    receive()
    expect(trigger).toHaveTextContent(/· —$/)
    view.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('counts down across forward and backward system clock changes, including while unmounted', () => {
  vi.useFakeTimers()
  try {
    rawData.agentPolicySnapshotReceivedAtMs = performance.now()
    store.setState({ sessionSnapshot: snapshot })
    const view = render(<AIRunningStatus />)
    const openPanel = () => fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.state/ }))
    openPanel()
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/30m0s$/)
    act(() => {
      vi.setSystemTime(Date.now() + 600000)
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/29m59s$/)
    view.unmount()
    vi.setSystemTime(Date.now() - 1200000)
    vi.advanceTimersByTime(2000)
    const resumed = render(<AIRunningStatus />)
    openPanel()
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/29m57s$/)
    resumed.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it.each([
  [new Date(2026, 10, 26, 23, 29, 42), '23:29', '29m42s'],
  [new Date(2026, 10, 26, 23, 59, 59), '23:59', '59m59s'],
  [new Date(2026, 10, 27, 0), 'AIRunningStatus.tomorrow 00：00：00', '1h0m0s'],
  [new Date(2026, 10, 27, 3, 15, 20), 'AIRunningStatus.tomorrow 03：15：20', '4h15m20s'],
  [new Date(2026, 10, 27, 4), 'AIRunningStatus.tomorrow 04：00：00', '5h0m0s'],
  [new Date(2026, 10, 27, 4, 0, 1), 'AIRunningStatus.tomorrow 04：00：01', undefined],
  [new Date(2026, 10, 28, 1, 2, 3), 'AIRunningStatus.dayAfterTomorrow 01：02：03', undefined],
  [new Date(2026, 10, 29, 0), 'AIRunningStatus.monthDay 11 29', undefined],
  [new Date(2026, 11, 1, 0), 'AIRunningStatus.monthDay 12 1', undefined],
] as const)('formats the calendar deadline and remaining duration for %s', (deadline, expectedDeadline, remaining) => {
  const now = new Date(2026, 10, 26, 23).getTime() / 1000
  rawData.agentPolicySnapshot = {
    ...initialPolicy,
    server_time: now,
    goal: {
      ...initialPolicy.goal,
      time_limit: {
        mode: 'deadline',
        configured_duration_seconds: 10800,
        deadline_at: deadline.getTime() / 1000,
      },
    },
  }
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.state/ }))
  const summary = remaining
    ? `AIRunningStatus.workSchedule ${expectedDeadline} ${remaining}`
    : `AIRunningStatus.workUntil ${expectedDeadline}`
  expect(screen.getByText(summary)).toBeInTheDocument()
})

it('switches the open panel deadline from tomorrow to today at midnight', () => {
  vi.useFakeTimers()
  try {
    const now = new Date(2026, 11, 31, 23, 59, 59).getTime() / 1000
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      server_time: now,
      goal: {
        ...initialPolicy.goal,
        time_limit: { ...initialPolicy.goal.time_limit, deadline_at: now + 120 },
      },
    }
    rawData.agentPolicySnapshotReceivedAtMs = performance.now()
    store.setState({ sessionSnapshot: snapshot })
    const view = render(<AIRunningStatus />)
    fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.state/ }))
    expect(screen.getByText(/^AIRunningStatus.workSchedule AIRunningStatus.tomorrow/)).toHaveTextContent(/2m0s$/)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText(/^AIRunningStatus.workSchedule 00:01 /)).toHaveTextContent(/1m59s$/)
    view.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('updates the panel countdown while the badge displays only elapsed time after deadline adjustments', () => {
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.state/ }))
  for (const [adjustment, remaining] of [
    [0, '30m0s'],
    [900, '45m0s'],
    [0, '30m0s'],
  ] as const) {
    act(() => {
      rawData.agentPolicySnapshot = {
        ...initialPolicy,
        goal: {
          ...initialPolicy.goal,
          time_limit: {
            ...initialPolicy.goal.time_limit,
            deadline_at: initialPolicy.goal.time_limit.deadline_at + adjustment,
          },
        },
      }
      store.getState().updateStateCount('agentPolicySnapshotUpdate')
    })
    expect(screen.getByRole('button', { name: /^AIRunningStatus.state/ })).toHaveTextContent(/12m36s$/)
    expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(remaining)
  }
})

it('uses the adjusted deadline in the first policy snapshot after reconnecting', () => {
  const limit = initialPolicy.goal.time_limit
  rawData.agentPolicySnapshot = {
    ...initialPolicy,
    goal: { ...initialPolicy.goal, time_limit: { ...limit, deadline_at: limit.deadline_at + 900 } },
  }
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const trigger = screen.getByRole('button', { name: /^AIRunningStatus.state/ })
  expect(trigger).toHaveTextContent(/12m36s$/)
  expect(trigger).not.toHaveTextContent('/')
  fireEvent.click(trigger)
  expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toHaveTextContent(/45m0s$/)
  expect(screen.queryByText(/AIRunningStatus.limit/)).toBeNull()
  expect(screen.queryByRole('progressbar')).toBeNull()
})

it('includes time since snapshot receipt after remount, even past the deadline', () => {
  vi.useFakeTimers()
  try {
    rawData.agentPolicySnapshotReceivedAtMs = performance.now()
    store.setState({ sessionSnapshot: { ...snapshot, current_round: 1 }, sessionSnapshotReceivedAtMs: Date.now() })
    const initial = render(<AIRunningStatus />)
    initial.unmount()

    vi.advanceTimersByTime(10000)
    const resumed = render(<AIRunningStatus />)
    expect(screen.getByRole('button', { name: 'AIRunningStatus.label 1 12m46s' })).toBeInTheDocument()
    resumed.unmount()

    vi.advanceTimersByTime(1795000)
    const expired = render(<AIRunningStatus />)
    expect(screen.getByRole('button', { name: 'AIRunningStatus.label 1 42m41s' })).toBeInTheDocument()
    expired.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('opens and closes the deadline preview once the policy snapshot arrives', async () => {
  rawData.agentPolicySnapshot = undefined
  store.setState({ sessionSnapshot: { ...snapshot, current_round: 5 } })
  const focusInput = vi.fn()
  render(
    <div onClick={focusInput}>
      <AIRunningStatus />
    </div>,
  )
  expect(screen.getByRole('status')).toHaveTextContent(/^AIRunningStatus.round 5\s*· 12m36s$/)
  fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.label 5 / }))
  await waitFor(() => expect(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' })).toBeVisible())
  expect(screen.queryByText('AIRunningStatus.title')).toBeNull()
  act(() => {
    rawData.agentPolicySnapshot = initialPolicy
    store.getState().updateStateCount('agentPolicySnapshotUpdate')
  })
  const trigger = screen.getByRole('button', { name: /^AIRunningStatus.label 5 / })
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(onSend).not.toHaveBeenCalled()
  fireEvent.click(trigger)
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toBeVisible())
  const extend = within(screen.getByRole('group', { name: 'AIRunningStatus.extend' }))
  const shorten = within(screen.getByRole('group', { name: 'AIRunningStatus.shorten' }))
  expect(extend.getAllByRole('button').map((item) => item.textContent)).toEqual([
    '+15m',
    '+30m',
    '+1h',
    'AIRunningStatus.unlimited',
  ])
  expect(shorten.getAllByRole('button').map((item) => item.textContent)).toEqual([
    '-15m',
    'AIRunningStatus.stopAfterRound',
  ])
  const option = extend.getByRole('button', { name: '+1h' })
  fireEvent.click(option)
  expect(focusInput).not.toHaveBeenCalled()
  fireEvent.keyDown(option, { key: 'Escape' })
  await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'))
})

it.each([
  ['+15m', { Action: 'AI_GOAL_TIME_ACTION_EXTEND', ExtendSeconds: 900 }],
  ['+30m', { Action: 'AI_GOAL_TIME_ACTION_EXTEND', ExtendSeconds: 1800 }],
  ['+1h', { Action: 'AI_GOAL_TIME_ACTION_EXTEND', ExtendSeconds: 3600 }],
  ['AIRunningStatus.unlimited', { Action: 'AI_GOAL_TIME_ACTION_NEVER_ENDING' }],
  ['-15m', { Action: 'AI_GOAL_TIME_ACTION_EXTEND', ExtendSeconds: -900 }],
  ['AIRunningStatus.stopAfterRound', { Action: 'AI_GOAL_TIME_ACTION_DISABLE' }],
] as const)('sends %s immediately, then requests a policy snapshot with a SyncID', (name, patch) => {
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.state/ }))
  fireEvent.click(screen.getByRole('button', { name }))
  expect(onSend).toHaveBeenNthCalledWith(1, {
    token: 'running-session',
    type: '',
    params: { IsConfigHotpatch: true, HotpatchType: 'GoalTime', GoalTimePatch: patch },
  })
  expect(onSend).toHaveBeenNthCalledWith(2, {
    token: 'running-session',
    type: '',
    params: { IsSyncMessage: true, SyncType: 'agent_policy_snapshot_sync', SyncID: expect.any(String) },
  })
  expect(onSend).toHaveBeenCalledTimes(2)
  if (patch.Action === 'AI_GOAL_TIME_ACTION_NEVER_ENDING') expect(rawData.pendingGoalDurationSeconds).toBe(-1)
  if (patch.Action === 'AI_GOAL_TIME_ACTION_DISABLE') expect(rawData.pendingGoalDurationSeconds).toBe(0)
})

it('keeps adjustments disabled across reopening until the matching sync receipt arrives', async () => {
  onSend.mockImplementation(({ params }) => {
    if (params.SyncID) {
      meta.syncIDMap.set(params.SyncID, true)
      store.getState().updateStateCount('syncIDUpdate')
    }
    return true
  })
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const trigger = screen.getByRole('button', { name: /^AIRunningStatus.state/ })
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: '+15m' }))
  const syncId = onSend.mock.calls[1][0].params.SyncID
  expect(screen.getByRole('button', { name: '+15m' })).toBeDisabled()
  fireEvent.click(trigger)
  fireEvent.click(trigger)
  const other = screen.getByRole('button', { name: '-15m' })
  expect(other).toBeDisabled()
  fireEvent.click(other)
  expect(onSend).toHaveBeenCalledTimes(2)
  act(() => store.getState().updateStateCount('syncIDUpdate'))
  expect(other.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true')
  act(() => {
    meta.syncIDMap.delete(syncId)
    store.getState().updateStateCount('syncIDUpdate')
  })
  await waitFor(() => expect(other).toBeEnabled())
  expect(other.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'false')
})

it.each(['deadline', 'never_ending', 'disabled'])(
  'opens the duration picker when Goal is off in %s mode and preserves the elapsed time',
  async (mode) => {
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: { ...initialPolicy.goal, enabled: false, time_limit: { ...initialPolicy.goal.time_limit, mode } },
    }
    store.setState({ sessionSnapshot: { ...snapshot, current_round: 0 } })
    render(<AIRunningStatus />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(/^AIRunningStatus.round 0\s*· 12m36s$/)
    expect(within(status).getByText('AIRunningStatus.round 0')).toHaveClass(styles.round)
    expect(within(status).getByText('·')).toHaveClass(styles.round)
    expect(within(status).getByText(/12m36s$/)).not.toHaveClass(styles.time)
    const trigger = within(status).getByRole('button')
    expect(trigger.firstElementChild?.firstElementChild).toHaveClass(styles.dot)
    fireEvent.click(trigger)
    await waitFor(() => expect(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' })).toBeVisible())
    expect(screen.queryByText('AIRunningStatus.title')).toBeNull()
    fireEvent.click(trigger)
    expect(onSend).not.toHaveBeenCalled()
    expect(setSetting).not.toHaveBeenCalled()
  },
)

it('submits the duration once when Escape closes the picker from the trigger', () => {
  rawData.agentPolicySnapshot = { ...initialPolicy, goal: { ...initialPolicy.goal, enabled: false } }
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const trigger = within(screen.getByRole('status')).getByRole('button')
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: '30m' }))
  expect(onSend).not.toHaveBeenCalled()

  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Escape', keyCode: 27 })

  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(onSend).toHaveBeenCalledOnce()
  expect(onSend.mock.calls[0][0].params.Params.Strategy.GoalDurationSeconds).toBe(1800)
  expect(setSetting).toHaveBeenCalledOnce()
})

it('closes the duration picker and submits once when Escape is pressed on a preset', () => {
  rawData.agentPolicySnapshot = undefined
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const trigger = within(screen.getByRole('status')).getByRole('button')
  fireEvent.click(trigger)
  const preset = screen.getByRole('button', { name: '30m' })
  preset.focus()
  fireEvent.click(preset)
  expect(onSend).not.toHaveBeenCalled()
  fireEvent.keyDown(preset, { key: 'Escape', keyCode: 27 })
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(onSend).toHaveBeenCalledOnce()
  expect(onSend.mock.calls[0][0].params.Params.Strategy.GoalDurationSeconds).toBe(1800)
})

it('ticks the elapsed time in a non-deadline status and keeps only the round when elapsed time is unavailable', () => {
  vi.useFakeTimers()
  try {
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: { ...initialPolicy.goal, time_limit: { ...initialPolicy.goal.time_limit, mode: 'not_started' } },
    }
    const withRound = { ...snapshot, current_round: 5 }
    store.setState({ sessionSnapshot: withRound, sessionSnapshotReceivedAtMs: Date.now() })
    render(<AIRunningStatus />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(/· 12m36s$/)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(status).toHaveTextContent(/· 12m37s$/)

    act(() => {
      store.setState({ sessionSnapshot: { ...withRound, execution: { ...execution, execution_seconds: undefined } } })
    })
    expect(status).toHaveTextContent(/AIRunningStatus.round 5$/)
    act(() => store.setState({ sessionSnapshot: snapshot, sessionSnapshotReceivedAtMs: Date.now() }))
    expect(status).toHaveTextContent('12m36s')
    fireEvent.click(within(status).getByRole('button'))
    expect(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' })).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

it('shows duration presets after the policy snapshot confirms unlimited', async () => {
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const trigger = screen.getByRole('button', { name: 'AIRunningStatus.state 12m36s' })
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: 'AIRunningStatus.unlimited' }))
  expect(screen.queryByText('AIRunningStatus.resetDurationHint')).toBeNull()
  expect(onSend).toHaveBeenCalledTimes(2)

  act(() => {
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: {
        ...initialPolicy.goal,
        effective: true,
        time_limit: { mode: 'never_ending', configured_duration_seconds: -1, deadline_at: 0 },
      },
    }
    store.getState().updateStateCount('agentPolicySnapshotUpdate')
  })
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText('AIRunningStatus.resetDurationHint')).toBeInTheDocument()
  const durationOptions = within(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' }))
  expect(durationOptions.getAllByRole('button').map((button) => button.textContent)).toEqual([
    '30m',
    '1h',
    '3h',
    'AIMilkdownModeSlash.durationNever',
    'AIRunModeSelect.customDuration',
  ])
  expect(durationOptions.getByRole('button', { name: 'AIMilkdownModeSlash.durationNever' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(screen.queryByRole('button', { name: 'AIMilkdownModeSlash.minIterations' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'AIMilkdownModeSlash.acceptance' })).toBeNull()
  expect(screen.queryByRole('group', { name: 'AIRunningStatus.extend' })).toBeNull()

  const thirtyMinutes = durationOptions.getByRole('button', { name: '30m' })
  await waitFor(() => expect(thirtyMinutes).toBeEnabled())
  fireEvent.click(thirtyMinutes)
  expect(onSend).toHaveBeenNthCalledWith(3, {
    token: 'running-session',
    type: '',
    params: {
      IsConfigHotpatch: true,
      HotpatchType: 'GoalTime',
      GoalTimePatch: expect.objectContaining({
        Action: 'AI_GOAL_TIME_ACTION_SET_DURATION',
        DurationSeconds: 1800,
      }),
    },
  })
  expect(onSend.mock.calls[2][0].params).not.toHaveProperty('Params')
  expect(onSend).toHaveBeenNthCalledWith(4, {
    token: 'running-session',
    type: '',
    params: {
      IsSyncMessage: true,
      SyncType: 'agent_policy_snapshot_sync',
      SyncID: expect.any(String),
    },
  })
  expect(setSetting).not.toHaveBeenCalled()
})

it('restores the original 1h after removing the time limit without changing the saved strategy', async () => {
  savedStrategy = { ...savedStrategy, EnableGoalMode: true, GoalDurationSeconds: 3600 }
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  fireEvent.click(within(screen.getByRole('status')).getByRole('button'))
  fireEvent.click(screen.getByRole('button', { name: 'AIRunningStatus.stopAfterRound' }))
  expect(rawData.pendingGoalDurationSeconds).toBe(0)

  act(() => {
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: {
        ...initialPolicy.goal,
        effective: false,
        time_limit: { mode: 'disabled', configured_duration_seconds: 0, deadline_at: 0 },
      },
    }
    rawData.pendingGoalDurationSeconds = undefined
    store.getState().updateStateCount('agentPolicySnapshotUpdate')
  })

  expect(screen.getByText('AIRunningStatus.timeLimitRemoved')).toBeInTheDocument()
  const oneHour = screen.getByRole('button', { name: '1h' })
  await waitFor(() => expect(oneHour).toBeEnabled())
  expect(oneHour).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(oneHour)
  expect(onSend).toHaveBeenCalledTimes(4)
  expect(onSend).toHaveBeenNthCalledWith(3, {
    token: 'running-session',
    type: '',
    params: {
      IsConfigHotpatch: true,
      HotpatchType: 'GoalTime',
      GoalTimePatch: { Action: 'AI_GOAL_TIME_ACTION_SET_DURATION', DurationSeconds: 3600 },
    },
  })
  expect(onSend.mock.calls[3][0].params.SyncType).toBe('agent_policy_snapshot_sync')
  expect(setSetting).not.toHaveBeenCalled()
})

describe.each([
  ['iterations', 3, ''],
  ['acceptance', 0, '完成验收条件'],
] as const)('a %s Goal without a time limit', (_, minIterations, acceptanceCriteria) => {
  beforeEach(() => {
    savedStrategy = {
      ...savedStrategy,
      EnableGoalMode: true,
      GoalMinIterations: minIterations,
      GoalAcceptanceCriteria: acceptanceCriteria,
      GoalDurationSeconds: 0,
    }
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: {
        ...initialPolicy.goal,
        min_iterations: minIterations,
        acceptance_criteria: acceptanceCriteria,
        time_limit: { mode: 'disabled', configured_duration_seconds: 0, deadline_at: 0 },
      },
    }
    store.setState({ sessionSnapshot: snapshot })
  })

  it('opens the duration picker and switches the complete strategy on close', () => {
    render(<AIRunningStatus />)
    const trigger = within(screen.getByRole('status')).getByRole('button')
    fireEvent.click(trigger)
    expect(screen.queryByText('AIRunningStatus.timeLimitRemoved')).toBeNull()
    expect(screen.queryByText('AIRunningStatus.title')).toBeNull()
    const options = within(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' }))
    fireEvent.click(options.getByRole('button', { name: '30m' }))
    expect(onSend).not.toHaveBeenCalled()
    expect(setSetting).not.toHaveBeenCalled()
    fireEvent.mouseDown(document.body)
    const nextStrategy = {
      ...savedStrategy,
      GoalMinIterations: 0,
      GoalAcceptanceCriteria: '',
      GoalDurationSeconds: 1800,
    }
    expect(onSend).toHaveBeenCalledExactlyOnceWith({
      token: 'running-session',
      type: '',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: 'ExecutionStrategy',
        Params: { Strategy: nextStrategy },
        GoalTimePatch: { Action: 'AI_GOAL_TIME_ACTION_SET_DEADLINE', DeadlineUnix: expect.any(Number) },
      },
    })
    expect(setSetting).toHaveBeenCalledOnce()
    expect(setSetting.mock.calls[0][0]({ Strategy: savedStrategy })).toEqual({ Strategy: nextStrategy })
  })

  it('keeps the review badge static', () => {
    store.setState({ currentReviewDetail: { token: 'review', renderNum: 1 } })
    render(<AIRunningStatus />)
    const badge = screen.getByRole('status')
    expect(badge).toHaveClass(styles.review)
    expect(within(badge).queryByRole('button')).toBeNull()
    fireEvent.click(badge)
    expect(screen.queryByRole('group', { name: 'AIMilkdownModeSlash.duration' })).toBeNull()
    expect(screen.queryByText('AIRunningStatus.timeLimitRemoved')).toBeNull()
    expect(onSend).not.toHaveBeenCalled()
  })
})

it('opens the duration picker for a deadline when configured duration is zero', () => {
  rawData.agentPolicySnapshot = {
    ...initialPolicy,
    goal: {
      ...initialPolicy.goal,
      enabled: true,
      effective: false,
      time_limit: { ...initialPolicy.goal.time_limit, configured_duration_seconds: 0 },
    },
  }
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent(/^AIRunningStatus.state[\s\S]*12m36s$/)
  const trigger = within(status).getByRole('button')
  fireEvent.click(trigger)
  const options = within(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' }))
  expect(screen.queryByText('AIRunningStatus.title')).toBeNull()
  fireEvent.click(options.getByRole('button', { name: '30m' }))
  fireEvent.click(options.getByRole('button', { name: 'AIRunModeSelect.customDuration' }))
  const minutes = screen.getByLabelText('AIRunModeSelect.durationMinutes')
  expect(minutes).toHaveDisplayValue('30')
  fireEvent.change(minutes, { target: { value: '45' } })
  fireEvent.keyDown(minutes, { key: 'Enter' })
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(onSend).not.toHaveBeenCalled()
  expect(setSetting).not.toHaveBeenCalled()
  fireEvent.mouseDown(document.body)
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(onSend).toHaveBeenCalledExactlyOnceWith({
    token: 'running-session',
    type: '',
    params: {
      IsConfigHotpatch: true,
      HotpatchType: 'ExecutionStrategy',
      Params: {
        Strategy: {
          EnableMultiAgent: true,
          MaxSubAgents: 6,
          EnableGoalMode: true,
          GoalMinIterations: 0,
          GoalAcceptanceCriteria: '',
          GoalDurationSeconds: 2700,
        },
      },
      GoalTimePatch: { Action: 'AI_GOAL_TIME_ACTION_SET_DEADLINE', DeadlineUnix: expect.any(Number) },
    },
  })
  expect(setSetting).toHaveBeenCalledOnce()
})

it('shows elapsed time and the deadline preview without a round', async () => {
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  const trigger = screen.getByRole('button', { name: 'AIRunningStatus.state 12m36s' })
  expect(trigger).toHaveTextContent('12m36s')
  expect(trigger).not.toHaveTextContent(/AIRunningStatus.round|—|·/)
  fireEvent.click(trigger)
  await waitFor(() => expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toBeVisible())
  expect(screen.queryByText(/^AIRunningStatus.round/)).toBeNull()
})

it('keeps the deadline preview available when the remaining time cannot be calculated', async () => {
  rawData.agentPolicySnapshot = { ...initialPolicy, goal: { ...initialPolicy.goal, effective: false } }
  store.setState({ sessionSnapshot: snapshot })
  render(<AIRunningStatus />)
  fireEvent.click(screen.getByRole('button', { name: 'AIRunningStatus.state 12m36s' }))
  expect(screen.getByText('AIRunningStatus.remaining').nextElementSibling).toHaveTextContent('—')
  await waitFor(() => expect(screen.getByRole('button', { name: '+15m' })).toBeVisible())
})

it('keeps the open preview and elapsed clock when a running round enters and leaves review', () => {
  vi.useFakeTimers()
  try {
    store.setState({ sessionSnapshot: { ...snapshot, current_round: 5 }, sessionSnapshotReceivedAtMs: Date.now() })
    render(<AIRunningStatus />)
    const button = screen.getByRole('button', { name: 'AIRunningStatus.label 5 12m36s' })
    fireEvent.click(button)
    act(() => store.setState({ currentReviewDetail: { token: 'review', renderNum: 1 } }))
    expect(screen.getByRole('status')).toHaveClass(styles.review)
    expect(within(button).getByText('SessionSpace.waitingReview')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(button).toHaveAccessibleName('SessionSpace.waitingReview AIRunningStatus.round 5 · 12m37s')
    expect(button).toHaveTextContent(/AIRunningStatus.round 5\s*· 12m37s$/)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    act(() => store.setState({ currentReviewDetail: { token: '', renderNum: 1 } }))
    expect(button).toHaveAccessibleName('AIRunningStatus.label 5 12m37s')
    expect(screen.getByRole('status')).not.toHaveClass(styles.review)
    expect(button).toHaveAttribute('aria-expanded', 'true')
  } finally {
    vi.useRealTimers()
  }
})

it('hides the static review badge on disconnect or task completion even with a stale review token', () => {
  rawData.agentPolicySnapshot = undefined
  store.setState({
    currentReviewDetail: { token: 'review', renderNum: 1 },
    sessionSnapshot: snapshot,
  })
  render(<AIRunningStatus />)
  const badge = screen.getByRole('status', { name: 'SessionSpace.waitingReview 12m36s' })
  expect(badge).toHaveClass(styles.review)
  expect(within(badge).getByText('SessionSpace.waitingReview')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
  act(() => store.setState({ execute: false }))
  expect(screen.queryByRole('status')).toBeNull()
  act(() => store.setState({ execute: true }))
  expect(screen.getByRole('status')).toHaveAccessibleName('SessionSpace.waitingReview 12m36s')
  act(() => store.getState().updateCurrentChatStatus({ status: AITaskStatus.success }))
  expect(screen.queryByRole('status')).toBeNull()
})

it('removes the running status and its open preview on disconnect with a stale processing snapshot', async () => {
  store.setState({ sessionSnapshot: snapshot })
  const { container } = render(<AIRunningStatus />)
  fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.state/ }))
  await waitFor(() => expect(screen.getByText('AIRunningStatus.title')).toBeVisible())

  act(() => store.setState({ execute: false }))

  expect(container).toBeEmptyDOMElement()
  expect(screen.queryByText('AIRunningStatus.title')).not.toBeInTheDocument()
})

it('closes the preview when Goal is disabled and hides the status when execution finishes', async () => {
  store.setState({ sessionSnapshot: { ...snapshot, current_round: 2 } })
  render(<AIRunningStatus />)
  fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.label 2 / }))
  expect(screen.getByText(/^AIRunningStatus.workSchedule/)).toBeInTheDocument()
  act(() => {
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: {
        ...initialPolicy.goal,
        enabled: false,
        time_limit: { ...initialPolicy.goal.time_limit, mode: 'disabled' },
      },
    }
    store.getState().updateStateCount('agentPolicySnapshotUpdate')
  })
  expect(screen.getByRole('status')).toHaveTextContent(/^AIRunningStatus.round 2\s*· 12m36s$/)
  expect(screen.queryByText('AIRunningStatus.title')).toBeNull()
  const trigger = screen.getByRole('button', { name: /^AIRunningStatus.label 2 / })
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(trigger)
  await waitFor(() => expect(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' })).toBeVisible())

  act(() => {
    rawData.agentPolicySnapshot = initialPolicy
    store.getState().updateStateCount('agentPolicySnapshotUpdate')
  })
  expect(screen.getByRole('button', { name: /^AIRunningStatus.label 2 / })).toHaveAttribute('aria-expanded', 'false')
  act(() => {
    store.setState({
      sessionSnapshot: { ...snapshot, current_round: 2, execution: { ...execution, status: 'completed' } },
    })
  })
  expect(screen.queryByRole('status')).toBeNull()
})

describe('setting a finite duration while the goal has no finite limit', () => {
  const emit = vi.spyOn(emiter, 'emit')

  beforeEach(() => {
    emit.mockClear()
    rawData.agentPolicySnapshot = {
      ...initialPolicy,
      goal: {
        ...initialPolicy.goal,
        time_limit: { mode: 'never_ending', configured_duration_seconds: -1, deadline_at: 0 },
      },
    }
    store.setState({ sessionSnapshot: { ...snapshot, current_round: 1 } })
    render(<AIRunningStatus />)
    fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.label/ }))
  })

  const expectDurationHotpatch = (seconds: number) => {
    expect(onSend).toHaveBeenNthCalledWith(1, {
      token: 'running-session',
      type: '',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: 'GoalTime',
        GoalTimePatch: {
          Action: 'AI_GOAL_TIME_ACTION_SET_DURATION',
          DurationSeconds: seconds,
        },
      },
    })
    expect(onSend).toHaveBeenNthCalledWith(2, {
      token: 'running-session',
      type: '',
      params: {
        IsSyncMessage: true,
        SyncType: 'agent_policy_snapshot_sync',
        SyncID: expect.any(String),
      },
    })
    expect(onSend).toHaveBeenCalledTimes(2)
    expect(onSend.mock.calls[0][0].params).not.toHaveProperty('Params')
    expect(onSend.mock.calls[0][0].params.GoalTimePatch).not.toHaveProperty('DeadlineUnix')
    expect(rawData.pendingGoalDurationSeconds).toBe(seconds)
    expect(setSetting).not.toHaveBeenCalled()
    expect(emit).not.toHaveBeenCalled()
  }

  it.each([
    ['30m', 1800],
    ['1h', 3600],
    ['3h', 10800],
  ] as const)('sends %s as a GoalTime-only hotpatch', (label, seconds) => {
    const options = within(screen.getByRole('group', { name: 'AIMilkdownModeSlash.duration' }))
    expect(options.getAllByRole('button').map((button) => button.textContent)).toEqual([
      '30m',
      '1h',
      '3h',
      'AIMilkdownModeSlash.durationNever',
      'AIRunModeSelect.customDuration',
    ])
    fireEvent.click(options.getByRole('button', { name: label }))
    expectDurationHotpatch(seconds)
  })

  it('sets custom hours and minutes with the same GoalTime-only hotpatch', () => {
    fireEvent.click(screen.getByRole('button', { name: 'AIRunModeSelect.customDuration' }))
    expect(screen.getByRole('button', { name: 'AIRunModeSelect.customDuration' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const customRow = within(screen.getByRole('group', { name: 'AIRunModeSelect.customDuration' }))
    const minutes = customRow.getByRole('spinbutton', { name: 'AIRunModeSelect.durationMinutes' })
    const apply = customRow.getByRole('button', { name: 'YakitButton.apply' })
    expect(minutes.compareDocumentPosition(apply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.change(screen.getByRole('spinbutton', { name: 'AIRunModeSelect.durationHours' }), {
      target: { value: '2' },
    })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'AIRunModeSelect.durationMinutes' }), {
      target: { value: '15' },
    })
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.click(apply)
    expectDurationHotpatch(8100)
  })

  it('closes without submitting when no duration was selected', () => {
    fireEvent.click(screen.getByRole('button', { name: /^AIRunningStatus.label/ }))
    expect(onSend).not.toHaveBeenCalled()
    expect(setSetting).not.toHaveBeenCalled()
    expect(emit).not.toHaveBeenCalled()
  })
})
