import { describe, it, expect, vi } from 'vitest'
import { aiSingleItemDataHandlers } from '../grpcStreamHandler/aiSingleItem'
import { aiToolResultDataHandlers } from '../grpcStreamHandler/aiToolResult'
import { makeGrpcJsonRes, makeGrpcRes, makeHandlerRequest } from './fixtures'
import { notifyAISystemFromChat } from '../aiSystemNotification'
import { AIChatQSDataTypeEnum, type ChatTaskNodeGroup } from '../aiRender'
import {
  persistIndependentItem,
  persistToolResultIfTerminal,
  upsertSessionContent,
} from '../persist/contentPersistHelper'
import { AITaskStatus } from '../grpcApi'

vi.mock('../persist/contentPersistHelper', () => ({
  persistIndependentItem: vi.fn(),
  persistToolResultIfTerminal: vi.fn(),
  upsertSessionContent: vi.fn(),
}))
vi.mock('../aiSystemNotification', () => ({
  notifyAISystemFromChat: vi.fn(),
  notifyAISystem: vi.fn(),
  notifyAIRunStatus: vi.fn(),
}))

describe('aiSingleItem handlers', () => {
  it('D5: thought inserts content and tree node', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('thought', { thought: 'thinking...' }),
    })
    aiSingleItemDataHandlers.thought(req)
    const thoughts = [...req.rawData.contents.values()].filter((c) => c.type === AIChatQSDataTypeEnum.THOUGHT)
    expect(thoughts).toHaveLength(1)
    expect(persistIndependentItem).toHaveBeenLastCalledWith(req.sessionId, thoughts[0], req.meta.lifecycle)
    expect(req.store.getState().chatElements.length).toBeGreaterThan(0)
  })

  it.each([
    { state: 'registered', route: 'native', model: 'main' },
    { state: 'read', route: 'unknown', model: 'main' },
    { state: 'read', route: 'native' },
    { state: 'read', route: 'vision', model: ' ' },
    { state: 'read', route: 'native', model: { name: 'main' } },
  ])('ignores invalid image reader events %j', (data) => {
    const req = makeHandlerRequest({ res: makeGrpcJsonRes('structured', data) })
    const dispatch = vi.spyOn(req.store.getState(), 'dispatchStreamingNode')
    vi.mocked(persistIndependentItem).mockClear()
    aiSingleItemDataHandlers.image_context(req)
    expect(req.rawData.contents.size).toBe(0)
    expect(dispatch).not.toHaveBeenCalled()
    expect(persistIndependentItem).not.toHaveBeenCalled()
  })

  it.each([
    { route: 'native', count: '3', expected: 3 },
    { route: 'vision', count: 2, expected: 2 },
    { route: 'vision', count: undefined, expected: 1 },
    { route: 'vision', count: -1, expected: 1 },
    { route: 'native', count: 0, expected: 1 },
    { route: 'native', count: 'Infinity', expected: 1 },
    { route: 'native', count: 1.5, expected: 1 },
  ])('persists and dispatches $route image reads for count $count', ({ route, count, expected }) => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        { state: 'read', route, model: ' reader ', image_count: count },
        { IsSync: true },
      ),
    })
    const dispatch = vi.spyOn(req.store.getState(), 'dispatchStreamingNode')
    vi.mocked(persistIndependentItem).mockClear()
    aiSingleItemDataHandlers.image_context(req)
    const [item] = [...req.rawData.contents.values()]
    expect(item).toMatchObject({
      type: AIChatQSDataTypeEnum.IMAGE_MODEL_READ,
      data: { route, model: 'reader', imageCount: expected },
    })
    expect(persistIndependentItem).toHaveBeenCalledExactlyOnceWith(req.sessionId, item, req.meta.lifecycle)
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({
      chatType: req.chatType,
      parentTaskId: item.TaskId,
      node: { token: item.id, kind: 'item', type: item.type, isHistory: true },
    })
  })

  it('stores registered image references on the matching tool result before and after completion', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-1', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    aiToolResultDataHandlers.tool_call_start({
      ...req,
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-2', tool: { name: 'read_image' } }),
    })
    const tool = req.rawData.contents.get('read-1')
    const otherTool = req.rawData.contents.get('read-2')
    if (tool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT || otherTool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) {
      throw new Error('missing tool fixtures')
    }
    const register = (resourceId: string, originalName: string) =>
      aiSingleItemDataHandlers.image_context({
        ...req,
        res: makeGrpcJsonRes('structured', {
          state: 'registered',
          scope: 'child-scope',
          observation: {
            id: resourceId,
            image: {
              id: 'same-content',
              path: '/engine/private/store',
              source: { tool_call_id: 'read-1', original_name: originalName },
            },
          },
        }),
      })

    await register('obs-first', 'first.png')
    await register('obs-first', 'first.png')
    expect(tool.data.tool.images).toEqual([
      {
        sessionId: req.sessionId,
        scope: 'child-scope',
        resourceId: 'obs-first',
        imageId: 'same-content',
        originalName: 'first.png',
      },
    ])
    expect(otherTool.data.tool.images).toBeUndefined()

    await aiToolResultDataHandlers.tool_call_done({
      ...req,
      res: makeGrpcJsonRes('tool_call_done', { call_tool_id: 'read-1' }),
    })
    expect(upsertSessionContent).toHaveBeenLastCalledWith(req.sessionId, 'read-1', tool, req.meta.lifecycle)
    await register('obs-second', 'second.png')
    expect(tool.data.tool.images?.map((image) => image.originalName)).toEqual(['first.png', 'second.png'])
    expect(persistToolResultIfTerminal).toHaveBeenLastCalledWith(req.sessionId, tool, req.meta.lifecycle)
  })

  it.each([
    ['a derived image', 'child-scope', 'obs-crop', 'read-1', 'original-image'],
    ['a missing scope', undefined, 'obs-image', 'read-1', undefined],
    ['an empty scope', '', 'obs-image', 'read-1', undefined],
    ['a non-string scope', 42, 'obs-image', 'read-1', undefined],
    ['a missing resource ID', 'child-scope', undefined, 'read-1', undefined],
    ['an empty resource ID', 'child-scope', '', 'read-1', undefined],
    ['a non-string resource ID', 'child-scope', 42, 'read-1', undefined],
    ['a missing tool call ID', 'child-scope', 'obs-image', undefined, undefined],
    ['an empty tool call ID', 'child-scope', 'obs-image', '', undefined],
    ['a non-string tool call ID', 'child-scope', 'obs-image', 42, undefined],
  ] as const)('ignores registrations with %s', async (_reason, scope, resourceId, toolCallId, originalImageId) => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-1', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    vi.mocked(persistToolResultIfTerminal).mockClear()

    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'registered',
        scope,
        observation: {
          id: resourceId,
          image: {
            source: { tool_call_id: toolCallId, original_name: 'image.png', original_image_id: originalImageId },
          },
        },
      }),
    })

    const tool = req.rawData.contents.get('read-1')
    expect(tool).toBeDefined()
    expect(tool).not.toHaveProperty('data.tool.images')
    expect(req.meta.pendingToolImages.size).toBe(0)
    expect(persistToolResultIfTerminal).not.toHaveBeenCalled()
  })

  it('recovers a legacy image registration that arrives before its tool call', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'tool_call_start',
        { call_tool_id: 'read-1', tool: { name: 'read_image' } },
        { IsSync: true },
      ),
    })
    const register = {
      ...req,
      res: makeGrpcJsonRes(
        'structured',
        {
          state: 'registered',
          scope: 'session-scope',
          observation: {
            id: 'obs-first',
            image: { source: { tool_call_id: 'read-1', original_name: 'first.png' } },
          },
        },
        { IsSync: true },
      ),
    }
    await aiSingleItemDataHandlers.image_context(register)
    await aiSingleItemDataHandlers.image_context(register)
    expect(req.rawData.contents.size).toBe(0)

    aiToolResultDataHandlers.tool_call_start(req)
    aiToolResultDataHandlers.tool_call_start(req)
    await aiToolResultDataHandlers.tool_call_done({
      ...req,
      res: makeGrpcJsonRes('tool_call_done', { call_tool_id: 'read-1' }, { IsSync: true }),
    })
    const tool = req.rawData.contents.get('read-1')
    expect(tool).toMatchObject({
      data: {
        tool: {
          images: [
            { sessionId: req.sessionId, scope: 'session-scope', resourceId: 'obs-first', originalName: 'first.png' },
          ],
        },
      },
    })
    expect(req.meta.pendingToolImages.size).toBe(0)
    expect(upsertSessionContent).toHaveBeenLastCalledWith(req.sessionId, 'read-1', tool, req.meta.lifecycle)
  })

  it('refreshes an on-screen terminal tool card when a late image arrives', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-1', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    await aiToolResultDataHandlers.tool_call_done({
      ...req,
      res: makeGrpcJsonRes('tool_call_done', { call_tool_id: 'read-1' }),
    })
    const before = req.store.getState().items['read-1']?.renderNum
    expect(before).toBeTypeOf('number')

    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'attached',
        images: [{ image_id: 'content-late', source: { tool_call_id: 'read-1', original_name: 'late.png' } }],
      }),
    })

    // 终态卡片已上树，迟到图片需要触发一次渲染刷新，而不是只更新内存和持久化
    expect(req.store.getState().items['read-1']?.renderNum).toBe(before! + 1)
    const tool = req.rawData.contents.get('read-1')
    expect(tool).toMatchObject({ data: { tool: { images: [{ resourceId: 'content-late' }] } } })
  })

  it('stores an attached image batch on its tool result, keeps read markers and persists after completion', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-1', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    vi.mocked(persistToolResultIfTerminal).mockClear()
    vi.mocked(upsertSessionContent).mockClear()
    const tool = req.rawData.contents.get('read-1')
    if (tool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) throw new Error('missing tool fixture')

    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'attached',
        timeline_item_id: 42,
        history_id: 'history-1',
        images: [
          {
            image_id: 'content-first',
            mime_type: 'image/png',
            source: { tool_call_id: 'read-1', original_name: 'first.png' },
          },
          {
            image_id: 'content-second',
            mime_type: 'image/png',
            source: { tool_call_id: 'read-1', original_name: 'second.png' },
          },
          // 缺少工具归属或由原图派生的图片不能落到卡片上
          { image_id: 'content-orphan', source: { original_name: 'orphan.png' } },
          { image_id: 'content-derived', source: { tool_call_id: 'read-1', original_image_id: 'content-first' } },
        ],
      }),
    })

    expect(tool.data.tool.images).toEqual([
      {
        sessionId: req.sessionId,
        scope: req.sessionId,
        resourceId: 'content-first',
        imageId: 'content-first',
        originalName: 'first.png',
      },
      {
        sessionId: req.sessionId,
        scope: req.sessionId,
        resourceId: 'content-second',
        imageId: 'content-second',
        originalName: 'second.png',
      },
    ])
    expect(persistToolResultIfTerminal).toHaveBeenLastCalledWith(req.sessionId, tool, req.meta.lifecycle)

    // 模型读取标识仍按原有路径生成独立卡片
    aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', { state: 'read', route: 'native', model: 'vision-model', image_count: 2 }),
    })
    const read = [...req.rawData.contents.values()].find((item) => item.type === AIChatQSDataTypeEnum.IMAGE_MODEL_READ)
    expect(read).toMatchObject({ data: { route: 'native', model: 'vision-model', imageCount: 2 } })

    await aiToolResultDataHandlers.tool_call_done({
      ...req,
      res: makeGrpcJsonRes('tool_call_done', { call_tool_id: 'read-1' }),
    })
    expect(upsertSessionContent).toHaveBeenLastCalledWith(req.sessionId, 'read-1', tool, req.meta.lifecycle)
  })

  it('keeps a child scope from an attached batch and falls back to the session when scope is omitted', async () => {
    const req = makeHandlerRequest({
      sessionId: 'parent-session',
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'sample-tool', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    aiToolResultDataHandlers.tool_call_start({
      ...req,
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'legacy-tool', tool: { name: 'read_image' } }),
    })
    const childTool = req.rawData.contents.get('sample-tool')
    const legacyTool = req.rawData.contents.get('legacy-tool')
    if (childTool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) throw new Error('missing child tool fixture')
    if (legacyTool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) throw new Error('missing legacy tool fixture')

    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'attached',
        scope: 'child-scope',
        images: [{ image_id: 'sample-image', source: { tool_call_id: 'sample-tool', original_name: 'sample.png' } }],
      }),
    })
    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'attached',
        images: [{ image_id: 'legacy-image', source: { tool_call_id: 'legacy-tool', original_name: 'legacy.png' } }],
      }),
    })

    expect(childTool.data.tool.images).toEqual([
      {
        sessionId: 'parent-session',
        scope: 'child-scope',
        resourceId: 'sample-image',
        imageId: 'sample-image',
        originalName: 'sample.png',
      },
    ])
    expect(legacyTool.data.tool.images).toEqual([
      {
        sessionId: 'parent-session',
        scope: 'parent-session',
        resourceId: 'legacy-image',
        imageId: 'legacy-image',
        originalName: 'legacy.png',
      },
    ])
    expect(persistToolResultIfTerminal).toHaveBeenLastCalledWith('parent-session', legacyTool, req.meta.lifecycle)

    await aiToolResultDataHandlers.tool_call_done({
      ...req,
      res: makeGrpcJsonRes('tool_call_done', { call_tool_id: 'sample-tool' }, { IsSync: true }),
    })
    expect(upsertSessionContent).toHaveBeenLastCalledWith(
      'parent-session',
      'sample-tool',
      childTool,
      req.meta.lifecycle,
    )
    expect(childTool.data.tool.images?.[0]).toMatchObject({ sessionId: 'parent-session', scope: 'child-scope' })
  })

  it('uses the event CallToolID for legacy registrations and dedupes the attached batch', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-1', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    const tool = req.rawData.contents.get('read-1')
    if (tool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) throw new Error('missing tool fixture')

    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes(
        'structured',
        {
          state: 'registered',
          scope: 'child-scope',
          observation: { id: 'obs-first', image: { id: 'content-first', source: { original_name: 'first.png' } } },
        },
        { CallToolID: 'read-1' },
      ),
    })
    expect(tool.data.tool.images).toEqual([
      {
        sessionId: req.sessionId,
        scope: 'child-scope',
        resourceId: 'obs-first',
        imageId: 'content-first',
        originalName: 'first.png',
      },
    ])

    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'attached',
        images: [
          { image_id: 'content-first', source: { tool_call_id: 'read-1', original_name: 'first.png' } },
          { image_id: 'content-second', source: { tool_call_id: 'read-1', original_name: 'second.png' } },
        ],
      }),
    })
    expect(tool.data.tool.images?.map((image) => image.resourceId)).toEqual(['obs-first', 'content-second'])
  })

  it('upgrades an attached content-id image when the authoritative registration arrives later', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', { call_tool_id: 'read-1', tool: { name: 'read_image' } }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    await aiToolResultDataHandlers.tool_call_done({
      ...req,
      res: makeGrpcJsonRes('tool_call_done', { call_tool_id: 'read-1' }),
    })
    const tool = req.rawData.contents.get('read-1')
    if (tool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) throw new Error('missing tool fixture')

    // attached 先到：只能用图片内容 ID 兜底，作用域暂记为会话
    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'attached',
        images: [{ image_id: 'content-first', source: { tool_call_id: 'read-1', original_name: 'first.png' } }],
      }),
    })
    expect(tool.data.tool.images).toEqual([
      {
        sessionId: req.sessionId,
        scope: req.sessionId,
        resourceId: 'content-first',
        imageId: 'content-first',
        originalName: 'first.png',
      },
    ])
    const afterAttached = req.store.getState().items['read-1']?.renderNum
    expect(afterAttached).toBeTypeOf('number')

    // registered 后到：用权威作用域与资源 ID 升级同一条引用，终态卡片需要再刷新一次
    await aiSingleItemDataHandlers.image_context({
      ...req,
      res: makeGrpcJsonRes('structured', {
        state: 'registered',
        scope: 'child-scope',
        observation: {
          id: 'obs-first',
          image: { id: 'content-first', source: { tool_call_id: 'read-1', original_name: 'first.png' } },
        },
      }),
    })

    expect(req.store.getState().items['read-1']?.renderNum).toBe(afterAttached! + 1)
    expect(tool.data.tool.images).toEqual([
      {
        sessionId: req.sessionId,
        scope: 'child-scope',
        resourceId: 'obs-first',
        imageId: 'content-first',
        originalName: 'first.png',
      },
    ])
  })

  it('D5: result inserts when not after_stream', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('result', { result: 'ok', after_stream: false }),
    })
    aiSingleItemDataHandlers.result(req)
    const results = [...req.rawData.contents.values()].filter((c) => c.type === AIChatQSDataTypeEnum.RESULT)
    expect(results.length).toBeGreaterThan(0)
  })

  it('D5: push_task creates TASK_NODE_GROUP with empty loadingTitle', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes(
        'structured',
        {
          type: 'push_task',
          task: { name: 'leaf', goal: 'do it', task_id: 'leaf-1', task_status: AITaskStatus.inProgress },
        },
        { NodeId: 'system' },
      ),
      chatType: 'task',
    })
    req.store.getState().updateCurrentChatStatus({
      questionID: 'q1',
      status: AITaskStatus.inProgress,
      coordinatorId: 'c1',
    })
    aiSingleItemDataHandlers.push_task(req)
    const node = req.rawData.contents.get('q1-leaf-1') as ChatTaskNodeGroup | undefined
    expect(node?.type).toBe(AIChatQSDataTypeEnum.TASK_NODE_GROUP)
    expect(node?.data.loadingTitle).toBe('')
    expect(persistIndependentItem).toHaveBeenLastCalledWith(req.sessionId, node, req.meta.lifecycle)
  })

  it('notifies an error toast for live fail_react_task', () => {
    const req = makeHandlerRequest({
      res: makeGrpcRes({ Type: 'fail_react_task', Content: new TextEncoder().encode('react boom') }),
    })
    aiSingleItemDataHandlers.fail_react_task(req)
    expect(notifyAISystemFromChat).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ sessionId: req.sessionId, body: 'react boom' }),
    )
  })

  it('notifies an error toast for live fail_plan_and_execution', () => {
    const req = makeHandlerRequest({
      res: makeGrpcRes({ Type: 'fail_plan_and_execution', Content: new TextEncoder().encode('plan boom') }),
    })
    aiSingleItemDataHandlers.fail_plan_and_execution(req)
    expect(notifyAISystemFromChat).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ sessionId: req.sessionId, body: 'plan boom' }),
    )
  })

  it('notifies an error toast for live api_request_failed', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('api_request_failed', { cause: 'timeout', error_code: 'E1' }, { NodeId: 'ai_call_failure' }),
    })
    aiSingleItemDataHandlers.ai_call_failure(req)
    expect(notifyAISystemFromChat).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ sessionId: req.sessionId, body: 'timeout' }),
    )
  })

  it('does not notify error toasts for synced fail events', () => {
    vi.mocked(notifyAISystemFromChat).mockClear()
    aiSingleItemDataHandlers.fail_react_task(
      makeHandlerRequest({
        res: makeGrpcRes({ Type: 'fail_react_task', IsSync: true, Content: new TextEncoder().encode('old') }),
      }),
    )
    aiSingleItemDataHandlers.fail_plan_and_execution(
      makeHandlerRequest({
        res: makeGrpcRes({ Type: 'fail_plan_and_execution', IsSync: true, Content: new TextEncoder().encode('old') }),
      }),
    )
    aiSingleItemDataHandlers.ai_call_failure(
      makeHandlerRequest({
        res: makeGrpcJsonRes('api_request_failed', { cause: 'timeout' }, { NodeId: 'ai_call_failure', IsSync: true }),
      }),
    )
    expect(notifyAISystemFromChat).not.toHaveBeenCalled()
  })

  it('D5: map registers push/pop/fail handlers', () => {
    for (const key of [
      'fail_react_task',
      'tool_call_decision',
      'fail_plan_and_execution',
      'ai_call_failure',
      'push_task',
      'pop_task',
      'report-finish',
    ] as const) {
      expect(typeof aiSingleItemDataHandlers[key]).toBe('function')
    }
  })
})
