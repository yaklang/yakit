import type { ReactNode } from 'react'
import type { VirtuosoProps } from 'react-virtuoso'
import type * as OutlineIcons from '@yakit-libs/yakit-ui-icons/outline'
import type * as Popconfirm from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import type { YakitPopconfirmProp } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirmTypr'
import type { AISkillListProps } from '@/pages/ai-re-act/aiRightPanel/AISkillLoadingPane/aiSkillList/type'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import cloneDeep from 'lodash/cloneDeep'
import type { PlanItemDetailsData, TodoListCardData } from '@/pages/ai-re-act/hooks/aiRender'
import type { AIAgentGrpcApi } from '@/pages/ai-re-act/hooks/grpcApi'
import { AIInputEventHotPatchTypeEnum, AIInputEventSyncTypeEnum, AITaskStatus } from '@/pages/ai-re-act/hooks/grpcApi'
import { clearSessionSnapshotExecutionClocks } from '@/pages/ai-re-act/hooks/sessionSnapshotExecution'
import { DefaultPlanItemDetailsData } from '@/pages/ai-re-act/hooks/defaultConstant'
import { AITaskExecutionDetails } from '../AITaskExecutionDetails'
import { reorderFilterKeys, sortTodoItemsByStatusOrder, TODO_STATUS_FILTER_KEYS } from '../type'

const taskDetailsMap = new Map<string, PlanItemDetailsData>()
const todoDetail = vi.fn(({ todoData }: { todoData: TodoListCardData }) => (
  <div data-testid="todo-detail">{todoData.items.map((item) => item.content).join(',')}</div>
))
const onSend = vi.fn((..._args: unknown[]) => true)
const meta = { syncIDMap: new Map<string, boolean>() }
const sessionStore = createStore(() => ({
  currentChatStatus: { questionID: 'task-a' } as { questionID: string; status?: AITaskStatus },
  execute: false,
  initLoading: false,
  grpcLoadMoreLoading: false,
  sessionTaskList: [] as AIAgentGrpcApi.SessionSnapshotTaskSummary[],
  syncIDUpdate: 0,
  taskDetailsUpdate: 0,
}))
const initialState = sessionStore.getState()

/** 可变 i18n 状态：模拟语言切换时 t 结果变、i18nRefresh 抬升（t 引用本身稳定） */
const { i18nState } = vi.hoisted(() => ({
  i18nState: {
    refresh: 0,
    prefix: '',
    translate(key: string, options?: Record<string, unknown>) {
      const text = `${this.prefix}${key}`
      if (!options) return text
      return Object.entries(options).reduce((acc, [k, v]) => {
        if (typeof v === 'string' || typeof v === 'number') {
          return acc.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v))
        }
        return acc
      }, text)
    },
  },
}))

// i18n 直接回 key，避免测试环境加载懒资源
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, options?: Record<string, unknown>) => i18nState.translate(key, options),
    get i18nRefresh() {
      return i18nState.refresh
    },
  }),
}))

// 本地图标包尚未导出该装饰图标，保留真实任务及技能组件验证。
vi.mock('@yakit-libs/yakit-ui-icons/outline', async (importOriginal) => ({
  ...(await importOriginal<typeof OutlineIcons>()),
  SquareGanttChartOutlined: () => <svg aria-hidden="true" />,
}))

// 保留真实的数据读取、更新通知和快照逻辑，只隔离会话来源及无关子组件。
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentRawData: () => ({ taskDetailsMap }),
  useCurrentStore: () => sessionStore,
  useCurrentMeta: () => meta,
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => 'session-1' }))
vi.mock('../../../useContext/useDispatcher', () => ({ default: () => ({ onSend }) }))
// 保留真实确认流程，同时区分「确认框尚未展开」与「只读时没有挂载确认框」。
vi.mock('@/components/yakitUI/YakitPopconfirm/YakitPopconfirm', async (importOriginal) => {
  const { YakitPopconfirm } = await importOriginal<typeof Popconfirm>()
  return {
    YakitPopconfirm: (props: YakitPopconfirmProp) => (
      <div data-testid={String(props.title)}>
        <YakitPopconfirm {...props} />
      </div>
    ),
  }
})
vi.mock('@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu', () => ({
  YakitDropdownMenu: ({
    menu,
    children,
  }: {
    menu: { data?: { key: string; label: string }[]; onClick?: (info: { key: string }) => void }
    children?: ReactNode
  }) => (
    <div data-testid="task-dropdown">
      {children}
      <ul data-testid="task-dropdown-menu">
        {(menu.data || []).map((item) => (
          <li key={item.key}>
            <button type="button" onClick={() => menu.onClick?.({ key: item.key })}>
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  ),
}))
vi.mock('@/pages/ai-re-act/aiReActChat/aiToDoList/AIToDoListDetail', () => ({
  AIToDoListDetail: (props: { todoData: TodoListCardData }) => todoDetail(props),
}))
vi.mock('@/pages/ai-re-act/aiReActChat/aiToDoList/AIToDoList', () => ({
  AIToDoListItem: ({ item }: { item: TodoListCardData['items'][number] }) => <div>{item.content}</div>,
}))
vi.mock('@/pages/plugins/operator/horizontalScrollCard/HorizontalScrollCard', () => ({
  HorizontalScrollCardItemInfoMultiple: ({ info, tag }: { info: { Id: string; Data: string }[]; tag: string }) => (
    <div data-testid={`summary-multiple-${tag}`}>
      {info.map((item) => (
        <div key={item.Id}>
          <div>{item.Data}</div>
          <div>{item.Id}</div>
        </div>
      ))}
    </div>
  ),
}))
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({ data, itemContent }: VirtuosoProps<AISkillListProps['data'][number], unknown>) => (
    <div data-testid="virtuoso-list">
      {data?.map((item, index) => (
        <div key={item.name}>{itemContent?.(index, item, undefined)}</div>
      ))}
    </div>
  ),
}))
vi.mock('@/components/TableTotalAndSelectNumber/TableTotalAndSelectNumber', () => ({
  TableTotalAndSelectNumber: () => null,
}))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({
  YakitEmpty: ({ title }: { title: string }) => <div>{title}</div>,
}))
vi.mock('@/pages/ai-agent/grpc', () => ({ grpcQueryAIForge: vi.fn() }))
vi.mock('@/pages/ai-agent/aiToolList/utils', () => ({ grpcGetAIToolList: vi.fn() }))
vi.mock('@/pages/plugins/utils', () => ({ apiQueryYakScript: vi.fn() }))
vi.mock('@/pages/ai-agent/aiMCP/utils', () => ({ grpcGetAllMCPServers: vi.fn() }))
vi.mock('../AITaskExecutionDetails.module.scss', () => ({
  default: new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
}))
vi.mock('../aiTaskGantt/AITaskGantt.module.scss', () => ({
  default: new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
}))
vi.mock('../aiTaskBoard/AITaskBoard.module.scss', () => ({
  default: new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
}))
vi.mock('../aiTaskSkillList/AITaskSkillList.module.scss', () => ({
  default: new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
}))
vi.mock('../aiTaskStatisticsStatus/AITaskStatisticsStatus.module.scss', () => ({
  default: new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
}))
vi.mock('../aiTaskClarificationList/AITaskClarificationList.module.scss', () => ({
  default: new Proxy({}, { get: (_, key) => (key === '__esModule' ? false : key) }),
}))

const createTask = (taskId: string, summary: string) => {
  const data = cloneDeep(DefaultPlanItemDetailsData)
  data.taskId = taskId
  data.uuid = 'uuid-1'
  data.perception.summary = summary
  data.todoList.items = [
    { id: `${taskId}-todo`, content: `${summary}待办`, status: 'PENDING', created_at: 1, updated_at: 1 },
  ]
  data.todoList.stats.pending = 1
  taskDetailsMap.set(taskId, data)
  return data
}

beforeEach(() => {
  vi.useFakeTimers()
  taskDetailsMap.clear()
  todoDetail.mockClear()
  onSend.mockClear()
  sessionStore.setState(initialState, true)
  meta.syncIDMap.clear()
  i18nState.refresh = 0
  i18nState.prefix = ''
})

afterEach(() => {
  cleanup()
  clearSessionSnapshotExecutionClocks()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('AITaskExecutionDetails 技能列表', () => {
  it('技能合并固定和动态来源后按加载状态分类，显示当前数量并排除 forges', () => {
    const data = createTask('task-skills', '技能感知')
    sessionStore.setState({ currentChatStatus: { questionID: data.taskId } })
    data.skills.fixed = [
      {
        name: 'fixed-skill',
        verbose_name: 'fixed-skill',
        description: '',
        category: 'skill',
        skill_load_state: 'metadata',
      },
      {
        name: 'fixed-loaded',
        verbose_name: 'fixed-loaded',
        description: '',
        category: 'skill',
        skill_load_state: 'loaded',
      },
      { name: 'no-state', verbose_name: 'no-state', description: '', category: 'skill' },
    ]
    data.skills.dynamic = [{ name: 'dynamic-skill', description: '', category: 'skill', skill_load_state: 'loaded' }]
    data.forges.fixed = [{ name: 'fixed-forge', verbose_name: 'fixed-forge', description: '', category: 'forge' }]
    data.forges.dynamic = [{ name: 'dynamic-forge', description: '', category: 'forge' }]
    render(<AITaskExecutionDetails taskId="task-skills" />)

    expect(screen.getByText('dynamic-skill')).toBeInTheDocument()
    expect(screen.getByText('fixed-loaded')).toBeInTheDocument()
    expect(screen.queryByText('no-state')).not.toBeInTheDocument()
    expect(screen.queryByText('fixed-skill')).not.toBeInTheDocument()
    expect(document.querySelector('.plugin-group-title')).toHaveTextContent('2')
    expect(screen.queryByText('fixed-forge')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'AISkillLoadingPane.available' }))
    expect(screen.getByText('fixed-skill')).toBeInTheDocument()
    expect(document.querySelector('.plugin-group-title')).toHaveTextContent('1')
    expect(screen.queryByText('fixed-loaded')).not.toBeInTheDocument()
    expect(screen.queryByText('no-state')).not.toBeInTheDocument()
    expect(screen.queryByText('dynamic-skill')).not.toBeInTheDocument()
    expect(screen.queryByText('YakitButton.add')).not.toBeInTheDocument()
    expect(screen.queryByText('dynamic-forge')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.add' })).not.toBeInTheDocument()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('Token 排序依次升序、降序、恢复原顺序', () => {
    const data = createTask('task-sort', '排序')
    data.skills.dynamic = [
      { name: 'middle', description: '', category: 'skill', skill_load_state: 'loaded', token_count: 20 },
      { name: 'large', description: '', category: 'skill', skill_load_state: 'loaded', token_count: 30 },
      { name: 'small', description: '', category: 'skill', skill_load_state: 'loaded', token_count: 10 },
      { name: 'available-large', description: '', category: 'skill', skill_load_state: 'metadata', token_count: 30 },
      { name: 'available-small', description: '', category: 'skill', skill_load_state: 'metadata', token_count: 10 },
    ]
    render(<AITaskExecutionDetails taskId="task-sort" />)
    const names = () =>
      within(screen.getByTestId('virtuoso-list'))
        .getAllByRole('listitem')
        .map((row) => row.querySelector('[title]')?.textContent)
    expect(names()).toEqual(['middle', 'large', 'small'])
    fireEvent.click(screen.getByRole('button', { name: 'AISkillLoadingPane.sortByTokens' }))
    expect(names()).toEqual(['small', 'middle', 'large'])
    fireEvent.click(screen.getByRole('radio', { name: 'AISkillLoadingPane.available' }))
    expect(names()).toEqual(['available-large', 'available-small'])
    fireEvent.click(screen.getByRole('radio', { name: 'AISkillLoadingPane.loaded' }))
    expect(names()).toEqual(['small', 'middle', 'large'])
    fireEvent.click(screen.getByRole('button', { name: 'AISkillLoadingPane.sortByTokensAscending' }))
    expect(names()).toEqual(['large', 'middle', 'small'])
    fireEvent.click(screen.getByRole('button', { name: 'AISkillLoadingPane.sortByTokensDescending' }))
    expect(names()).toEqual(['middle', 'large', 'small'])
  })

  it('任务详情切换任务后技能保持只读，不发送添加或回执刷新请求', () => {
    const first = createTask('task-a', '任务甲')
    const second = createTask('task-b', '任务乙')
    sessionStore.setState({
      sessionTaskList: [{ task_id: second.taskId, status: 'processing', is_final: false, attempt: 1, updated_at: 1 }],
    })
    first.skills.dynamic = [{ name: 'skill-a', description: '', category: 'skill', skill_load_state: 'metadata' }]
    second.skills.dynamic = [{ name: 'skill-b', description: '', category: 'skill', skill_load_state: 'metadata' }]
    const { rerender } = render(<AITaskExecutionDetails taskId="task-a" />)
    fireEvent.click(screen.getByRole('radio', { name: 'AISkillLoadingPane.available' }))
    rerender(<AITaskExecutionDetails taskId="task-b" />)
    expect(screen.queryByText('skill-a')).not.toBeInTheDocument()
    expect(screen.getByText('skill-b')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.add' })).not.toBeInTheDocument()
    expect(within(screen.getByTestId('virtuoso-list')).queryByRole('button')).not.toBeInTheDocument()
    act(() => {
      sessionStore.setState({ syncIDUpdate: 1 })
      vi.advanceTimersByTime(300)
    })
    expect(onSend).not.toHaveBeenCalled()
  })

  it.each(['tool', 'plugins', 'mcp'] as const)('%s 保留固定/动态页签、当前数量和头部添加', (category) => {
    const data = createTask('task-capabilities', '工具')
    sessionStore.setState({ currentChatStatus: { questionID: data.taskId } })
    data[category].fixed = [{ name: 'fixed-item', verbose_name: 'fixed-item', description: '', category: 'tool' }]
    data[category].dynamic = [
      { name: 'dynamic-one', verbose_name: 'dynamic-one', description: '', category: 'tool' },
      { name: 'dynamic-two', verbose_name: 'dynamic-two', description: '', category: 'tool' },
    ]
    render(<AITaskExecutionDetails taskId="task-capabilities" />)
    expect(document.querySelector('.plugin-group-title')).toHaveTextContent('1')
    expect(screen.getByText('fixed-item')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'AITaskExecutionDetails.dynamicLoad' }))
    expect(document.querySelector('.plugin-group-title')).toHaveTextContent('2')
    expect(screen.getByRole('button', { name: 'YakitButton.add' })).toBeInTheDocument()
  })

  it('技能头部仅在已加载时提供排序按钮，不提供手动刷新', () => {
    const data = createTask('task-refresh', '刷新')
    sessionStore.setState({ currentChatStatus: { questionID: data.taskId } })
    data.skills.dynamic = [{ name: 'skill', description: '', category: 'skill', skill_load_state: 'metadata' }]
    render(<AITaskExecutionDetails taskId="task-refresh" />)
    expect(onSend).not.toHaveBeenCalled()
    const header = document.querySelector('.skill-card-header') as HTMLElement
    expect(within(header).getByRole('button', { name: 'AISkillLoadingPane.sortByTokens' })).toBeInTheDocument()
    expect(within(header).getByRole('radio', { name: 'AISkillLoadingPane.loaded' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.refresh' })).not.toBeInTheDocument()
    fireEvent.click(within(header).getByRole('button', { name: 'AISkillLoadingPane.sortByTokens' }))
    fireEvent.click(screen.getByRole('radio', { name: 'AISkillLoadingPane.available' }))
    expect(within(header).queryByRole('button', { name: /AISkillLoadingPane\.sortByTokens/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.add' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.refresh' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'AISkillLoadingPane.loaded' }))
    expect(within(header).getByRole('button', { name: 'AISkillLoadingPane.sortByTokensAscending' })).toBeInTheDocument()
  })

  it('只有 forges 时不展示技能区域', () => {
    const data = createTask('task-forges', 'Forge 感知')
    data.forges.fixed = [{ name: 'fixed-forge', verbose_name: 'fixed-forge', description: '', category: 'forge' }]
    data.forges.dynamic = [{ name: 'dynamic-forge', description: '', category: 'forge' }]
    render(<AITaskExecutionDetails taskId="task-forges" />)

    expect(screen.queryByText('AITaskExecutionDetails.skill')).not.toBeInTheDocument()
    expect(screen.queryByText('fixed-forge')).not.toBeInTheDocument()
    expect(screen.queryByText('dynamic-forge')).not.toBeInTheDocument()
  })
})

describe('AITaskExecutionDetails 快照刷新', () => {
  it('taskId 切换立即读取新任务，即使两个任务的 uuid 相同', () => {
    createTask('task-a', '任务 A 感知')
    createTask('task-b', '任务 B 感知')
    const { rerender } = render(<AITaskExecutionDetails taskId="task-a" />)
    expect(screen.getByText('任务 A 感知')).toBeInTheDocument()

    rerender(<AITaskExecutionDetails taskId="task-b" />)

    expect(screen.queryByText('任务 A 感知')).not.toBeInTheDocument()
    expect(screen.getByText('任务 B 感知')).toBeInTheDocument()
    expect(screen.getByTestId('todo-detail')).toHaveTextContent('任务 B 感知待办')
  })

  it.each(['missing-task', ''])('切换到无数据的 taskId %j 时立即清空旧详情', (taskId) => {
    createTask('task-a', '旧任务感知')
    const { rerender } = render(<AITaskExecutionDetails taskId="task-a" />)
    expect(screen.getByTestId('todo-detail')).toHaveTextContent('旧任务感知待办')

    rerender(<AITaskExecutionDetails taskId={taskId} />)

    expect(screen.queryByText('旧任务感知')).not.toBeInTheDocument()
    expect(screen.queryByTestId('todo-detail')).not.toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.emptyTodoTitle')).toBeInTheDocument()
  })

  it('uuid 变化并收到更新通知后生成新快照并刷新详情', () => {
    const data = createTask('task-a', '刷新前感知')
    render(<AITaskExecutionDetails taskId="task-a" />)
    const previousTodo = todoDetail.mock.calls.at(-1)![0].todoData

    data.perception.summary = '刷新后感知'
    data.todoList.items[0].content = '刷新后待办'
    data.uuid = 'uuid-2'
    act(() => sessionStore.setState((state) => ({ taskDetailsUpdate: state.taskDetailsUpdate + 1 })))
    act(() => vi.advanceTimersByTime(3000))

    expect(screen.queryByText('刷新前感知')).not.toBeInTheDocument()
    expect(screen.getByText('刷新后感知')).toBeInTheDocument()
    expect(screen.getByTestId('todo-detail')).toHaveTextContent('刷新后待办')
    expect(todoDetail.mock.calls.at(-1)![0].todoData).not.toBe(previousTodo)
    expect(previousTodo.items[0].content).toBe('刷新前感知待办')
  })

  it('Map 条目原地修改且 uuid 不变时，更新通知和父组件重渲染均不污染已渲染快照', () => {
    const data = createTask('task-a', '原始感知')
    const { rerender } = render(<AITaskExecutionDetails taskId="task-a" taskName="原始标题" />)
    const renderedTodo = todoDetail.mock.calls.at(-1)![0].todoData

    data.perception.summary = '未发布感知'
    data.todoList.items[0].content = '未发布待办'
    data.todoList.items[0].status = 'DONE'
    data.todoList.stats.pending = 0
    data.todoList.stats.done = 1
    act(() => sessionStore.setState((state) => ({ taskDetailsUpdate: state.taskDetailsUpdate + 1 })))
    act(() => vi.advanceTimersByTime(3000))
    // 改变非数据属性，确保 React.memo 不会跳过本次组件渲染。
    rerender(<AITaskExecutionDetails taskId="task-a" taskName="新标题" />)

    expect(screen.getByLabelText('AITaskExecutionDetails.selectTask')).toHaveTextContent('新标题')
    expect(screen.getByText('原始感知')).toBeInTheDocument()
    expect(screen.queryByText('未发布感知')).not.toBeInTheDocument()
    expect(screen.getByTestId('todo-detail')).toHaveTextContent('原始感知待办')
    expect(todoDetail.mock.calls.at(-1)![0].todoData).toBe(renderedTodo)
    expect(renderedTodo.items[0]).toMatchObject({ content: '原始感知待办', status: 'PENDING' })
    expect(renderedTodo.stats).toMatchObject({ pending: 1, done: 0 })
  })
})

/** 漏洞个数在竖向指标列表行内，限定在该行断言避免与其它「暂无」冲突 */
const getRiskMetric = () => screen.getByText('AITaskExecutionDetails.riskCount').parentElement as HTMLElement

describe('AITaskExecutionDetails 漏洞个数', () => {
  it('risk_level_count 按严重/高危/中危/低危/信息映射，info 与 other 合并', () => {
    const data = createTask('task-risk', '漏洞映射感知')
    data.execution.risk_level_count = {
      critical: 4,
      high: 6,
      warning: 1,
      low: 3,
      info: 5,
      other: 3,
      total: 22,
    }
    render(<AITaskExecutionDetails taskId="task-risk" />)

    const riskMetric = getRiskMetric()
    expect(riskMetric).toHaveTextContent('4｜6｜1｜3｜8')
    for (const value of ['4', '6', '1', '3', '8']) {
      expect(within(riskMetric).getByText(value)).toBeInTheDocument()
    }
  })

  it('等级计数为 0 时不展示该等级', () => {
    const data = createTask('task-risk-partial-zero', '漏洞过滤感知')
    data.execution.risk_level_count = {
      critical: 2,
      high: 0,
      warning: 0,
      low: 1,
      info: 0,
      other: 0,
      total: 3,
    }
    render(<AITaskExecutionDetails taskId="task-risk-partial-zero" />)

    const riskMetric = getRiskMetric()
    expect(within(riskMetric).getByText('2')).toBeInTheDocument()
    expect(within(riskMetric).getByText('1')).toBeInTheDocument()
    expect(riskMetric.textContent || '').not.toMatch(/(^|[｜])0([｜]|$)/)
    expect(riskMetric).toHaveTextContent('2｜1')
  })

  it('缺 risk_level_count 时回退展示 risk_count', () => {
    const data = createTask('task-risk-fallback', '漏洞回退感知')
    // 模拟后端未下发等级明细，仅有总数
    delete (data.execution as { risk_level_count?: unknown }).risk_level_count
    data.execution.risk_count = 9
    render(<AITaskExecutionDetails taskId="task-risk-fallback" />)

    const riskMetric = getRiskMetric()
    expect(riskMetric).toHaveTextContent('AITaskExecutionDetails.riskCount9')
    expect(within(riskMetric).getByText('9')).toBeInTheDocument()
  })

  it('无 execution 时显示「暂无」', () => {
    const data = createTask('task-risk-empty', '无执行感知')
    delete (data as { execution?: unknown }).execution
    render(<AITaskExecutionDetails taskId="task-risk-empty" />)

    const riskMetric = getRiskMetric()
    expect(riskMetric).toHaveTextContent('AITaskExecutionDetails.riskCountAITaskExecutionDetails.noData')
    expect(within(riskMetric).getByText('AITaskExecutionDetails.noData')).toBeInTheDocument()
  })
})

describe('AITaskExecutionDetails 任务统计视图切换', () => {
  const createTaskWithStatuses = (taskId: string) => {
    const data = cloneDeep(DefaultPlanItemDetailsData)
    data.taskId = taskId
    data.uuid = 'uuid-1'
    data.perception.summary = '多状态感知'
    data.todoList.items = [
      { id: 't-pending', content: '排队任务', status: 'PENDING', created_at: 1, updated_at: 1 },
      { id: 't-doing', content: '执行任务', status: 'DOING', created_at: 1, updated_at: 1 },
      { id: 't-done', content: '完成任务', status: 'DONE', created_at: 1, updated_at: 1 },
      { id: 't-skipped', content: '跳过任务', status: 'SKIPPED', created_at: 1, updated_at: 1 },
      { id: 't-deleted', content: '删除任务', status: 'DELETED', created_at: 1, updated_at: 1 },
    ]
    data.todoList.stats = { pending: 1, doing: 1, done: 1, skipped: 1, deleted: 1 }
    taskDetailsMap.set(taskId, data)
    return data
  }

  /** 状态统计：标题与看板列头/甘特图状态标签重名，需过滤出 stat-item 内的那个 */
  const getStatCount = (title: string) => {
    const el = screen.getAllByText(title).find((node) => node.closest('.stat-item'))
    const item = el!.closest('.stat-item') as HTMLElement
    return (item.querySelector('.stat-count') as HTMLElement).textContent
  }

  const getStatItem = (title: string) =>
    screen
      .getAllByText(title)
      .find((node) => node.closest('.stat-item'))!
      .closest('.stat-item') as HTMLElement

  it('看板视图：按状态分组各列并展示统计计数', () => {
    createTaskWithStatuses('task-board')
    render(<AITaskExecutionDetails taskId="task-board" />)

    // 默认甘特图；切到看板后再断言列头
    fireEvent.click(screen.getByText('AITaskExecutionDetails.board'))

    // 统计卡计数与状态分组一致
    expect(getStatCount('AITaskExecutionDetails.statusCreated')).toBe('5')
    expect(getStatCount('AITaskExecutionDetails.statusPending')).toBe('1')
    expect(getStatCount('AITaskExecutionDetails.statusDoing')).toBe('1')
    expect(getStatCount('AITaskExecutionDetails.statusDone')).toBe('1')
    expect(getStatCount('AITaskExecutionDetails.statusSkipped')).toBe('1')
    expect(getStatCount('AITaskExecutionDetails.statusDeleted')).toBe('1')

    // 看板列头与列卡片（看板列标题与统计卡标题重名，用重名仅存在于看板的列定位）
    expect(screen.getByText('AITaskExecutionDetails.columnDoing')).toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.columnSkippedOrDeleted')).toBeInTheDocument()
    expect(screen.getByText('排队任务')).toBeInTheDocument()
    expect(screen.getByText('执行任务')).toBeInTheDocument()
    expect(screen.getByText('完成任务')).toBeInTheDocument()
    expect(screen.getByText('跳过任务')).toBeInTheDocument()
    expect(screen.getByText('删除任务')).toBeInTheDocument()
    // 甘特图未渲染
    expect(document.querySelector('.ai-task-gantt')).toBeNull()
  })

  it('点击状态统计可隐藏对应待办，再次点击恢复', () => {
    createTaskWithStatuses('task-filter')
    render(<AITaskExecutionDetails taskId="task-filter" />)

    expect(screen.getByText('排队任务')).toBeInTheDocument()
    expect(screen.getByText('执行任务')).toBeInTheDocument()

    fireEvent.click(getStatItem('AITaskExecutionDetails.statusPending'))
    expect(screen.queryByText('排队任务')).not.toBeInTheDocument()
    expect(screen.getByText('执行任务')).toBeInTheDocument()

    fireEvent.click(getStatItem('AITaskExecutionDetails.statusPending'))
    expect(screen.getByText('排队任务')).toBeInTheDocument()
  })

  it('点击已创建在全隐藏与全显示之间切换', () => {
    createTaskWithStatuses('task-filter-all')
    render(<AITaskExecutionDetails taskId="task-filter-all" />)

    expect(screen.getByText('排队任务')).toBeInTheDocument()
    fireEvent.click(screen.getByText('AITaskExecutionDetails.statusCreated'))
    expect(screen.queryByText('排队任务')).not.toBeInTheDocument()
    expect(screen.queryByText('执行任务')).not.toBeInTheDocument()
    expect(screen.queryByText('完成任务')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('AITaskExecutionDetails.statusCreated'))
    expect(screen.getByText('排队任务')).toBeInTheDocument()
    expect(screen.getByText('执行任务')).toBeInTheDocument()
  })

  it('默认渲染甘特图视图：时间轴与状态分组统计，可切到看板再切回', () => {
    createTaskWithStatuses('task-gantt')
    render(<AITaskExecutionDetails taskId="task-gantt" />)

    // 默认即甘特图：条带上方叠状态与文字，无左侧 Todo list
    expect(document.querySelector('.ai-task-gantt')).not.toBeNull()
    expect(screen.queryByText('Todo list')).not.toBeInTheDocument()
    expect(screen.getByText('排队任务')).toBeInTheDocument()
    expect(screen.getByText('删除任务')).toBeInTheDocument()
    expect(getStatCount('AITaskExecutionDetails.statusCreated')).toBe('5')
    // 看板列头不再渲染（「待处理」在甘特图状态标签中仍存在，用看板独有的列头断言）
    expect(screen.queryByText('AITaskExecutionDetails.columnSkippedOrDeleted')).not.toBeInTheDocument()

    // 切到看板
    fireEvent.click(screen.getByText('AITaskExecutionDetails.board'))
    expect(document.querySelector('.ai-task-gantt')).toBeNull()
    expect(screen.getByText('AITaskExecutionDetails.columnSkippedOrDeleted')).toBeInTheDocument()

    // 再切回甘特图
    fireEvent.click(screen.getByText('AITaskExecutionDetails.progress'))
    expect(document.querySelector('.ai-task-gantt')).not.toBeNull()
    expect(screen.queryByText('AITaskExecutionDetails.columnSkippedOrDeleted')).not.toBeInTheDocument()
  })

  it('拖拽状态统计项后，甘特图按从左到右的状态顺序排列', () => {
    createTaskWithStatuses('task-stat-drag')
    render(<AITaskExecutionDetails taskId="task-stat-drag" />)
    if (!document.querySelector('.ai-task-gantt')) {
      fireEvent.click(screen.getByText('AITaskExecutionDetails.progress'))
    }

    const getGanttNames = () =>
      Array.from(document.querySelectorAll('.ai-task-gantt .bar-label-name')).map((el) => el.textContent)
    const getStatLabels = () =>
      Array.from(document.querySelectorAll('.stats-overview .stat-label')).map((el) => el.textContent)

    expect(getGanttNames()[0]).toBe('执行任务')
    expect(getStatLabels()).toEqual([
      'AITaskExecutionDetails.statusCreated',
      'AITaskExecutionDetails.statusDoing',
      'AITaskExecutionDetails.statusPending',
      'AITaskExecutionDetails.statusDone',
      'AITaskExecutionDetails.statusSkipped',
      'AITaskExecutionDetails.statusDeleted',
    ])

    const store: Record<string, string> = {}
    const dataTransfer = {
      dropEffect: 'move',
      effectAllowed: 'move',
      files: [] as File[],
      items: [] as unknown[],
      types: [] as string[],
      setData(type: string, val: string) {
        store[type] = val
        if (!this.types.includes(type)) this.types.push(type)
      },
      getData(type: string) {
        return store[type] || ''
      },
      clearData() {
        Object.keys(store).forEach((key) => delete store[key])
      },
      setDragImage() {},
    }
    const from = getStatItem('AITaskExecutionDetails.statusPending')
    const to = getStatItem('AITaskExecutionDetails.statusDoing')

    fireEvent.dragStart(from, { dataTransfer })
    fireEvent.dragEnter(to, { dataTransfer })
    fireEvent.drop(to, { dataTransfer })
    fireEvent.dragEnd(from, { dataTransfer })

    // dragEnd 后浏览器可能再发 click；skipClickRef 在 setTimeout(0) 前应挡住误触筛选
    fireEvent.click(getStatItem('AITaskExecutionDetails.statusPending'))
    expect(screen.getByText('排队任务')).toBeInTheDocument()
    expect(getStatItem('AITaskExecutionDetails.statusPending')).not.toHaveClass('stat-item-hidden')

    expect(getStatLabels()).toEqual([
      'AITaskExecutionDetails.statusCreated',
      'AITaskExecutionDetails.statusPending',
      'AITaskExecutionDetails.statusDoing',
      'AITaskExecutionDetails.statusDone',
      'AITaskExecutionDetails.statusSkipped',
      'AITaskExecutionDetails.statusDeleted',
    ])
    expect(getGanttNames().slice(0, 2)).toEqual(['排队任务', '执行任务'])
    const legendLabels = Array.from(document.querySelectorAll('.gantt-legend .legend-item span:last-child')).map(
      (el) => el.textContent,
    )
    expect(legendLabels[0]).toBe('AITaskExecutionDetails.statusPending')
    expect(legendLabels[1]).toBe('AITaskExecutionDetails.statusDoing')
  })

  it('无待办时两种视图均不渲染', () => {
    const data = cloneDeep(DefaultPlanItemDetailsData)
    data.taskId = 'task-empty'
    data.uuid = 'uuid-1'
    data.todoList.items = []
    taskDetailsMap.set('task-empty', data)
    render(<AITaskExecutionDetails taskId="task-empty" />)

    expect(screen.getByText('AITaskExecutionDetails.emptyTodoTitle')).toBeInTheDocument()
    expect(document.querySelector('.ai-task-board')).toBeNull()
    expect(document.querySelector('.ai-task-gantt')).toBeNull()
  })

  it('i18nRefresh 变化后统计卡与看板列标题重算（items 不变）', () => {
    createTaskWithStatuses('task-i18n-refresh')
    // taskName 仅用于冲破 React.memo，不参与 todo 缓存派生
    const { rerender } = render(<AITaskExecutionDetails taskId="task-i18n-refresh" taskName="lang-0" />)
    fireEvent.click(screen.getByText('AITaskExecutionDetails.board'))

    expect(getStatCount('AITaskExecutionDetails.statusCreated')).toBe('5')
    expect(screen.getByText('AITaskExecutionDetails.columnDoing')).toBeInTheDocument()

    // 仅改 t 输出并触发重渲、不抬升 i18nRefresh：渲染期文案更新，useCreation 缓存标题仍旧
    i18nState.prefix = 'en:'
    rerender(<AITaskExecutionDetails taskId="task-i18n-refresh" taskName="lang-1" />)
    expect(screen.getByText('en:AITaskExecutionDetails.title')).toBeInTheDocument()
    expect(getStatCount('AITaskExecutionDetails.statusCreated')).toBe('5')
    expect(screen.getByText('AITaskExecutionDetails.columnDoing')).toBeInTheDocument()

    // 抬升 i18nRefresh 后缓存文案才重算
    i18nState.refresh += 1
    rerender(<AITaskExecutionDetails taskId="task-i18n-refresh" taskName="lang-2" />)
    expect(getStatCount('en:AITaskExecutionDetails.statusCreated')).toBe('5')
    expect(getStatCount('en:AITaskExecutionDetails.statusPending')).toBe('1')
    expect(screen.getByText('en:AITaskExecutionDetails.columnDoing')).toBeInTheDocument()
    expect(screen.getByText('en:AITaskExecutionDetails.columnSkippedOrDeleted')).toBeInTheDocument()
    expect(screen.queryByText('AITaskExecutionDetails.statusCreated')).not.toBeInTheDocument()
  })
})

describe('AITaskExecutionDetails 历史恢复', () => {
  const historyTask = {
    task_id: 'task-history',
    task_name: '历史任务',
    attempt: 1,
    status: 'completed',
    is_final: true,
    updated_at: 10,
  }

  it.each([
    { label: '只读历史任务', taskId: historyTask.task_id, expected: '10s' },
    { label: '当前任务', taskId: 'task-a', expected: '12s' },
  ])('会话执行中，$label 的 processing 快照经过 2 秒后显示 $expected', ({ taskId, expected }) => {
    sessionStore.setState({
      execute: true,
      currentChatStatus: { questionID: 'task-a', status: AITaskStatus.inProgress },
      sessionTaskList: [historyTask, { ...historyTask, task_id: 'task-a', status: 'processing', is_final: false }],
    })
    const task = createTask(taskId, '任务感知')
    task.execution.status = 'processing'
    task.execution.execution_seconds = 10
    render(<AITaskExecutionDetails taskId={taskId} />)

    const duration = () => screen.getByText('AITaskExecutionDetails.executionDuration').nextElementSibling?.textContent
    expect(duration()).toBe('10s')
    act(() => vi.advanceTimersByTime(2000))
    expect(duration()).toBe(expected)
  })

  it('只有一个任务时首次打开就请求快照，回包后显示该任务的统计、感知和待办', () => {
    sessionStore.setState({ currentChatStatus: { questionID: '' }, sessionTaskList: [historyTask] })
    render(<AITaskExecutionDetails taskId={historyTask.task_id} />)
    expect(onSend).toHaveBeenCalledWith({
      token: 'session-1',
      type: '',
      params: {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_TASK_SNAPSHOT,
        SyncID: expect.any(String),
        SyncJsonInput: JSON.stringify({ task_id: historyTask.task_id }),
      },
    })
    const task = createTask(historyTask.task_id, '历史感知')
    task.execution.tool_call_total = 17
    act(() => sessionStore.setState({ taskDetailsUpdate: 1, sessionTaskList: [{ ...historyTask }] }))
    act(() => vi.advanceTimersByTime(0))
    expect(screen.getByText('历史感知')).toBeInTheDocument()
    expect(screen.getByTestId('todo-detail')).toHaveTextContent('历史感知待办')
    expect(screen.getByTestId('summary-multiple-AITaskExecutionDetails.toolCallStats')).toHaveTextContent('17')
    expect(onSend).toHaveBeenCalledTimes(1)
  })

  const renderWithActions = (taskId: string) => {
    const data = createTask(taskId, '已回放')
    data.tool.dynamic = [{ name: 'demo-tool', verbose_name: 'demo-tool', description: '', category: 'tool' }]
    data.backgroundProcesses = [
      { type: 'browser', process_id: 'process-1', process_name: '浏览器进程', status: 'running', started_at: 1 },
    ]
    render(<AITaskExecutionDetails taskId={taskId} />)
    fireEvent.click(screen.getByRole('radio', { name: 'AITaskExecutionDetails.dynamicLoad' }))
    expect(screen.getByText('demo-tool')).toBeInTheDocument()
    expect(screen.getByText('浏览器进程')).toBeInTheDocument()
  }

  const expectReadOnly = () => {
    expect(screen.queryByRole('button', { name: 'YakitButton.add' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('AITaskExecutionDetails.confirmDelete')).not.toBeInTheDocument()
    expect(screen.queryByTestId('AITaskExecutionDetails.confirmClose')).not.toBeInTheDocument()
    for (const name of ['demo-tool', '浏览器进程']) {
      const itemHeader = screen.getByTitle(name).parentElement!.parentElement!
      expect(within(itemHeader).queryByRole('button')).not.toBeInTheDocument()
    }
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({
      token: 'session-1',
      type: '',
      params: {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_TASK_SNAPSHOT,
        SyncID: expect.any(String),
        SyncJsonInput: JSON.stringify({ task_id: historyTask.task_id }),
      },
    })
    expect(sessionStore.getState().currentChatStatus.questionID).toBe('task-a')
  }

  it('历史任务未进入索引时已只读且补拉一次快照，索引到达后不重复请求', () => {
    renderWithActions(historyTask.task_id)
    expectReadOnly()
    act(() => sessionStore.setState({ sessionTaskList: [{ ...historyTask, task_id: 'other' }] }))
    expectReadOnly()
    act(() => sessionStore.setState({ sessionTaskList: [historyTask] }))
    expectReadOnly()
  })

  it('索引已标记结束的任务不挂载进程关闭和能力删除操作，只发送快照查询', () => {
    sessionStore.setState({ sessionTaskList: [historyTask] })
    renderWithActions(historyTask.task_id)
    expectReadOnly()
  })

  it('当前任务未进入索引时仍可操作，确认后才发送关闭进程和移除能力请求', () => {
    renderWithActions('task-a')
    expect(screen.getByRole('button', { name: 'YakitButton.add' })).toBeInTheDocument()
    const confirm = (key: string, requestCount: number) => {
      const title = `AITaskExecutionDetails.${key}`
      fireEvent.click(within(screen.getByTestId(title)).getByRole('button'))
      expect(onSend).toHaveBeenCalledTimes(requestCount)
      const dialog = screen.getByText(title)
      fireEvent.click(within(dialog).getByRole('button', { name: 'YakitButton.ok' }))
    }
    confirm('confirmClose', 0)
    expect(onSend).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          SyncType: AIInputEventSyncTypeEnum.SYNC_CLOSE_BROWSER,
          SyncJsonInput: JSON.stringify({ process_id: 'process-1' }),
        }),
      }),
    )
    confirm('confirmDelete', 1)
    expect(onSend).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: {
          IsConfigHotpatch: true,
          HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_DisabledCapabilities,
          Params: { EnabledCapabilities: [{ Name: 'demo-tool', Type: 'tool' }] },
          TaskId: 'task-a',
        },
      }),
    )
  })

  it('从正在运行的任务切换到历史任务，只请求一次并立即展示回包，当前任务仍可继续刷新', () => {
    createTask('task-a', '执行中')
    sessionStore.setState({
      sessionTaskList: [historyTask, { ...historyTask, task_id: 'task-a', task_name: '当前任务', is_final: false }],
    })
    render(<AITaskExecutionDetails taskId="task-a" />)
    const menu = within(screen.getByTestId('task-dropdown-menu'))
    fireEvent.click(menu.getByText('历史任务'))
    expect(screen.queryByText('执行中')).not.toBeInTheDocument()
    createTask(historyTask.task_id, '历史感知')
    act(() => sessionStore.setState({ taskDetailsUpdate: 1 }))
    act(() => vi.advanceTimersByTime(0))
    expect(screen.getByText('历史感知')).toBeInTheDocument()
    expect(onSend).toHaveBeenCalledTimes(1)
    fireEvent.click(menu.getByText('当前任务'))
    expect(screen.getByText('执行中')).toBeInTheDocument()
    createTask('task-a', '新进度').uuid = 'running-2'
    act(() => sessionStore.setState({ taskDetailsUpdate: 2 }))
    act(() => vi.advanceTimersByTime(100))
    expect(screen.queryByText('新进度')).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(2900))
    expect(screen.getByText('新进度')).toBeInTheDocument()
    expect(onSend).toHaveBeenCalledTimes(2)
  })

  it('等待历史加载结束再补拉，翻页不会重复请求，重连后同一任务可以重新恢复', () => {
    sessionStore.setState({ sessionTaskList: [historyTask], initLoading: true })
    render(<AITaskExecutionDetails taskId={historyTask.task_id} />)
    expect(onSend).not.toHaveBeenCalled()
    act(() => sessionStore.setState({ initLoading: false, grpcLoadMoreLoading: true }))
    expect(onSend).not.toHaveBeenCalled()
    act(() => sessionStore.setState({ grpcLoadMoreLoading: false }))
    expect(onSend).toHaveBeenCalledTimes(1)
    act(() => sessionStore.setState({ grpcLoadMoreLoading: true }))
    act(() => sessionStore.setState({ grpcLoadMoreLoading: false }))
    expect(onSend).toHaveBeenCalledTimes(1)
    act(() => sessionStore.setState({ initLoading: true, sessionTaskList: [] }))
    act(() => sessionStore.setState({ initLoading: false, sessionTaskList: [historyTask] }))
    expect(onSend).toHaveBeenCalledTimes(2)
  })

  it('首次请求被拒绝时可以点击唯一的任务重试，发送成功后再次点击不重复发送', () => {
    sessionStore.setState({ sessionTaskList: [historyTask] })
    onSend.mockReturnValueOnce(false)
    render(<AITaskExecutionDetails taskId={historyTask.task_id} />)
    expect(onSend).toHaveBeenCalledTimes(1)
    const item = within(screen.getByTestId('task-dropdown-menu')).getByText('历史任务')
    fireEvent.click(item)
    fireEvent.click(item)
    expect(onSend).toHaveBeenCalledTimes(2)
  })
})

describe('AITaskExecutionDetails 任务下拉切换', () => {
  it('展示 sessionTaskList 中的任务项', () => {
    createTask('task-a', '任务 A 感知')
    sessionStore.setState({
      sessionTaskList: [
        {
          task_id: 'task-a',
          task_name: '任务甲',
          attempt: 1,
          status: 'running',
          is_final: false,
          updated_at: 1,
        },
        {
          task_id: 'task-b',
          task_name: '任务乙',
          attempt: 1,
          status: 'done',
          is_final: true,
          updated_at: 2,
        },
      ],
    })
    render(<AITaskExecutionDetails taskId="task-a" taskName="任务甲" />)

    const menu = screen.getByTestId('task-dropdown-menu')
    expect(within(menu).getByText('任务甲')).toBeInTheDocument()
    expect(within(menu).getByText('任务乙')).toBeInTheDocument()
    expect(screen.getByLabelText('AITaskExecutionDetails.selectTask')).toHaveTextContent('任务甲')
  })

  it('点击菜单项切换任务并发送 task_snapshot_sync', () => {
    createTask('task-a', '任务 A 感知')
    createTask('task-b', '任务 B 感知')
    sessionStore.setState({
      sessionTaskList: [
        {
          task_id: 'task-a',
          task_name: '任务甲',
          attempt: 1,
          status: 'running',
          is_final: false,
          updated_at: 1,
        },
        {
          task_id: 'task-b',
          task_name: '任务乙',
          attempt: 1,
          status: 'done',
          is_final: true,
          updated_at: 2,
        },
      ],
    })
    render(<AITaskExecutionDetails taskId="task-a" taskName="任务甲" taskGoal="任务甲目标" />)

    expect(screen.getByText('任务甲目标')).toBeInTheDocument()

    fireEvent.click(within(screen.getByTestId('task-dropdown-menu')).getByText('任务乙'))

    expect(screen.getByText('任务 B 感知')).toBeInTheDocument()
    expect(screen.queryByText('任务 A 感知')).not.toBeInTheDocument()
    // 快照无 goal：切换后清空，避免仍展示初始任务目标
    expect(screen.queryByText('任务甲目标')).not.toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.noInfo')).toBeInTheDocument()
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'session-1',
        params: expect.objectContaining({
          IsSyncMessage: true,
          SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_TASK_SNAPSHOT,
          SyncJsonInput: JSON.stringify({ task_id: 'task-b' }),
        }),
      }),
    )
  })

  it('taskId 切到新任务后，触发器文案跟 sessionTaskList 选中项一致（不沿用旧 taskName）', () => {
    createTask('task-a', '任务 A 感知')
    createTask('task-b', '任务 B 感知')
    sessionStore.setState({
      sessionTaskList: [
        {
          task_id: 'task-a',
          task_name: '任务甲',
          attempt: 1,
          status: 'running',
          is_final: false,
          updated_at: 1,
        },
        {
          task_id: 'task-b',
          task_name: '123',
          attempt: 1,
          status: 'running',
          is_final: false,
          updated_at: 2,
        },
      ],
    })
    const { rerender } = render(<AITaskExecutionDetails taskId="task-a" taskName="本机 hostscan" />)
    expect(screen.getByLabelText('AITaskExecutionDetails.selectTask')).toHaveTextContent('任务甲')

    // 发送新消息后父级只更新 taskId、taskName 仍滞后
    rerender(<AITaskExecutionDetails taskId="task-b" taskName="本机 hostscan" />)
    expect(screen.getByLabelText('AITaskExecutionDetails.selectTask')).toHaveTextContent('123')
    expect(screen.getByText('任务 B 感知')).toBeInTheDocument()
  })
})

describe('状态统计拖拽排序工具', () => {
  it('reorderFilterKeys 向左插入到目标位置（含跨多项）', () => {
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'pending', 'doing')).toEqual([
      'pending',
      'doing',
      'done',
      'skipped',
      'deleted',
    ])
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'skipped', 'pending')).toEqual([
      'doing',
      'skipped',
      'pending',
      'done',
      'deleted',
    ])
  })

  it('reorderFilterKeys 向右插到目标前面（含跨多项）', () => {
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'doing', 'pending')).toEqual([...TODO_STATUS_FILTER_KEYS])
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'doing', 'skipped')).toEqual([
      'pending',
      'done',
      'doing',
      'skipped',
      'deleted',
    ])
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'doing', 'deleted')).toEqual([
      'pending',
      'done',
      'skipped',
      'doing',
      'deleted',
    ])
  })

  it('reorderFilterKeys 非法或同位置不改顺序', () => {
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'created', 'pending')).toEqual([...TODO_STATUS_FILTER_KEYS])
    expect(reorderFilterKeys(TODO_STATUS_FILTER_KEYS, 'pending', 'pending')).toEqual([...TODO_STATUS_FILTER_KEYS])
  })

  it('sortTodoItemsByStatusOrder 按状态从左到右排，同状态保序', () => {
    const items = [
      { id: 'a', status: 'PENDING' },
      { id: 'b', status: 'DOING' },
      { id: 'c', status: 'PENDING' },
    ]
    expect(sortTodoItemsByStatusOrder(items, ['doing', 'pending']).map((item) => item.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('AITaskExecutionDetails 用户交互统计', () => {
  const getStatCount = (title: string) => {
    const el = screen.getAllByText(title).find((node) => node.closest('.stat-item'))
    const item = el!.closest('.stat-item') as HTMLElement
    return (item.querySelector('.stat-count') as HTMLElement).textContent
  }

  const getStatItem = (title: string) =>
    screen
      .getAllByText(title)
      .find((node) => node.closest('.stat-item'))!
      .closest('.stat-item') as HTMLElement

  it('无待办但有提问时自动切换到用户交互视图，展示阻塞与异步各回答状态并支持状态筛选', () => {
    const data = cloneDeep(DefaultPlanItemDetailsData)
    data.taskId = 'task-clarifications'
    data.uuid = 'uuid-clar-1'
    data.todoList.items = []
    data.clarifications = {
      items: [
        {
          id: 'q-blocking-wait',
          task_id: 'task-clarifications',
          mode: 'blocking',
          kind: 'choice',
          title: '选择目标工作区',
          summary: '选择目标工作区（请选择要移动到的工作区）',
          state: 'pending',
        },
        {
          id: 'q-async-deferred',
          task_id: 'task-clarifications',
          mode: 'async',
          kind: 'form',
          title: '补充可选扫描参数',
          summary: '补充可选扫描参数',
          state: 'pending',
          resolution: 'deferred',
          resolve_reason: '主流程已交付，留待后续补答',
        },
        {
          id: 'q-submitted',
          task_id: 'task-clarifications',
          mode: 'blocking',
          kind: 'choice',
          title: '确认归属目录',
          summary: '确认归属目录（请选择主目录）',
          state: 'submitted',
          answer: '确认归属目录：6 - 789',
        },
        {
          id: 'q-skipped',
          task_id: 'task-clarifications',
          mode: 'blocking',
          kind: 'choice',
          title: '手动跳过问题',
          summary: '手动跳过问题',
          state: 'skipped',
        },
        {
          id: 'q-expired',
          task_id: 'task-clarifications',
          mode: 'async',
          kind: 'choice',
          title: '超时跳过问题',
          summary: '超时跳过问题',
          state: 'expired',
        },
        {
          id: 'q-resolved',
          task_id: 'task-clarifications',
          mode: 'async',
          kind: 'choice',
          title: 'AI 自决问题',
          summary: 'AI 自决问题',
          state: 'cancelled',
          resolution: 'resolved',
          resolve_reason: '已通过工具查询确认目标工作区',
        },
        {
          id: 'q-cancelled',
          task_id: 'task-clarifications',
          mode: 'blocking',
          kind: 'open',
          title: '用户取消问题',
          summary: '用户取消问题',
          state: 'cancelled',
        },
      ],
      stats: {
        total: 7,
        pending: 1,
        deferred: 1,
        submitted: 1,
        skipped: 1,
        expired: 1,
        resolved: 1,
        cancelled: 1,
      },
    }
    taskDetailsMap.set('task-clarifications', data)

    render(<AITaskExecutionDetails taskId="task-clarifications" />)

    // 自动进入用户交互视图，不显示「暂无待办任务」
    expect(screen.queryByText('AITaskExecutionDetails.emptyTodoTitle')).not.toBeInTheDocument()
    expect(screen.getByTestId('ai-task-clarification-list')).toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.userInteraction (7)')).toBeInTheDocument()

    // 顶部状态统计计数
    expect(getStatCount('AITaskExecutionDetails.interactionTotal')).toBe('7')
    expect(getStatCount('AITaskExecutionDetails.interactionPending')).toBe('2')
    expect(getStatCount('AITaskExecutionDetails.interactionAnswered')).toBe('1')
    expect(getStatCount('AITaskExecutionDetails.interactionSkipped')).toBe('2')
    expect(getStatCount('AITaskExecutionDetails.interactionResolved')).toBe('1')
    expect(getStatCount('AITaskExecutionDetails.interactionCancelled')).toBe('1')

    // 明细卡片：回答内容、AI 说明、各细分状态标签
    expect(screen.getByText('确认归属目录：6 - 789')).toBeInTheDocument()
    expect(screen.getByText('已通过工具查询确认目标工作区')).toBeInTheDocument()
    expect(screen.getByText('主流程已交付，留待后续补答')).toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.interactionAutoSkipped')).toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.interactionDeferred')).toBeInTheDocument()
    expect(screen.getByText('AITaskExecutionDetails.interactionWaiting')).toBeInTheDocument()

    // 点击「已跳过」筛选隐藏手动跳过与超时自动跳过
    fireEvent.click(getStatItem('AITaskExecutionDetails.interactionSkipped'))
    expect(screen.queryByText('手动跳过问题')).not.toBeInTheDocument()
    expect(screen.queryByText('超时跳过问题')).not.toBeInTheDocument()
    expect(screen.getByText('选择目标工作区')).toBeInTheDocument()

    // 点击「总提问」：部分隐藏时首次点击隐藏全部，再次点击恢复全部显示
    fireEvent.click(getStatItem('AITaskExecutionDetails.interactionTotal'))
    expect(screen.getByText('AITaskExecutionDetails.emptyInteractionTitle')).toBeInTheDocument()
    fireEvent.click(getStatItem('AITaskExecutionDetails.interactionTotal'))
    expect(screen.getByText('手动跳过问题')).toBeInTheDocument()
    expect(screen.getByText('超时跳过问题')).toBeInTheDocument()

    // 手动切回「进度」可查看空待办占位
    fireEvent.click(screen.getByText('AITaskExecutionDetails.progress'))
    expect(screen.getByText('AITaskExecutionDetails.emptyTodoTitle')).toBeInTheDocument()
  })

  it('同时有待办与提问时默认显示进度视图，点击用户交互页签可切换查看', () => {
    const data = createTask('task-both', '混合任务')
    data.clarifications = {
      items: [
        {
          id: 'q-1',
          task_id: 'task-both',
          mode: 'blocking',
          kind: 'choice',
          title: '部署环境确认',
          summary: '部署环境确认（请选择部署目标）',
          state: 'skipped',
        },
      ],
      stats: {
        total: 1,
        pending: 0,
        submitted: 0,
        skipped: 1,
        expired: 0,
        cancelled: 0,
        resolved: 0,
        deferred: 0,
      },
    }
    render(<AITaskExecutionDetails taskId="task-both" />)

    expect(document.querySelector('.ai-task-gantt')).not.toBeNull()
    expect(screen.getByText('AITaskExecutionDetails.userInteraction (1)')).toBeInTheDocument()

    fireEvent.click(screen.getByText('AITaskExecutionDetails.userInteraction (1)'))
    expect(document.querySelector('.ai-task-gantt')).toBeNull()
    expect(screen.getByText('部署环境确认')).toBeInTheDocument()
  })

  it('用户交互卡片默认折叠展示紧凑预览，点击卡片或箭头可原地展开与收起，无正文卡片不展示折叠按钮', () => {
    const longAnswer = 'askdasjdsahdkjas'.repeat(20)
    const data = createTask('task-collapse', '长回答任务')
    data.todoList.items = []
    data.clarifications = {
      items: [
        {
          id: 'q-long',
          task_id: 'task-collapse',
          mode: 'blocking',
          kind: 'choice',
          title: '要加入哪个工作区？',
          summary: '要加入哪个工作区？（有 3 个候选工作区，请选择本次要加入的目标：）',
          state: 'submitted',
          answer: longAnswer,
        },
        {
          id: 'q-header-only',
          task_id: 'task-collapse',
          mode: 'async',
          kind: 'choice',
          title: '仅标题追问',
          summary: '仅标题追问',
          state: 'skipped',
        },
      ],
      stats: {
        total: 2,
        pending: 0,
        submitted: 1,
        skipped: 1,
        expired: 0,
        cancelled: 0,
        resolved: 0,
        deferred: 0,
      },
    }
    render(<AITaskExecutionDetails taskId="task-collapse" />)

    const longCard = screen.getByTestId('clarification-item-q-long')
    const headerOnlyCard = screen.getByTestId('clarification-item-q-header-only')
    expect(longCard).toHaveAttribute('data-expanded', 'false')
    expect(headerOnlyCard).not.toHaveAttribute('data-expanded')

    const toggleButtons = screen.getAllByRole('button', { name: 'InteractiveUI.expandDetail' })
    expect(toggleButtons).toHaveLength(1)
    expect(toggleButtons[0]).toHaveAttribute('aria-expanded', 'false')

    // 点击整张卡片原地展开
    fireEvent.click(longCard)
    expect(longCard).toHaveAttribute('data-expanded', 'true')
    const collapseButton = screen.getByRole('button', { name: 'InteractiveUI.collapse' })
    expect(collapseButton).toHaveAttribute('aria-expanded', 'true')

    // 点击右侧箭头按钮原地收起
    fireEvent.click(collapseButton)
    expect(longCard).toHaveAttribute('data-expanded', 'false')
  })
})
