import { describe, expect, it } from 'vitest'
import { AIChatQSDataTypeEnum } from '../../../hooks/aiRender'
import {
  filterToolCallInspectRows,
  pickSnapshotResourceData,
  pickToolCallInspectRows,
} from '../pickSnapshotResourceData'

describe('pickSnapshotResourceData', () => {
  it('工具调用不从 capabilities 取数', () => {
    expect(
      pickSnapshotResourceData('tool-calls', {
        capabilities: [
          {
            name: 't',
            verbose_name: 'Tool T',
            description: 'desc',
            type: 'aitool',
            stage: 'loaded',
            position: 'Dynamic',
          },
        ],
      } as never),
    ).toEqual([])
  })

  it('工具调用列出 contents 里的 TOOL_RESULT', () => {
    expect(
      pickToolCallInspectRows([
        {
          id: 'c2',
          type: AIChatQSDataTypeEnum.TOOL_RESULT,
          data: {
            toolName: 'later',
            toolDescription: 'd2',
            startTimeMS: 20,
            verboseName: { Zh: '', En: '' },
            tool: { status: 'failed', summary: '', execError: '' },
          },
        },
        {
          id: 'c1',
          type: AIChatQSDataTypeEnum.TOOL_RESULT,
          data: {
            toolName: 'http',
            toolDescription: 'http tool',
            startTimeMS: 10,
            verboseName: { Zh: 'HTTP 工具', En: 'HTTP' },
            tool: { status: 'success', summary: '', execError: '' },
          },
        },
        { id: 'thought', type: 'thought', data: 'skip' },
      ] as never),
    ).toEqual([
      { key: 'c1', name: 'HTTP 工具', description: 'http tool', status: 'success', startAt: 10 },
      { key: 'c2', name: 'later', description: 'd2', status: 'failed', startAt: 20 },
    ])
  })

  it('工具调用可按成功/失败筛选', () => {
    const rows = pickToolCallInspectRows([
      {
        id: 'ok',
        type: AIChatQSDataTypeEnum.TOOL_RESULT,
        data: { toolName: 'ok', toolDescription: '', tool: { status: 'success' } },
      },
      {
        id: 'bad',
        type: AIChatQSDataTypeEnum.TOOL_RESULT,
        data: { toolName: 'bad', toolDescription: '', tool: { status: 'failed' } },
      },
      {
        id: 'cancel',
        type: AIChatQSDataTypeEnum.TOOL_RESULT,
        data: { toolName: 'cancel', toolDescription: '', tool: { status: 'user_cancelled' } },
      },
    ] as never)
    expect(filterToolCallInspectRows(rows, 'success').map((row) => row.key)).toEqual(['ok'])
    expect(filterToolCallInspectRows(rows, 'failed').map((row) => row.key)).toEqual(['bad', 'cancel'])
  })

  it('知识库列出 attached_resources，有 perception 时追加一行', () => {
    expect(
      pickSnapshotResourceData('knowledge-bases', {
        attached_resources: { knowledge_bases: [{ name: 'kb', selection: 'name', note: 'n' }] },
        perception: { knowledge: { query: 'q', content: 'c', knowledge_bases: ['kb'] } },
      } as never),
    ).toEqual([
      { key: 'kb', name: 'kb', description: 'n', extra: 'name' },
      { key: 'perception-knowledge', name: 'q', description: 'c', extra: 'kb' },
    ])
  })

  it('@文件列出 attached files，并补上未钉选的 file_operations', () => {
    expect(
      pickSnapshotResourceData('mention-files', {
        execution: {
          file_operations: [
            { path: '/pin.txt', read_count: 2 },
            { path: '/tmp/a', read_count: 1, write_count: 0, last_action: 'read' },
          ],
        },
        attached_resources: { files: [{ path: '/pin.txt', kind: 'text', size: 12 }] },
      } as never),
    ).toEqual([
      { key: 'file:/pin.txt', name: '/pin.txt', description: 'text', extra: 12 },
      { key: 'op:/tmp/a', name: '/tmp/a', description: 'read', extra: '1/0' },
    ])
  })
})
