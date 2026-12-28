import { describe, it, expect, vi } from 'vitest'
import { aiToolResultDataHandlers } from '../grpcStreamHandler/aiToolResult'
import { makeGrpcJsonRes, makeHandlerRequest } from './fixtures'
import { persistToolResultIfTerminal } from '../persist/contentPersistHelper'
import { AIChatQSDataTypeEnum } from '../aiRender'

vi.mock('../persist/contentPersistHelper', () => ({
  persistIndependentItem: vi.fn(),
  persistToolResultIfTerminal: vi.fn(),
  upsertSessionContent: vi.fn(),
  persistGetSessionContent: vi.fn().mockResolvedValue(undefined),
}))

describe('aiToolResult handlers', () => {
  it('D6: tool_call_start creates TOOL_RESULT', () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', {
        call_tool_id: 'call-9',
        tool: { name: 'http', description: 'd' },
        start_time: 1,
        start_time_ms: 1,
      }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    const item = req.rawData.contents.get('call-9')
    expect(item?.type).toBe(AIChatQSDataTypeEnum.TOOL_RESULT)
    expect(item?.stageSettled).toBe(false)
  })

  it('preserves the MCP tool identity separately from the translated name', () => {
    const labels = { Zh: '读取文档', En: 'Read document' }
    const original = 'read_document_page (MCP:local_library)'
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', {
        call_tool_id: 'mcp-call',
        tool: { name: 'call_mcp_tool', verbose_name_i18n: labels, mcp_tool_name: original },
      }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    expect(req.rawData.contents.get('mcp-call')?.data).toMatchObject({
      toolName: 'call_mcp_tool',
      verboseName: labels,
      mcpToolName: original,
    })
  })

  it('D6: tool_call_param updates params', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_param', {
        call_tool_id: 'call-9',
        params: { a: 1 },
      }),
    })
    req.rawData.contents.set('call-9', {
      id: 'call-9',
      type: AIChatQSDataTypeEnum.TOOL_RESULT,
      chatType: 'reAct',
      Timestamp: 1,
      AIService: '',
      AIModelName: '',
      data: { tool: { status: 'default' }, callToolId: 'call-9' },
    } as any)
    await aiToolResultDataHandlers.tool_call_param(req)
    expect((req.rawData.contents.get('call-9') as any).data.tool.reviewParams).toEqual({ a: 1 })
  })

  it('does not apply tool params from an invalidated asynchronous handler', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', {
        call_tool_id: 'call-old',
        tool: { name: 'http', description: '' },
        start_time: 1,
        start_time_ms: 1,
      }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    const tool = req.rawData.contents.get('call-old')
    if (tool?.type !== AIChatQSDataTypeEnum.TOOL_RESULT) throw new Error('missing tool fixture')
    req.pushLog = vi.fn()
    const originalParams = tool.data.tool.reviewParams
    vi.mocked(persistToolResultIfTerminal).mockClear()
    req.res = makeGrpcJsonRes('tool_call_param', { call_tool_id: 'call-old', params: { stale: true } })
    const pending = aiToolResultDataHandlers.tool_call_param(req)
    req.meta.lifecycle.current = false
    await pending
    expect(tool.data.tool.reviewParams).toBe(originalParams)
    expect(persistToolResultIfTerminal).not.toHaveBeenCalled()
    expect(req.pushLog).not.toHaveBeenCalled()
  })

  it('keeps tool_call_result as structured data on the tool card', async () => {
    const req = makeHandlerRequest({
      res: makeGrpcJsonRes('tool_call_start', {
        call_tool_id: 'call-browser-http',
        tool: { name: 'browser.http.test', description: 'd' },
      }),
    })
    aiToolResultDataHandlers.tool_call_start(req)
    const executionResult = {
      stdout: '',
      stderr: '',
      combined_output: '',
      result: { browserRef: 'A', statusCode: 200 },
    }

    await aiToolResultDataHandlers.tool_call_result({
      ...req,
      res: makeGrpcJsonRes('tool_call_result', {
        call_tool_id: 'call-browser-http',
        result: executionResult,
      }),
    })

    expect((req.rawData.contents.get('call-browser-http') as any).data.tool.executionResult).toEqual(executionResult)
  })

  it('D6: handler keys registered', () => {
    for (const key of Object.keys(aiToolResultDataHandlers)) {
      expect(typeof (aiToolResultDataHandlers as any)[key]).toBe('function')
    }
  })
})
