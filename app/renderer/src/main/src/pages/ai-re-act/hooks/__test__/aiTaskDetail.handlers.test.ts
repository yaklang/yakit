import { describe, it, expect, vi } from 'vitest'
import { aiTaskDetailDataHandlers } from '../grpcStreamHandler/aiTaskDetail'
import { aiInteractiveUIHandlers } from '../grpcStreamHandler/aiInteractiveUI'
import { makeGrpcJsonRes, makeHandlerRequest } from './fixtures'
import { AIToDoListStatusEnum } from '@/pages/ai-agent/defaultConstant'
import { yakitNotify } from '@/utils/notification'
import type { AIAgentGrpcApi } from '../grpcApi'
import type { AISkillListItem } from '../../aiRightPanel/AISkillLoadingPane/aiSkillList/type'

const makeSkillEntry = (
  name: string,
  loadState: 'loaded' | 'metadata',
  description = '',
): AIAgentGrpcApi.SkillListEntry => ({
  name,
  verbose_name: `${name} title`,
  description,
  type: 'skill',
  stage: loadState,
  position: 'SemiDynamic',
  is_fixed: false,
  data: { skill_load_state: loadState, token_count: 0 },
})

vi.mock('../persist/contentPersistHelper', () => ({
  persistIndependentItem: vi.fn(),
  persistGetSessionContent: vi.fn(async () => undefined),
  deletePersistedContent: vi.fn(),
}))

vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))

describe('aiTaskDetail handlers', () => {
  it('session_snapshot 同步顶层轮次并阻止旧快照回退状态', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 2,
          current_round: 3,
          total_rounds: 7,
          execution: { status: 'processing', execution_seconds: 60 },
        },
        { NodeId: 'session_snapshot', TaskId: '' },
      ),
    })
    const beforeReceive = Date.now()
    aiTaskDetailDataHandlers.session_snapshot(req)
    const receivedAt = req.store.getState().sessionSnapshotReceivedAtMs
    expect(receivedAt).toBeGreaterThanOrEqual(beforeReceive)
    expect(receivedAt).toBeLessThanOrEqual(Date.now())
    expect(req.store.getState().sessionSnapshot).toMatchObject({ current_round: 3, total_rounds: 7 })
    req.res = makeGrpcJsonRes(
      'structured',
      {
        revision: 1,
        current_round: 1,
        total_rounds: 1,
        execution: { status: 'idle' },
      },
      { NodeId: 'session_snapshot', TaskId: '' },
    )
    aiTaskDetailDataHandlers.session_snapshot(req)
    expect(req.store.getState().sessionSnapshotReceivedAtMs).toBe(receivedAt)
    expect(req.store.getState().sessionSnapshot).toMatchObject({
      current_round: 3,
      total_rounds: 7,
      execution: { status: 'processing' },
    })
  })

  it('agent_policy_snapshot 按顶层 revision 替换快照，忽略新旧时间戳顺序', () => {
    const snapshot = { goal: { time_limit: { configured_duration_seconds: 10800 } }, updated_at: 10, revision: 2 }
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('agent_policy_snapshot', snapshot, { NodeId: 'agent_policy_snapshot' }),
    })
    const count = req.store.getState().agentPolicySnapshotUpdate
    const beforeReceive = performance.now()
    aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    const receivedAt = req.rawData.agentPolicySnapshotReceivedAtMs
    req.rawData.pendingGoalDurationSeconds = -1
    expect(receivedAt).toBeGreaterThanOrEqual(beforeReceive)
    expect(receivedAt).toBeLessThanOrEqual(performance.now())
    expect(req.rawData.agentPolicySnapshot).toEqual(snapshot)
    expect(req.store.getState().agentPolicySnapshotUpdate).toBe(count + 1)
    for (const revision of [1, 2]) {
      req.res = makeGrpcJsonRes(
        'agent_policy_snapshot',
        { ...snapshot, updated_at: 11, revision },
        { NodeId: 'agent_policy_snapshot' },
      )
      aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    }
    expect(req.rawData.agentPolicySnapshotReceivedAtMs).toBe(receivedAt)
    expect(req.rawData.pendingGoalDurationSeconds).toBe(-1)
    expect(req.rawData.agentPolicySnapshot).toEqual(snapshot)
    expect(req.store.getState().agentPolicySnapshotUpdate).toBe(count + 1)
    const newer = { ...snapshot, updated_at: 9, revision: 3, goal: { time_limit: { configured_duration_seconds: -1 } } }
    req.res = makeGrpcJsonRes('agent_policy_snapshot', newer, { NodeId: 'agent_policy_snapshot' })
    aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    expect(req.rawData.agentPolicySnapshot).toEqual(newer)
    expect(req.rawData.pendingGoalDurationSeconds).toBeUndefined()
    expect(req.store.getState().agentPolicySnapshotUpdate).toBe(count + 2)
  })

  it('忽略缺少时间策略的快照，保留上次有效快照并接受后续有效帧', () => {
    const node = { NodeId: 'agent_policy_snapshot' }
    const policy = { updated_at: 1, revision: 1, goal: { time_limit: { mode: 'disabled' } } }
    const req = makeHandlerRequest({ res: makeGrpcJsonRes('agent_policy_snapshot', policy, node) })
    aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    req.res = makeGrpcJsonRes('agent_policy_snapshot', { updated_at: 2, revision: 2, goal: {} }, node)
    aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    expect(req.rawData.agentPolicySnapshot).toEqual(policy)
    expect(req.store.getState().agentPolicySnapshotUpdate).toBe(1)

    const validPolicy = { ...policy, updated_at: 2, revision: 2 }
    req.res = makeGrpcJsonRes('agent_policy_snapshot', validPolicy, node)
    aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    expect(req.rawData.agentPolicySnapshot).toEqual(validPolicy)
    expect(req.store.getState().agentPolicySnapshotUpdate).toBe(2)
  })

  it.each([
    ['structured', 'agent_policy_snapshot', { goal: {} }],
    ['agent_policy_snapshot', 'other', { goal: {} }],
    ['agent_policy_snapshot', 'agent_policy_snapshot', {}],
  ])('agent_policy_snapshot 忽略不匹配或空消息 %s %s', (type, nodeId, payload) => {
    const req = makeHandlerRequest({ res: makeGrpcJsonRes(type, payload, { NodeId: nodeId }) })
    aiTaskDetailDataHandlers.agent_policy_snapshot(req)
    expect(req.rawData.agentPolicySnapshot).toBeUndefined()
    expect(req.store.getState().agentPolicySnapshotUpdate).toBe(0)
  })

  it('skill_detail 按名称缓存完整详情，替换同名结果并保留业务错误，不新增通知计数', () => {
    const detail = {
      name: 'review',
      loaded: false,
      skill_md: '# review',
      file_tree: 'SKILL.md',
      url: '/api/ai/skill?skill_name=review',
      meta: { name: 'review', description: 'Review code' },
    }
    const req = makeHandlerRequest({ res: makeGrpcJsonRes('structured', detail, { NodeId: 'skill_detail' }) })
    const state = req.store.getState()
    aiTaskDetailDataHandlers.skill_detail(req)
    expect(req.rawData.skillDetails.get('review')).toEqual(detail)
    const loaded = { name: 'review', loaded: true, prompt_content: 'Visible context' }
    req.res = makeGrpcJsonRes('structured', loaded, { NodeId: 'skill_detail' })
    aiTaskDetailDataHandlers.skill_detail(req)
    expect(req.rawData.skillDetails.get('review')).toEqual(loaded)
    const failed = { name: 'missing', error: 'skill not found' }
    req.res = makeGrpcJsonRes('structured', failed, { NodeId: 'skill_detail' })
    aiTaskDetailDataHandlers.skill_detail(req)
    expect(req.rawData.skillDetails.get('missing')).toEqual(failed)
    expect(req.rawData.skillDetails.size).toBe(2)
    expect(req.store.getState()).toBe(state)
  })

  it.each([
    ['thought', 'skill_detail'],
    ['structured', 'other'],
  ])('skill_detail 忽略不匹配的 Type=%s NodeId=%s', (type, nodeId) => {
    const req = makeHandlerRequest({ res: makeGrpcJsonRes(type, { name: 'review' }, { NodeId: nodeId }) })
    aiTaskDetailDataHandlers.skill_detail(req)
    expect(req.rawData.skillDetails.size).toBe(0)
  })

  it.each([
    ['skill_loaded', 'loaded', 'loadedSkills', 'availableSkills', {}],
    ['skill_available', 'metadata', 'availableSkills', 'loadedSkills', { page: 1, page_size: 100, has_more: true }],
  ] as const)(
    '%s 独立保存清单、后端总数及分页信息，保留零 Token',
    (nodeId, loadState, field, otherField, pagination) => {
      const skills = [makeSkillEntry('new', loadState, 'review')]
      const req = makeHandlerRequest({
        res: makeGrpcJsonRes('structured', { skills, total: 132, ...pagination }, { NodeId: nodeId, IsSync: true }),
      })
      const otherState = loadState === 'loaded' ? 'metadata' : 'loaded'
      const otherSkill: AISkillListItem = { name: 'other', description: '', skill_load_state: otherState }
      req.rawData[field].skills = [{ name: 'old', description: '', skill_load_state: loadState }]
      req.rawData[otherField].skills = [otherSkill]
      const otherGroup = req.rawData[otherField]
      aiTaskDetailDataHandlers[nodeId](req)
      expect(req.rawData[field]).toEqual({
        skills: [{ name: 'new', description: 'review', skill_load_state: loadState, token_count: 0 }],
        total: 132,
        ...pagination,
      })
      expect(req.rawData[otherField]).toBe(otherGroup)
      expect(req.store.getState()[nodeId === 'skill_loaded' ? 'availableSkillsUpdate' : 'loadedSkillsUpdate']).toBe(0)
      expect(req.store.getState()[nodeId === 'skill_loaded' ? 'loadedSkillsUpdate' : 'availableSkillsUpdate']).toBe(1)

      req.res = makeGrpcJsonRes('structured', { skills: [], total: 0, ...pagination }, { NodeId: nodeId })
      aiTaskDetailDataHandlers[nodeId](req)
      expect(req.rawData[field].skills).toEqual([])
      expect(req.rawData[field].total).toBe(0)
      expect(req.rawData[otherField]).toBe(otherGroup)
      expect(req.store.getState()[nodeId === 'skill_loaded' ? 'loadedSkillsUpdate' : 'availableSkillsUpdate']).toBe(2)
    },
  )

  it.each([
    ['skill_loaded', 'skill_available'],
    ['skill_available', 'skill_loaded'],
  ] as const)('%s 与 %s 乱序返回保留两组数据，重复同步不重复追加', (first, second) => {
    const payloads = {
      skill_loaded: { skills: [makeSkillEntry('loaded', 'loaded', 'loaded skill')], total: 1 },
      skill_available: {
        skills: [makeSkillEntry('available', 'metadata', 'available skill')],
        page: 1,
        page_size: 100,
        total: 132,
        has_more: true,
      },
    }
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('structured', payloads[first], { NodeId: first }),
    })
    aiTaskDetailDataHandlers[first](req)
    req.res = makeGrpcJsonRes('structured', payloads[second], { NodeId: second })
    aiTaskDetailDataHandlers[second](req)
    aiTaskDetailDataHandlers[second](req)
    expect(req.rawData.loadedSkills).toEqual({
      total: 1,
      skills: [{ name: 'loaded', description: 'loaded skill', skill_load_state: 'loaded', token_count: 0 }],
    })
    expect(req.rawData.availableSkills).toEqual({
      ...payloads.skill_available,
      skills: [{ name: 'available', description: 'available skill', skill_load_state: 'metadata', token_count: 0 }],
    })
  })

  it('未加载技能后续页追加并按名称去重，第一页刷新替换旧列表', () => {
    const req = makeHandlerRequest({ res: makeGrpcJsonRes('structured', {}, { NodeId: 'skill_available' }) })
    const receivePage = (page: number, names: string[], hasMore: boolean) => {
      req.res = makeGrpcJsonRes(
        'structured',
        {
          skills: names.map((name) => makeSkillEntry(name, 'metadata', `page-${page}`)),
          page,
          page_size: 100,
          total: 132,
          has_more: hasMore,
        },
        { NodeId: 'skill_available' },
      )
      aiTaskDetailDataHandlers.skill_available(req)
    }
    receivePage(1, ['first', 'duplicate'], true)
    receivePage(2, ['duplicate', 'last'], false)
    expect(req.rawData.availableSkills).toEqual({
      skills: [
        { name: 'first', description: 'page-1', skill_load_state: 'metadata', token_count: 0 },
        { name: 'duplicate', description: 'page-2', skill_load_state: 'metadata', token_count: 0 },
        { name: 'last', description: 'page-2', skill_load_state: 'metadata', token_count: 0 },
      ],
      page: 2,
      page_size: 100,
      total: 132,
      has_more: false,
    })
    receivePage(2, ['last'], false)
    expect(req.rawData.availableSkills.skills).toHaveLength(3)
    receivePage(1, ['refreshed'], true)
    expect(req.rawData.availableSkills.skills.map((skill) => skill.name)).toEqual(['refreshed'])
    expect(req.rawData.availableSkills.page).toBe(1)
  })

  it.each([{}, { page: 1 }])('未加载技能错误回包 %j 保留分页和详情并通知完成，可重试原页', (pagination) => {
    vi.mocked(yakitNotify).mockClear()
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        { skills: [], query: '', error: 'failed to read skill directory', ...pagination },
        { NodeId: 'skill_available', IsSync: true, SyncID: 'failed-page' },
      ),
    })
    req.rawData.availableSkills = {
      skills: [{ name: 'existing', description: '', skill_load_state: 'metadata' }],
      total: 132,
      page: 1,
      page_size: 100,
      has_more: true,
    }
    const previous = req.rawData.availableSkills
    const detail = { name: 'existing', loaded: false, skill_md: '# existing' }
    req.rawData.skillDetails.set('existing', detail)

    aiTaskDetailDataHandlers.skill_available(req)

    expect(req.rawData.availableSkills).toBe(previous)
    expect(req.rawData.availableSkills.error).toBe('failed to read skill directory')
    expect(req.rawData.skillDetails.get('existing')).toBe(detail)
    expect(req.store.getState().availableSkillsUpdate).toBe(1)
    expect(req.store.getState().loadedSkillsUpdate).toBe(0)
    expect(yakitNotify).toHaveBeenCalledExactlyOnceWith('error', 'handleAvailableSkills:failed to read skill directory')

    req.res = makeGrpcJsonRes(
      'structured',
      { skills: [makeSkillEntry('retry', 'metadata')], page: 2, page_size: 100, total: 132, has_more: false },
      { NodeId: 'skill_available' },
    )
    aiTaskDetailDataHandlers.skill_available(req)
    expect(req.rawData.availableSkills.page).toBe(2)
    expect(req.rawData.availableSkills.skills.map((skill) => skill.name)).toEqual(['existing', 'retry'])
    expect(req.rawData.availableSkills.error).toBeUndefined()
    expect(req.store.getState().availableSkillsUpdate).toBe(2)
    expect(yakitNotify).toHaveBeenCalledTimes(1)
  })

  it('未加载技能忽略跳页响应，不丢失已获取的分页数据', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          skills: [makeSkillEntry('out-of-order', 'metadata')],
          page: 3,
          page_size: 100,
          total: 132,
          has_more: false,
        },
        { NodeId: 'skill_available' },
      ),
    })
    const previousPage = req.rawData.availableSkills.page
    aiTaskDetailDataHandlers.skill_available(req)
    expect(req.rawData.availableSkills.skills).toEqual([])
    expect(req.rawData.availableSkills.page).toBe(previousPage)
    expect(req.store.getState().loadedSkillsUpdate).toBe(0)
    expect(req.store.getState().availableSkillsUpdate).toBe(0)
  })

  it.each([
    [false, 'skill_loaded', 'loaded'],
    [true, 'skill_available', 'metadata'],
  ] as const)('%s 的缓存收到 %s 时清除状态不匹配的详情', (loaded, nodeId, loadState) => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        { skills: [makeSkillEntry('changed', loadState)], total: 1, page: 1, page_size: 100, has_more: false },
        { NodeId: nodeId },
      ),
    })
    const unchanged = { name: 'unchanged', loaded: true, prompt_content: '保留内容' }
    req.rawData.skillDetails.set('changed', { name: 'changed', loaded })
    req.rawData.skillDetails.set('unchanged', unchanged)
    const otherSession = makeHandlerRequest({ res: req.res })
    otherSession.rawData.skillDetails.set('changed', { name: 'changed', loaded })

    aiTaskDetailDataHandlers[nodeId](req)

    const group = nodeId === 'skill_loaded' ? req.rawData.loadedSkills : req.rawData.availableSkills
    expect(group.skills).toEqual([{ name: 'changed', description: '', skill_load_state: loadState, token_count: 0 }])
    expect(req.rawData.skillDetails.has('changed')).toBe(false)
    expect(req.rawData.skillDetails.get('unchanged')).toBe(unchanged)
    expect(otherSession.rawData.skillDetails.has('changed')).toBe(true)
    expect(req.store.getState()[nodeId === 'skill_loaded' ? 'loadedSkillsUpdate' : 'availableSkillsUpdate']).toBe(1)
  })

  it.each(['skill_loaded', 'skill_available'] as const)('%s 保留加载状态相同的详情缓存', (nodeId) => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          skills: [makeSkillEntry('unchanged', nodeId === 'skill_loaded' ? 'loaded' : 'metadata')],
          total: 1,
          page: 1,
          page_size: 100,
          has_more: false,
        },
        { NodeId: nodeId },
      ),
    })
    const detail = { name: 'unchanged', loaded: nodeId === 'skill_loaded' }
    req.rawData.skillDetails.set('unchanged', detail)
    aiTaskDetailDataHandlers[nodeId](req)
    expect(req.rawData.skillDetails.get('unchanged')).toBe(detail)
  })

  it.each([
    ['thought', 'skill_loaded'],
    ['thought', 'skill_available'],
    ['structured', 'session_snapshot'],
  ])('技能列表忽略不匹配的 Type=%s NodeId=%s', (type, nodeId) => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(type, [{ name: 'ignored' }], { NodeId: nodeId }),
    })
    aiTaskDetailDataHandlers.skill_loaded(req)
    aiTaskDetailDataHandlers.skill_available(req)
    expect(req.rawData.loadedSkills.skills).toEqual([])
    expect(req.rawData.availableSkills.skills).toEqual([])
    expect(req.store.getState().loadedSkillsUpdate).toBe(0)
    expect(req.store.getState().availableSkillsUpdate).toBe(0)
  })

  it('capability_inventory 按加载状态重新分类两组技能，保留字段并兼容缺失状态', () => {
    const taskId = 'legacy-skill-state'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          fixed: {
            skills: [
              { name: 'fixed-loaded', verbose_name: '已加载', category: 'skill', skill_load_state: 'loaded' },
              {
                name: 'fixed-metadata',
                verbose_name: '可加载',
                description: '技能描述',
                category: 'skill',
                skill_load_state: 'metadata',
                token_count: 0,
              },
              { name: 'fixed-missing', verbose_name: '缺失状态', category: 'skill' },
              { name: 'fixed-empty', verbose_name: '空状态', category: 'skill', skill_load_state: '' },
            ],
          },
          dynamic: {
            skills: [
              {
                name: 'dynamic-loaded',
                description: '动态来源',
                category: 'skill',
                skill_load_state: 'loaded',
                token_count: 123,
              },
              { name: 'dynamic-metadata', category: 'skill', skill_load_state: 'metadata' },
            ],
          },
        },
        { NodeId: 'capability_inventory', TaskId: taskId },
      ),
    })

    aiTaskDetailDataHandlers.capability_inventory(req)

    const skills = req.rawData.taskDetailsMap.get(taskId)!.skills
    expect(skills.fixed.map((skill) => skill.name)).toEqual(['fixed-loaded', 'dynamic-loaded'])
    expect(skills.fixed[1]).toMatchObject({
      verbose_name: 'dynamic-loaded',
      description: '动态来源',
      skill_load_state: 'loaded',
      token_count: 123,
    })
    expect(skills.dynamic.map((skill) => skill.name)).toEqual([
      'fixed-metadata',
      'fixed-missing',
      'fixed-empty',
      'dynamic-metadata',
    ])
    expect(skills.dynamic[0]).toMatchObject({ description: '技能描述', skill_load_state: 'metadata', token_count: 0 })
    expect(skills.dynamic[1].skill_load_state).toBe('')
    expect(skills.dynamic[2].skill_load_state).toBe('')
  })

  it.each(['capability_inventory', 'task_snapshot'] as const)('%s 随加载状态变化移动技能且不残留旧分组', (nodeId) => {
    const taskId = 'skill-state-transition'
    const { rawData, store } = makeHandlerRequest({ res: makeGrpcJsonRes('structured', {}) })
    const states = ['metadata', 'loaded', 'metadata'] as const

    states.forEach((state, index) => {
      const payload =
        nodeId === 'task_snapshot'
          ? {
              task_id: taskId,
              revision: index + 1,
              snapshot: {
                capabilities: [
                  { name: 'skill', type: 'skill', position: 'Dynamic', data: { skill_load_state: state } },
                ],
              },
            }
          : {
              fixed: { skills: [] },
              dynamic: { skills: [{ name: 'skill', description: '', category: 'skill', skill_load_state: state }] },
            }
      const req = makeHandlerRequest({
        rawData,
        store,
        res: makeGrpcJsonRes('structured', payload, { NodeId: nodeId, TaskId: taskId }),
      })
      aiTaskDetailDataHandlers[nodeId](req)

      const skills = rawData.taskDetailsMap.get(taskId)!.skills
      expect(skills.fixed.map((skill) => skill.name)).toEqual(state === 'loaded' ? ['skill'] : [])
      expect(skills.dynamic.map((skill) => skill.name)).toEqual(state === 'loaded' ? [] : ['skill'])
    })
  })

  it.each([
    ['capability_inventory', 'structured', { fixed: { tools: [] } }],
    ['perception', 'perception', { summary: 'updated perception' }],
  ] as const)('%s notifies after writing task details', (nodeId, type, payload) => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(type, payload, { NodeId: nodeId, TaskId: 'task-detail-notify' }),
    })
    const listener = vi.fn(() => {
      expect(req.rawData.taskDetailsMap.has('task-detail-notify')).toBe(true)
    })
    req.store.subscribe(listener)

    aiTaskDetailDataHandlers[nodeId](req)

    expect(req.store.getState().taskDetailsUpdate).toBe(1)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('D8: handler keys exist', () => {
    for (const key of [
      'capability_inventory',
      'perception',
      'current_task_todo_list_update',
      'session_snapshot',
      'task_snapshot',
    ] as const) {
      expect(typeof aiTaskDetailDataHandlers[key]).toBe('function')
    }
  })

  it('D8: current_task_todo_list_update bumps chatTodoListUpdate and populates taskDetailsMap (reAct)', () => {
    const taskId = 'task-detail-1'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'current_task_todo_list_update',
        {
          items: [
            { id: '1', status: AIToDoListStatusEnum.Pending, scope_task_id: taskId },
            { id: '2', status: AIToDoListStatusEnum.Pending, scope_task_id: '' },
          ],
          task_id: taskId,
        },
        { NodeId: 'current_task_todo_list', TaskId: taskId },
      ),
      chatType: 'reAct',
    })
    const before = req.store.getState().chatTodoListUpdate
    aiTaskDetailDataHandlers.current_task_todo_list_update(req)
    expect(req.store.getState().taskDetailsUpdate).toBe(1)
    // reAct 分支应触发 chatTodoListUpdate
    expect(req.store.getState().chatTodoListUpdate).toBeGreaterThan(before)
    // taskDetailsMap 应写入对应 taskId 的条目
    const detail = req.rawData.taskDetailsMap.get(taskId)
    expect(detail).toBeDefined()
    expect(detail!.todoList.items.length).toBeGreaterThan(0)
  })

  it('D8: current_task_todo_list_update with task chatType does not bump chatTodoListUpdate but still writes taskDetailsMap', () => {
    const taskId = 'task-detail-2'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'current_task_todo_list_update',
        {
          items: [{ id: '1', status: AIToDoListStatusEnum.Pending, scope_task_id: '' }],
          task_id: taskId,
        },
        { NodeId: 'current_task_todo_list', TaskId: taskId },
      ),
      chatType: 'task',
    })
    const before = req.store.getState().chatTodoListUpdate
    aiTaskDetailDataHandlers.current_task_todo_list_update(req)
    // task 分支不应触发 chatTodoListUpdate
    expect(req.store.getState().taskDetailsUpdate).toBe(1)
    expect(req.store.getState().chatTodoListUpdate).toBe(before)
    // 但 taskDetailsMap 仍应写入
    expect(req.rawData.taskDetailsMap.get(taskId)).toBeDefined()
  })

  it('session_snapshot writes flow/risk aggregates and ignores stale revisions', () => {
    const taskId = 'task-snapshot-1'
    const snapshot = {
      revision: 2,
      execution: {
        http_flow_count: 42,
        risk_count: 22,
        risk_level_count: { critical: 4, high: 6, warning: 1, low: 3, info: 5, other: 3, total: 22 },
      },
      background_processes: [],
    }
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('structured', snapshot, {
        NodeId: 'session_snapshot',
        TaskId: taskId,
        IsJson: true,
        IsSystem: true,
      }),
    })

    aiTaskDetailDataHandlers.session_snapshot(req)
    const detail = req.rawData.taskDetailsMap.get(taskId)
    expect(detail?.execution?.http_flow_count).toBe(42)
    expect(detail?.execution?.risk_level_count).toEqual(snapshot.execution.risk_level_count)
    expect(detail?.sessionSnapshotRevision).toBe(2)
    expect(req.store.getState().taskDetailsUpdate).toBe(1)

    const staleRequest = makeHandlerRequest({
      rawData: req.rawData,
      store: req.store,
      res: makeGrpcJsonRes(
        'structured',
        { ...snapshot, revision: 1, execution: { ...snapshot.execution, http_flow_count: 7 } },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(staleRequest)
    expect(req.store.getState().taskDetailsUpdate).toBe(1)
    expect(req.rawData.taskDetailsMap.get(taskId)?.execution?.http_flow_count).toBe(42)
  })

  it('session_snapshot ignores responses that are not structured', () => {
    const taskId = 'task-snapshot-unstructured'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'session_snapshot',
        { revision: 1, execution: { http_flow_count: 99 } },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })

    aiTaskDetailDataHandlers.session_snapshot(req)

    expect(req.rawData.taskDetailsMap.has(taskId)).toBe(false)
  })

  it('current_task_todo_list_update records iteration_index as step', () => {
    const taskId = 'task-iteration-todo'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'current_task_todo_list_update',
        { items: [], task_id: taskId, iteration_index: 7 },
        { NodeId: 'current_task_todo_list', TaskId: taskId },
      ),
    })
    aiTaskDetailDataHandlers.current_task_todo_list_update(req)
    expect(req.rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(7)
  })

  it('current_task_todo_list_update never regresses execution_rounds on out-of-order iteration_index', () => {
    const taskId = 'task-iteration-todo-max'
    const { rawData, store } = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'current_task_todo_list_update',
        { items: [], task_id: taskId, iteration_index: 7 },
        { NodeId: 'current_task_todo_list', TaskId: taskId },
      ),
    })
    const makeTodoReq = (iteration_index: number) =>
      makeHandlerRequest({
        rawData,
        store,
        res: makeGrpcJsonRes(
          'current_task_todo_list_update',
          { items: [], task_id: taskId, iteration_index },
          { NodeId: 'current_task_todo_list', TaskId: taskId },
        ),
      })

    aiTaskDetailDataHandlers.current_task_todo_list_update(makeTodoReq(7))
    expect(rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(7)

    // 乱序迟到的更小 iteration_index 不回退步数
    aiTaskDetailDataHandlers.current_task_todo_list_update(makeTodoReq(3))
    expect(rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(7)

    aiTaskDetailDataHandlers.current_task_todo_list_update(makeTodoReq(9))
    expect(rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(9)
  })

  it('session_snapshot keeps client-side step when overwriting execution', () => {
    const taskId = 'task-iteration-snapshot'
    const todoReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'current_task_todo_list_update',
        { items: [], task_id: taskId, iteration_index: 5 },
        { NodeId: 'current_task_todo_list', TaskId: taskId },
      ),
    })
    aiTaskDetailDataHandlers.current_task_todo_list_update(todoReq)

    const snapshotReq = makeHandlerRequest({
      rawData: todoReq.rawData,
      store: todoReq.store,
      res: makeGrpcJsonRes(
        'structured',
        { revision: 1, execution: { http_flow_count: 1 }, background_processes: [] },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(snapshotReq)

    const detail = todoReq.rawData.taskDetailsMap.get(taskId)
    expect(detail?.execution?.http_flow_count).toBe(1)
    expect(detail?.execution?.execution_rounds).toBe(5)
  })

  it('session_snapshot writes sessionTaskList from tasks', () => {
    const tasks = [
      {
        task_id: 'task-list-1',
        task_name: '列表任务一',
        attempt: 1,
        status: 'running',
        is_final: false,
        updated_at: 11,
      },
      {
        task_id: 'task-list-2',
        task_name: '列表任务二',
        attempt: 2,
        status: 'done',
        is_final: true,
        updated_at: 22,
      },
    ]
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        { revision: 1, execution: { http_flow_count: 1 }, background_processes: [], tasks },
        { NodeId: 'session_snapshot', TaskId: 'task-list-1', IsJson: true, IsSystem: true },
      ),
    })

    aiTaskDetailDataHandlers.session_snapshot(req)

    expect(req.store.getState().sessionTaskList).toEqual(tasks)
    expect(req.store.getState().sessionTaskListRevision).toBe(1)
  })

  it('session_snapshot 无 TaskId 时仍写入会话累计 execution，不写 taskDetailsMap', () => {
    const snapshot = {
      revision: 3,
      execution: {
        http_flow_count: 18,
        risk_level_count: { high: 2, total: 2 },
      },
    }
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('structured', snapshot, {
        NodeId: 'session_snapshot',
        IsJson: true,
        IsSystem: true,
      }),
    })

    aiTaskDetailDataHandlers.session_snapshot(req)

    expect(req.rawData.taskDetailsMap.size).toBe(0)
    expect(req.store.getState().sessionSnapshot?.execution.http_flow_count).toBe(18)
    expect(req.store.getState().sessionSnapshot?.execution.risk_level_count).toEqual(
      snapshot.execution.risk_level_count,
    )
    expect(req.store.getState().sessionSnapshotRevision).toBe(3)
  })

  it('session_snapshot 无 TaskId 时旧 revision 不回退会话累计 execution', () => {
    const newerReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        { revision: 8, execution: { http_flow_count: 30 } },
        { NodeId: 'session_snapshot', IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(newerReq)

    const staleReq = makeHandlerRequest({
      rawData: newerReq.rawData,
      store: newerReq.store,
      res: makeGrpcJsonRes(
        'structured',
        { revision: 2, execution: { http_flow_count: 1 } },
        { NodeId: 'session_snapshot', IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(staleReq)

    expect(newerReq.store.getState().sessionSnapshot?.execution.http_flow_count).toBe(30)
    expect(newerReq.store.getState().sessionSnapshotRevision).toBe(8)
  })

  it('session_snapshot 旧 revision 的 tasks 不回退已更新的 sessionTaskList', () => {
    const newerTasks = [
      {
        task_id: 'task-a',
        task_name: 'A',
        attempt: 1,
        status: 'running',
        is_final: false,
        updated_at: 10,
      },
      {
        task_id: 'task-b',
        task_name: 'B',
        attempt: 1,
        status: 'done',
        is_final: true,
        updated_at: 20,
      },
    ]
    const newerReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 10,
          execution: { http_flow_count: 10 },
          background_processes: [],
          tasks: newerTasks,
        },
        { NodeId: 'session_snapshot', TaskId: 'task-a', IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(newerReq)
    expect(newerReq.store.getState().sessionTaskList).toEqual(newerTasks)
    expect(newerReq.store.getState().sessionTaskListRevision).toBe(10)

    const staleReq = makeHandlerRequest({
      rawData: newerReq.rawData,
      store: newerReq.store,
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 9,
          execution: { http_flow_count: 1 },
          background_processes: [],
          tasks: [
            {
              task_id: 'task-a',
              task_name: 'A',
              attempt: 1,
              status: 'running',
              is_final: false,
              updated_at: 10,
            },
          ],
        },
        { NodeId: 'session_snapshot', TaskId: 'task-a', IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(staleReq)

    expect(newerReq.store.getState().sessionTaskList).toEqual(newerTasks)
    expect(newerReq.store.getState().sessionTaskListRevision).toBe(10)
    expect(newerReq.rawData.taskDetailsMap.get('task-a')?.execution?.http_flow_count).toBe(10)
  })

  it('task_snapshot writes execution/todo/perception into taskDetailsMap', () => {
    const taskId = 'task-full-snapshot'
    const req = makeHandlerRequest({
      chatType: 'reAct',
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          attempt: 1,
          status: 'running',
          is_final: false,
          revision: 3,
          updated_at: 100,
          snapshot: {
            execution: {
              task_name: '完整任务',
              http_flow_count: 8,
              risk_count: 2,
              execution_rounds: 4,
            },
            perception: {
              summary: '快照感知摘要',
              last_trigger: 'tool_call',
              last_update_at: 12345,
              confidence: 0.9,
            },
            capabilities: [],
          },
          todo: {
            items: [{ id: 'todo-1', status: AIToDoListStatusEnum.Pending, content: '待办一', scope_task_id: taskId }],
            stats: { pending: 1, doing: 0, done: 0, skipped: 0, deleted: 0 },
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })

    const beforeTodoUpdate = req.store.getState().chatTodoListUpdate
    aiTaskDetailDataHandlers.task_snapshot(req)
    expect(req.store.getState().taskDetailsUpdate).toBe(1)

    const detail = req.rawData.taskDetailsMap.get(taskId)
    expect(detail).toBeDefined()
    expect(detail?.execution?.task_name).toBe('完整任务')
    expect(detail?.execution?.http_flow_count).toBe(8)
    expect(detail?.execution?.execution_rounds).toBe(4)
    expect(detail?.perception?.summary).toBe('快照感知摘要')
    expect(detail?.perception?.trigger).toBe('tool_call')
    expect(detail?.perception?.timestamp).toBe(12345)
    expect(detail?.todoList?.items?.length).toBe(1)
    expect(req.store.getState().chatTodoListUpdate).toBeGreaterThan(beforeTodoUpdate)
    expect(detail?.todoList?.items?.[0]?.content).toBe('待办一')
    expect(detail?.taskSnapshotRevision).toBe(3)
  })

  it('task_snapshot with task chatType writes todo but does not bump chatTodoListUpdate', () => {
    const taskId = 'task-todo-no-bump'
    const req = makeHandlerRequest({
      chatType: 'task',
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 1,
          todo: {
            items: [{ id: 'todo-1', status: AIToDoListStatusEnum.Pending, content: '规划待办', scope_task_id: taskId }],
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    const before = req.store.getState().chatTodoListUpdate
    aiTaskDetailDataHandlers.task_snapshot(req)
    expect(req.rawData.taskDetailsMap.get(taskId)?.todoList?.items?.[0]?.content).toBe('规划待办')
    expect(req.store.getState().chatTodoListUpdate).toBe(before)
  })

  it('task_snapshot ignores stale revisions before mutating cached details', () => {
    const taskId = 'task-stale-snapshot'
    const newerReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 5,
          snapshot: {
            execution: { task_name: '新快照', http_flow_count: 10 },
            perception: { summary: '新感知', last_update_at: 200 },
          },
          todo: {
            items: [{ id: 'todo-new', status: AIToDoListStatusEnum.Doing, content: '新待办', scope_task_id: taskId }],
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.task_snapshot(newerReq)
    expect(newerReq.store.getState().taskDetailsUpdate).toBe(1)
    expect(newerReq.rawData.taskDetailsMap.get(taskId)?.execution?.http_flow_count).toBe(10)
    expect(newerReq.rawData.taskDetailsMap.get(taskId)?.taskSnapshotRevision).toBe(5)

    const staleReq = makeHandlerRequest({
      rawData: newerReq.rawData,
      store: newerReq.store,
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 3,
          snapshot: {
            execution: { task_name: '旧快照', http_flow_count: 1 },
            perception: { summary: '旧感知', last_update_at: 100 },
          },
          todo: {
            items: [{ id: 'todo-old', status: AIToDoListStatusEnum.Pending, content: '旧待办', scope_task_id: taskId }],
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.task_snapshot(staleReq)
    expect(newerReq.store.getState().taskDetailsUpdate).toBe(1)

    const detail = newerReq.rawData.taskDetailsMap.get(taskId)
    expect(detail?.execution?.task_name).toBe('新快照')
    expect(detail?.execution?.http_flow_count).toBe(10)
    expect(detail?.perception?.summary).toBe('新感知')
    expect(detail?.todoList?.items?.[0]?.content).toBe('新待办')
    expect(detail?.taskSnapshotRevision).toBe(5)
  })

  it('session_snapshot rev=N 后再 task_snapshot rev=N：互补字段仍写入', () => {
    const taskId = 'task-cross-channel-rev'
    const sessionReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 5,
          execution: { task_name: '会话快照', http_flow_count: 9 },
          background_processes: [],
        },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(sessionReq)
    expect(sessionReq.rawData.taskDetailsMap.get(taskId)?.sessionSnapshotRevision).toBe(5)
    expect(sessionReq.rawData.taskDetailsMap.get(taskId)?.taskSnapshotRevision).toBe(0)

    const taskReq = makeHandlerRequest({
      rawData: sessionReq.rawData,
      store: sessionReq.store,
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 5,
          snapshot: {
            execution: { task_name: '任务快照', http_flow_count: 9 },
            perception: { summary: '同 rev 感知', last_update_at: 10 },
          },
          todo: {
            items: [
              { id: 'todo-cross', status: AIToDoListStatusEnum.Pending, content: '同 rev 待办', scope_task_id: taskId },
            ],
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.task_snapshot(taskReq)

    const detail = sessionReq.rawData.taskDetailsMap.get(taskId)
    expect(detail?.sessionSnapshotRevision).toBe(5)
    expect(detail?.taskSnapshotRevision).toBe(5)
    expect(detail?.perception?.summary).toBe('同 rev 感知')
    expect(detail?.todoList?.items?.[0]?.content).toBe('同 rev 待办')
  })

  it('task_snapshot 技能按加载状态分类，其他能力按 position 分类，加载状态优先 data 再回退 stage', () => {
    const taskId = 'task-capabilities'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          attempt: 1,
          status: 'running',
          is_final: false,
          revision: 1,
          updated_at: 1,
          snapshot: {
            execution: { task_name: '能力清单任务' },
            capabilities: [
              // 空名跳过
              { name: '  ', type: 'tool', stage: '', position: 'Fixed' },
              // skill：忽略 position，按加载状态分类，data 优先于 stage=loaded
              { name: 'skill-fixed', type: 'skill', stage: '', position: 'Fixed' },
              {
                name: 'skill-fixed-data-priority',
                type: 'skill',
                stage: 'loaded',
                position: 'Fixed',
                data: { skill_load_state: 'metadata', token_count: 123 },
              },
              {
                name: 'skill-fixed-from-data',
                type: 'skill',
                stage: 'metadata',
                position: 'Fixed',
                data: { skill_load_state: 'loaded' },
              },
              {
                name: 'skill-data-priority',
                type: 'skill',
                stage: 'loaded',
                position: 'Dynamic',
                data: { skill_load_state: 'metadata', token_count: 0 },
              },
              {
                name: 'skill-from-data',
                type: 'skill',
                stage: 'metadata',
                position: 'Dynamic',
                data: { skill_load_state: 'loaded', token_count: 456 },
              },
              { name: 'skill-default', type: 'skill', stage: 'schema', position: 'Dynamic' },
              { name: 'skill-fixed-stage-fallback', type: 'skill', stage: 'loaded', position: 'Fixed' },
              { name: 'skill-stage-fallback', type: 'skill', stage: 'loaded', position: 'Dynamic' },
              {
                name: 'skill-empty-state',
                type: 'skill',
                stage: 'loaded',
                position: 'Dynamic',
                data: { skill_load_state: '' },
              },
              // forge
              { name: 'forge-fixed', type: 'forge', stage: '', position: 'Fixed' },
              { name: 'forge-dynamic', type: 'forge', stage: '', position: 'Dynamic' },
              // mcp_server：有意不进 UI 桶（legacy 一致，见 planItemDetailsToCapabilityFields 注释）
              { name: 'mcp-server-1', type: 'mcp_server', stage: '', position: 'Fixed' },
              // tool / plugin / mcp → tools 再按 category 分桶
              { name: 'tool-fixed', type: 'tool', stage: '', position: 'Fixed' },
              { name: 'tool-dynamic', type: 'aitool', stage: '', position: 'Dynamic' },
              { name: 'plugin-fixed', type: 'plugin', stage: '', position: 'Fixed' },
              { name: 'plugin-dynamic', type: 'plugin', stage: '', position: 'Dynamic' },
              { name: 'mcp-fixed', type: 'mcp', stage: '', position: 'Fixed' },
              { name: 'mcp-dynamic', type: 'mcp', stage: '', position: 'Dynamic' },
            ],
          },
          todo: {
            items: [],
            stats: { pending: 0, doing: 0, done: 0, skipped: 0, deleted: 0 },
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })

    aiTaskDetailDataHandlers.task_snapshot(req)
    const detail = req.rawData.taskDetailsMap.get(taskId)
    expect(detail).toBeDefined()

    expect(detail!.skills.fixed.map((i) => ({ name: i.name, state: i.skill_load_state }))).toEqual([
      { name: 'skill-fixed-from-data', state: 'loaded' },
      { name: 'skill-fixed-stage-fallback', state: 'loaded' },
      { name: 'skill-from-data', state: 'loaded' },
      { name: 'skill-stage-fallback', state: 'loaded' },
    ])
    expect(detail!.skills.fixed[2].token_count).toBe(456)
    expect(detail!.skills.fixed[0].token_count).toBeUndefined()
    expect(detail!.skills.dynamic[1].token_count).toBe(123)
    expect(detail!.skills.dynamic[2].token_count).toBe(0)
    expect(detail!.skills.dynamic[3].token_count).toBeUndefined()
    expect(detail!.skills.dynamic.map((i) => ({ name: i.name, state: i.skill_load_state }))).toEqual([
      { name: 'skill-fixed', state: 'metadata' },
      { name: 'skill-fixed-data-priority', state: 'metadata' },
      { name: 'skill-data-priority', state: 'metadata' },
      { name: 'skill-default', state: 'metadata' },
      { name: 'skill-empty-state', state: '' },
    ])

    expect(detail!.forges.fixed.map((i) => i.name)).toEqual(['forge-fixed'])
    expect(detail!.forges.dynamic.map((i) => i.name)).toEqual(['forge-dynamic'])

    expect(detail!.tool.fixed.map((i) => i.name)).toEqual(['tool-fixed'])
    expect(detail!.tool.dynamic.map((i) => i.name)).toEqual(['tool-dynamic'])
    expect(detail!.plugins.fixed.map((i) => i.name)).toEqual(['plugin-fixed'])
    expect(detail!.plugins.dynamic.map((i) => i.name)).toEqual(['plugin-dynamic'])
    expect(detail!.mcp.fixed.map((i) => i.name)).toEqual(['mcp-fixed'])
    expect(detail!.mcp.dynamic.map((i) => i.name)).toEqual(['mcp-dynamic'])
  })

  it.each(['Fixed', 'Dynamic'])('task_snapshot %s skill 原样透传 token_count', (position) => {
    const taskId = 'task-token-count'
    const tokenCounts = [undefined, null, -1, '123', true, 0, 456]
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 1,
          snapshot: {
            capabilities: tokenCounts.map((tokenCount, index) => ({
              name: `skill-${index}`,
              type: 'skill',
              stage: 'loaded',
              position,
              data: { token_count: tokenCount },
            })),
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.task_snapshot(req)
    const skills = req.rawData.taskDetailsMap.get(taskId)!.skills
    expect(skills.fixed.map((item) => item.token_count)).toEqual(tokenCounts)
    expect(skills.dynamic).toEqual([])
  })

  it('task_snapshot capabilities=[] 整表清空，不残留旧 tool/forge/技能', () => {
    const taskId = 'task-capabilities-clear'
    const seeded = makeHandlerRequest({
      chatType: 'reAct',
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 1,
          snapshot: {
            capabilities: [
              { name: 'old-tool', type: 'tool', stage: '', position: 'Fixed' },
              { name: 'old-skill', type: 'skill', stage: '', position: 'Fixed' },
              { name: 'old-forge', type: 'forge', stage: '', position: 'Dynamic' },
            ],
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.task_snapshot(seeded)
    expect(seeded.rawData.taskDetailsMap.get(taskId)?.tool.fixed).toHaveLength(1)
    expect(seeded.rawData.taskDetailsMap.get(taskId)?.skills.dynamic).toHaveLength(1)
    expect(seeded.rawData.taskDetailsMap.get(taskId)?.forges.dynamic).toHaveLength(1)

    const clearReq = makeHandlerRequest({
      chatType: 'reAct',
      rawData: seeded.rawData,
      store: seeded.store,
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 2,
          snapshot: { capabilities: [] },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    // reAct + 无 todo：不得 bump chatTodoListUpdate（守卫 todoUpdated）
    const beforeTodoUpdate = clearReq.store.getState().chatTodoListUpdate
    aiTaskDetailDataHandlers.task_snapshot(clearReq)
    expect(clearReq.store.getState().chatTodoListUpdate).toBe(beforeTodoUpdate)

    const detail = seeded.rawData.taskDetailsMap.get(taskId)
    expect(detail?.tool.fixed).toEqual([])
    expect(detail?.tool.dynamic).toEqual([])
    expect(detail?.skills.fixed).toEqual([])
    expect(detail?.skills.dynamic).toEqual([])
    expect(detail?.forges.fixed).toEqual([])
    expect(detail?.forges.dynamic).toEqual([])
    expect(detail?.plugins.fixed).toEqual([])
    expect(detail?.mcp.fixed).toEqual([])
  })

  it('session_snapshot merges execution_rounds into step and never regresses', () => {
    const taskId = 'task-snapshot-rounds'
    const firstReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        { revision: 1, execution: { http_flow_count: 1, execution_rounds: 6 }, background_processes: [] },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    const { rawData } = firstReq
    const makeFollowUpReq = (revision: number, execution_rounds: number) =>
      makeHandlerRequest({
        rawData,
        res: makeGrpcJsonRes(
          'structured',
          { revision, execution: { http_flow_count: 1, execution_rounds }, background_processes: [] },
          { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
        ),
      })

    // 快照自带的 execution_rounds 应写入 step
    aiTaskDetailDataHandlers.session_snapshot(firstReq)
    expect(rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(6)

    // 后续快照 execution_rounds 变小时(事件乱序/回放)不回退已记录的步数
    aiTaskDetailDataHandlers.session_snapshot(makeFollowUpReq(2, 4))
    expect(rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(6)

    // execution_rounds 变大时正常前进
    aiTaskDetailDataHandlers.session_snapshot(makeFollowUpReq(3, 9))
    expect(rawData.taskDetailsMap.get(taskId)?.execution?.execution_rounds).toBe(9)
  })

  it('async_execution 写入快照，并按 revision 丢掉旧响应', () => {
    vi.mocked(yakitNotify).mockClear()
    const execution = {
      execute_id: 'exec-1',
      metadata: { name: 'capture' },
      state: 'running',
      revision: 2,
    }
    const req = makeHandlerRequest({
      sessionId: 'session-1',
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 2,
          session_id: 'session-1',
          current_task_id: 'task-1',
          running_count: 1,
          updated_at: 10,
          executions: [execution],
        },
        { NodeId: 'async_execution' },
      ),
    })

    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution).toMatchObject({ revision: 2, running_count: 1, executions: [execution] })
    expect(req.store.getState().asyncExecutionUpdate).toBe(1)

    req.res = makeGrpcJsonRes(
      'structured',
      { revision: 1, session_id: 'session-1', running_count: 0, updated_at: 11, executions: [] },
      { NodeId: 'async_execution' },
    )
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution?.revision).toBe(2)
    expect(req.store.getState().asyncExecutionUpdate).toBe(1)

    req.res = makeGrpcJsonRes(
      'structured',
      { revision: 2, session_id: 'session-1', running_count: 0, updated_at: 12, executions: [] },
      { NodeId: 'async_execution' },
    )
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution?.running_count).toBe(1)

    req.res = makeGrpcJsonRes(
      'structured',
      {
        revision: 3,
        session_id: 'other-session',
        running_count: 0,
        updated_at: 13,
        executions: [],
      },
      { NodeId: 'async_execution' },
    )
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution?.revision).toBe(2)

    req.res = makeGrpcJsonRes('structured', { error: 'not found' }, { NodeId: 'async_execution' })
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution?.revision).toBe(2)
    expect(req.rawData.asyncExecution?.executions).toEqual([execution])
    expect(yakitNotify).toHaveBeenCalledWith('error', 'handleAsyncExecution:not found')

    req.res = makeGrpcJsonRes(
      'structured',
      {
        error: 'stop failed',
        revision: 9,
        session_id: 'session-1',
        running_count: 0,
        updated_at: 99,
        executions: [],
      },
      { NodeId: 'async_execution' },
    )
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution).toMatchObject({
      revision: 2,
      running_count: 1,
      executions: [execution],
      error: 'stop failed',
    })
    expect(yakitNotify).toHaveBeenCalledWith('error', 'handleAsyncExecution:stop failed')

    req.res = makeGrpcJsonRes(
      'structured',
      {
        revision: 4,
        session_id: 'session-1',
        running_count: 1,
        updated_at: 14,
        executions: [{ ...execution, state: 'stopping' }],
      },
      { NodeId: 'async_execution' },
    )
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution).toMatchObject({ revision: 4, running_count: 1 })
    expect(req.store.getState().asyncExecutionUpdate).toBe(4)

    req.res = makeGrpcJsonRes(
      'structured',
      { error: 'wrong session', session_id: 'other-session', executions: [] },
      { NodeId: 'async_execution' },
    )
    aiTaskDetailDataHandlers.async_execution(req)
    expect(req.rawData.asyncExecution?.revision).toBe(4)
    expect(req.rawData.asyncExecution?.error).toBeUndefined()
    expect(yakitNotify).not.toHaveBeenCalledWith('error', 'handleAsyncExecution:wrong session')

    const missingCountReq = makeHandlerRequest({
      sessionId: 'session-1',
      res: makeGrpcJsonRes(
        'structured',
        {
          session_id: 'session-1',
          updated_at: 1,
          executions: [
            { execute_id: 'exec-run', state: 'running' },
            { execute_id: 'exec-done', state: 'completed' },
          ],
        },
        { NodeId: 'async_execution' },
      ),
    })
    aiTaskDetailDataHandlers.async_execution(missingCountReq)
    expect(missingCountReq.rawData.asyncExecution).toMatchObject({ revision: 0, running_count: 1 })
  })

  it('ui_question 与 user_message 实时写入对应任务的 clarifications 状态与回答摘要', async () => {
    const taskId = 'task-live-q'
    const baseReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'ui_question',
        {
          id: 'q-1',
          taskId,
          mode: 'blocking',
          state: 'pending',
          touched: false,
          questions: [
            {
              id: 'workspace',
              title: '选择目标工作区',
              prompt: '请选择要移动到的工作区',
              multiple: false,
              allowFreeText: false,
              options: [
                { id: '1', label: 'default' },
                { id: '6', label: '789' },
              ],
            },
          ],
        },
        { ID: 10, Timestamp: 1700000010, IsJson: true },
      ),
    })

    await aiInteractiveUIHandlers.ui_question(baseReq)
    expect(baseReq.rawData.taskDetailsMap.get(taskId)?.clarifications).toMatchObject({
      stats: { total: 1, pending: 1, submitted: 0, skipped: 0 },
      items: [
        {
          id: 'q-1',
          task_id: taskId,
          mode: 'blocking',
          kind: 'choice',
          title: '选择目标工作区',
          state: 'pending',
        },
      ],
    })

    await aiInteractiveUIHandlers.user_message({
      ...baseReq,
      res: makeGrpcJsonRes(
        'user_message',
        {
          id: 'sub-1',
          text: '对追问的回答：\n1. 选择目标工作区（请选择要移动到的工作区）：789',
          metadata: {
            id: 'sub-1',
            source: 'questionnaire',
            requestId: 'q-1',
            answers: [{ questionId: 'workspace', selected: ['6'], text: '' }],
          },
        },
        { ID: 11, Timestamp: 1700000020, IsJson: true },
      ),
    })

    const detail = baseReq.rawData.taskDetailsMap.get(taskId)
    expect(detail?.clarifications?.stats).toMatchObject({ total: 1, pending: 0, submitted: 1 })
    expect(detail?.clarifications?.items[0]).toMatchObject({
      id: 'q-1',
      state: 'submitted',
      answer: '选择目标工作区（请选择要移动到的工作区）：789',
    })
  })

  it('session_snapshot 与 task_snapshot 同步 clarifications，并支持跨任务更新已结束任务的补答状态', () => {
    const firstReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 1,
          execution: { http_flow_count: 0 },
          background_processes: [],
          clarifications: {
            stats: {
              total: 1,
              pending: 0,
              submitted: 0,
              skipped: 0,
              expired: 0,
              cancelled: 0,
              resolved: 0,
              deferred: 1,
            },
            by_task: [
              {
                task_id: 'task-1',
                stats: {
                  total: 1,
                  pending: 0,
                  submitted: 0,
                  skipped: 0,
                  expired: 0,
                  cancelled: 0,
                  resolved: 0,
                  deferred: 1,
                },
                items: [
                  {
                    id: 'q-defer',
                    task_id: 'task-1',
                    mode: 'async',
                    kind: 'choice',
                    title: '后续补充配置',
                    summary: '后续补充配置',
                    state: 'pending',
                    resolution: 'deferred',
                    resolve_reason: '先交付主流程',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: 'task-1', IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(firstReq)
    expect(firstReq.rawData.taskDetailsMap.get('task-1')?.clarifications?.stats.deferred).toBe(1)

    // 在 task-2 的 session_snapshot 中携带 task-1 延迟追问被回答后的快照
    aiTaskDetailDataHandlers.session_snapshot({
      ...firstReq,
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 2,
          execution: { http_flow_count: 0 },
          background_processes: [],
          clarifications: {
            stats: {
              total: 1,
              pending: 0,
              submitted: 1,
              skipped: 0,
              expired: 0,
              cancelled: 0,
              resolved: 0,
              deferred: 0,
            },
            by_task: [
              {
                task_id: 'task-1',
                stats: {
                  total: 1,
                  pending: 0,
                  submitted: 1,
                  skipped: 0,
                  expired: 0,
                  cancelled: 0,
                  resolved: 0,
                  deferred: 0,
                },
                items: [
                  {
                    id: 'q-defer',
                    task_id: 'task-1',
                    mode: 'async',
                    kind: 'choice',
                    title: '后续补充配置',
                    summary: '后续补充配置',
                    state: 'submitted',
                    answer: '后续补充配置：开启',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: 'task-2', IsJson: true, IsSystem: true },
      ),
    })
    expect(firstReq.rawData.taskDetailsMap.get('task-1')?.clarifications?.items[0]).toMatchObject({
      state: 'submitted',
      answer: '后续补充配置：开启',
    })

    // task_snapshot 独立回包写入历史任务 clarifications
    aiTaskDetailDataHandlers.task_snapshot({
      ...firstReq,
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: 'task-history-q',
          attempt: 1,
          status: 'completed',
          is_final: true,
          revision: 3,
          updated_at: 100,
          clarifications: {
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
            items: [
              {
                id: 'q-hist',
                task_id: 'task-history-q',
                mode: 'blocking',
                kind: 'choice',
                title: '历史跳过提问',
                summary: '历史跳过提问',
                state: 'skipped',
              },
            ],
          },
        },
        { NodeId: 'task_snapshot', TaskId: 'task-history-q', IsJson: true, IsSystem: true },
      ),
    })
    expect(firstReq.rawData.taskDetailsMap.get('task-history-q')?.clarifications?.stats.skipped).toBe(1)
  })

  it('跨任务高 revision 更新澄清状态后，原任务延迟到达的旧快照仅推进 execution 而不回退澄清与答案', () => {
    const emptyClarificationStats = {
      total: 0,
      pending: 0,
      submitted: 0,
      skipped: 0,
      expired: 0,
      cancelled: 0,
      resolved: 0,
      deferred: 0,
    }

    // 1. A 任务 rev=10：q-ans 与 q-defer 均为待回答
    const reqA10 = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 10,
          execution: { http_flow_count: 1 },
          background_processes: [],
          clarifications: {
            stats: { ...emptyClarificationStats, total: 2, pending: 2 },
            by_task: [
              {
                task_id: 'task-a',
                stats: { ...emptyClarificationStats, total: 2, pending: 2 },
                items: [
                  {
                    id: 'q-ans',
                    task_id: 'task-a',
                    mode: 'async',
                    kind: 'choice',
                    title: '选择工作区',
                    summary: '选择工作区',
                    state: 'pending',
                  },
                  {
                    id: 'q-defer',
                    task_id: 'task-a',
                    mode: 'async',
                    kind: 'choice',
                    title: '补充参数',
                    summary: '补充参数',
                    state: 'pending',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: 'task-a', IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(reqA10)
    expect(reqA10.rawData.taskDetailsMap.get('task-a')?.sessionSnapshotRevision).toBe(10)
    expect(reqA10.rawData.taskDetailsMap.get('task-a')?.sessionClarificationRevision).toBe(10)

    // 2. B 任务 rev=30：跨任务更新 A/q-ans 为已回答，A/q-defer 为延后（非终态）
    aiTaskDetailDataHandlers.session_snapshot({
      ...reqA10,
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 30,
          execution: { http_flow_count: 99 },
          background_processes: [],
          clarifications: {
            stats: { ...emptyClarificationStats, total: 2, submitted: 1, deferred: 1 },
            by_task: [
              {
                task_id: 'task-a',
                stats: { ...emptyClarificationStats, total: 2, submitted: 1, deferred: 1 },
                items: [
                  {
                    id: 'q-ans',
                    task_id: 'task-a',
                    mode: 'async',
                    kind: 'choice',
                    title: '选择工作区',
                    summary: '选择工作区',
                    state: 'submitted',
                    answer: '选择工作区：go0p',
                  },
                  {
                    id: 'q-defer',
                    task_id: 'task-a',
                    mode: 'async',
                    kind: 'choice',
                    title: '补充参数',
                    summary: '补充参数',
                    state: 'pending',
                    resolution: 'deferred',
                    resolve_reason: '留待后续补充',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: 'task-b', IsJson: true, IsSystem: true },
      ),
    })
    expect(reqA10.rawData.taskDetailsMap.get('task-a')?.sessionSnapshotRevision).toBe(10)
    expect(reqA10.rawData.taskDetailsMap.get('task-a')?.sessionClarificationRevision).toBe(30)

    // 3. A 任务延迟到达的 rev=20：携带 A 更新的 execution，但澄清仍停留在未作答旧状态
    aiTaskDetailDataHandlers.session_snapshot({
      ...reqA10,
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 20,
          execution: { http_flow_count: 6 },
          background_processes: [],
          clarifications: {
            stats: { ...emptyClarificationStats, total: 2, pending: 2 },
            by_task: [
              {
                task_id: 'task-a',
                stats: { ...emptyClarificationStats, total: 2, pending: 2 },
                items: [
                  {
                    id: 'q-ans',
                    task_id: 'task-a',
                    mode: 'async',
                    kind: 'choice',
                    title: '选择工作区',
                    summary: '选择工作区',
                    state: 'pending',
                  },
                  {
                    id: 'q-defer',
                    task_id: 'task-a',
                    mode: 'async',
                    kind: 'choice',
                    title: '补充参数',
                    summary: '补充参数',
                    state: 'pending',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: 'task-a', IsJson: true, IsSystem: true },
      ),
    })

    const detailA = reqA10.rawData.taskDetailsMap.get('task-a')
    expect(detailA?.execution?.http_flow_count).toBe(6)
    expect(detailA?.sessionSnapshotRevision).toBe(20)
    expect(detailA?.sessionClarificationRevision).toBe(30)
    expect(detailA?.clarifications?.stats.submitted).toBe(1)
    expect(detailA?.clarifications?.stats.deferred).toBe(1)
    expect(detailA?.clarifications?.items).toEqual([
      expect.objectContaining({
        id: 'q-ans',
        state: 'submitted',
        answer: '选择工作区：go0p',
      }),
      expect.objectContaining({
        id: 'q-defer',
        state: 'pending',
        resolution: 'deferred',
        resolve_reason: '留待后续补充',
      }),
    ])
  })

  it('保留 session_snapshot 与 task_snapshot 独立澄清水位、同 revision 互补合并及终态防回退', () => {
    const taskId = 'task-clar-watermark'
    const emptyStats = {
      total: 0,
      pending: 0,
      submitted: 0,
      skipped: 0,
      expired: 0,
      cancelled: 0,
      resolved: 0,
      deferred: 0,
    }

    // 同通道同 revision 互补：先到无 clarifications 的 rev=5，再到带 clarifications 的 rev=5
    const baseSessionReq = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 5,
          execution: { task_name: '会话快照', http_flow_count: 3 },
          background_processes: [],
        },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    aiTaskDetailDataHandlers.session_snapshot(baseSessionReq)

    aiTaskDetailDataHandlers.session_snapshot({
      ...baseSessionReq,
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 5,
          execution: { task_name: '会话快照', http_flow_count: 3 },
          background_processes: [],
          clarifications: {
            stats: { ...emptyStats, total: 1, pending: 1 },
            by_task: [
              {
                task_id: taskId,
                stats: { ...emptyStats, total: 1, pending: 1 },
                items: [
                  {
                    id: 'q-comp',
                    task_id: taskId,
                    mode: 'async',
                    kind: 'choice',
                    title: '互补提问',
                    summary: '互补提问',
                    state: 'pending',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    expect(baseSessionReq.rawData.taskDetailsMap.get(taskId)?.clarifications?.stats.pending).toBe(1)

    // 跨通道同 revision=5 的 task_snapshot 不受 session 水位阻断，互补 todo 与澄清升级均可写入
    aiTaskDetailDataHandlers.task_snapshot({
      ...baseSessionReq,
      res: makeGrpcJsonRes(
        'structured',
        {
          task_id: taskId,
          revision: 5,
          todo: {
            items: [
              { id: 'todo-1', status: AIToDoListStatusEnum.Pending, content: '同 rev 待办', scope_task_id: taskId },
            ],
          },
          clarifications: {
            stats: { ...emptyStats, total: 1, submitted: 1 },
            items: [
              {
                id: 'q-comp',
                task_id: taskId,
                mode: 'async',
                kind: 'choice',
                title: '互补提问',
                summary: '互补提问',
                state: 'submitted',
                answer: '互补提问：已确认',
              },
            ],
          },
        },
        { NodeId: 'task_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })

    const afterSameRev = baseSessionReq.rawData.taskDetailsMap.get(taskId)
    expect(afterSameRev?.sessionClarificationRevision).toBe(5)
    expect(afterSameRev?.taskClarificationRevision).toBe(5)
    expect(afterSameRev?.todoList?.items?.[0]?.content).toBe('同 rev 待办')
    expect(afterSameRev?.clarifications?.items[0]).toMatchObject({
      id: 'q-comp',
      state: 'submitted',
      answer: '互补提问：已确认',
    })

    // 若另一通道携带未作答旧状态（例如旧快照滞后落地），不可逆终态答案仍不回退
    aiTaskDetailDataHandlers.session_snapshot({
      ...baseSessionReq,
      res: makeGrpcJsonRes(
        'structured',
        {
          revision: 6,
          execution: { task_name: '会话快照', http_flow_count: 4 },
          background_processes: [],
          clarifications: {
            stats: { ...emptyStats, total: 1, pending: 1 },
            by_task: [
              {
                task_id: taskId,
                stats: { ...emptyStats, total: 1, pending: 1 },
                items: [
                  {
                    id: 'q-comp',
                    task_id: taskId,
                    mode: 'async',
                    kind: 'choice',
                    title: '互补提问',
                    summary: '互补提问',
                    state: 'pending',
                  },
                ],
              },
            ],
          },
        },
        { NodeId: 'session_snapshot', TaskId: taskId, IsJson: true, IsSystem: true },
      ),
    })
    expect(baseSessionReq.rawData.taskDetailsMap.get(taskId)?.clarifications?.items[0]).toMatchObject({
      id: 'q-comp',
      state: 'submitted',
      answer: '互补提问：已确认',
    })
  })
})
