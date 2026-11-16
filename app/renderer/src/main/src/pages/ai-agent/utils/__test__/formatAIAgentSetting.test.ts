import { describe, expect, it, vi } from 'vitest'
// 先于 utils/index 注册 electron stub：index 会拉 ChatMultiSessionController / yakRunner.utils，顶层 window.require('electron')
import '../../../ai-re-act/hooks/__test__/setupElectron'
// 导入链会经过 aiGlobalLoading → lottie-web，模块加载期探测 canvas，jsdom 不支持
vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))
vi.mock('../../historyChat/utils', async () => await import('../../historyChat/deleteSource'))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({ globalSessionEngine: {} }))
import { formatAIAgentSetting } from '..'
import { AIAgentSettingDefault } from '../../defaultConstant'

describe('formatAIAgentSetting', () => {
  it('defaults to security and only emits the legacy flag as a compatibility mirror', () => {
    expect(AIAgentSettingDefault.AgentMode).toBe('security')
    const { AgentMode: _mode, ...legacySetting } = AIAgentSettingDefault
    expect(formatAIAgentSetting(legacySetting)).toMatchObject({ AgentMode: 'security', CodingMode: false })
    expect(formatAIAgentSetting({ ...legacySetting, CodingMode: true })).toMatchObject({
      AgentMode: 'coding',
      CodingMode: true,
    })
    expect(
      formatAIAgentSetting({
        ...legacySetting,
        AgentMode: 'security',
        CodingMode: true,
        CodingWorkspaceID: 'stale',
        CodingCreateWorktree: true,
      }),
    ).toMatchObject({ AgentMode: 'security', CodingMode: false, CodingWorkspaceID: '', CodingCreateWorktree: false })
  })

  it('SingleModelMode 缺字段时回退默认 false，并保留显式 true', () => {
    const { SingleModelMode: _omit, ...rest } = AIAgentSettingDefault
    expect(formatAIAgentSetting(rest).SingleModelMode).toBe(false)
    expect(formatAIAgentSetting({ ...AIAgentSettingDefault, SingleModelMode: true }).SingleModelMode).toBe(true)
  })

  it('DisableMemoryTriage 缺字段时回退默认 false，避免旧缓存漏传', () => {
    const { DisableMemoryTriage: _omit, ...rest } = AIAgentSettingDefault
    const result = formatAIAgentSetting(rest)
    expect(result.DisableMemoryTriage).toBe(AIAgentSettingDefault.DisableMemoryTriage)
    expect(result.DisableMemoryTriage).toBe(false)
  })

  it('DisableMemoryTriage 显式 true 原样透传到请求参数', () => {
    const result = formatAIAgentSetting({ ...AIAgentSettingDefault, DisableMemoryTriage: true })
    expect(result.DisableMemoryTriage).toBe(true)
  })

  it('DisableMemoryTriage 显式 false 不被默认值改写', () => {
    const result = formatAIAgentSetting({ ...AIAgentSettingDefault, DisableMemoryTriage: false })
    expect(result.DisableMemoryTriage).toBe(false)
  })

  it('Strategy.GoalMinIterations 缺字段时回退默认 0', () => {
    const result = formatAIAgentSetting({
      ...AIAgentSettingDefault,
      Strategy: { EnableGoalMode: true },
    })
    expect(result.Strategy?.GoalMinIterations).toBe(AIAgentSettingDefault.Strategy?.GoalMinIterations)
    expect(result.Strategy?.GoalMinIterations).toBe(0)
  })

  it('Strategy.GoalMinIterations 显式值原样透传', () => {
    const result = formatAIAgentSetting({
      ...AIAgentSettingDefault,
      Strategy: { ...AIAgentSettingDefault.Strategy, GoalMinIterations: 5 },
    })
    expect(result.Strategy?.GoalMinIterations).toBe(5)
  })

  it('Strategy.GoalDurationSeconds 缺字段时回落默认 0', () => {
    const result = formatAIAgentSetting({
      ...AIAgentSettingDefault,
      Strategy: { EnableGoalMode: true },
    })
    expect(result.Strategy?.GoalDurationSeconds).toBe(AIAgentSettingDefault.Strategy?.GoalDurationSeconds)
    expect(result.Strategy?.GoalDurationSeconds).toBe(0)
  })

  it('Strategy.GoalAcceptanceCriteria 缺字段时回落默认空串', () => {
    const result = formatAIAgentSetting({
      ...AIAgentSettingDefault,
      Strategy: { EnableGoalMode: true },
    })
    expect(result.Strategy?.GoalAcceptanceCriteria).toBe(AIAgentSettingDefault.Strategy?.GoalAcceptanceCriteria)
    expect(result.Strategy?.GoalAcceptanceCriteria).toBe('')
  })

  it('Strategy.GoalDurationSeconds / GoalAcceptanceCriteria 显式值原样透传', () => {
    const result = formatAIAgentSetting({
      ...AIAgentSettingDefault,
      Strategy: {
        ...AIAgentSettingDefault.Strategy,
        GoalDurationSeconds: 3600,
        GoalAcceptanceCriteria: '接口 200',
      },
    })
    expect(result.Strategy?.GoalDurationSeconds).toBe(3600)
    expect(result.Strategy?.GoalAcceptanceCriteria).toBe('接口 200')
  })

  it('启动时剥离两个旧上下文阈值', () => {
    const result = formatAIAgentSetting({
      ...AIAgentSettingDefault,
      TimelineContentSizeLimit: 60,
      RuntimeContextSizeLimit: 300,
    })
    expect(result).not.toHaveProperty('TimelineContentSizeLimit')
    expect(result).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(result.AICallTokenLimit).toBe(AIAgentSettingDefault.AICallTokenLimit)
  })

  it('未设置阈值时不添加默认字段', () => {
    expect(formatAIAgentSetting(AIAgentSettingDefault)).not.toHaveProperty('RuntimeContextSizeLimit')
  })

  it('EnableFunctionCallMode 未设置时省略该字段以保留厂商默认语义，显式布尔值原样透传', () => {
    const unset = formatAIAgentSetting(AIAgentSettingDefault)
    expect(unset).not.toHaveProperty('EnableFunctionCallMode')
    expect(
      formatAIAgentSetting({ ...AIAgentSettingDefault, EnableFunctionCallMode: true }).EnableFunctionCallMode,
    ).toBe(true)
    expect(
      formatAIAgentSetting({ ...AIAgentSettingDefault, EnableFunctionCallMode: false }).EnableFunctionCallMode,
    ).toBe(false)
  })
})

it('normalizes coding startup intent without carrying a conflicting selected checkout', () => {
  expect(
    formatAIAgentSetting({
      ...AIAgentSettingDefault,
      AgentMode: 'coding',
      CodingWorkspaceID: 'workspace',
      CodingCreateWorktree: true,
      CodingWorktreeBaseRef: ' release ',
      CodingWorktreeID: 'old-tree',
    }),
  ).toMatchObject({
    CodingWorkspaceID: 'workspace',
    CodingCreateWorktree: true,
    CodingWorktreeBaseRef: 'release',
    CodingWorktreeID: '',
  })
  expect(
    formatAIAgentSetting({
      ...AIAgentSettingDefault,
      AgentMode: 'security',
      CodingWorkspaceID: 'workspace',
      CodingCreateWorktree: true,
      CodingWorktreeBaseRef: 'main',
      CodingWorktreeID: 'old-tree',
      CodingWorkspaceRoots: ['/old'],
    }),
  ).toMatchObject({
    CodingWorkspaceID: '',
    CodingCreateWorktree: false,
    CodingWorktreeBaseRef: '',
    CodingWorktreeID: '',
    CodingWorkspaceRoots: [],
  })
})
