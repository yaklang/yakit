import { describe, expect, it } from 'vitest'
import { countSessionResourceStats, hasSessionResourceStats } from '../countSessionResourceStats'

describe('countSessionResourceStats', () => {
  it('无快照时全为 0 且不展示', () => {
    const stats = countSessionResourceStats()
    expect(stats).toEqual({
      toolCallTotal: 0,
      toolCallSuccess: 0,
      toolCallFailed: 0,
      skills: 0,
      knowledgeBases: 0,
      files: 0,
      browsers: 0,
    })
    expect(hasSessionResourceStats(stats)).toBe(false)
  })

  it('工具调用取 execution，技能只计已加载，附件取 attached_resources 长度', () => {
    const stats = countSessionResourceStats({
      execution: {
        tool_call_total: 17,
        tool_call_success: 16,
        tool_call_failed: 1,
      },
      capabilities: [
        { name: 'a', type: 'skill', stage: 'loaded', position: 'Dynamic' },
        { name: 'b', type: 'skill', stage: 'metadata', position: 'Dynamic' },
        { name: 'c', type: 'aitool', stage: 'loaded', position: 'Dynamic' },
        { name: 'd', type: 'plugin', stage: 'loaded', position: 'Dynamic' },
      ],
      attached_resources: {
        files: [{ path: '/a' }, { path: '/b' }, { path: '/c' }],
        knowledge_bases: [{ name: 'kb-1' }, { name: 'kb-2' }],
        browsers: [{ device_id: 'd1' }],
      },
    })
    expect(stats).toEqual({
      toolCallTotal: 17,
      toolCallSuccess: 16,
      toolCallFailed: 1,
      skills: 1,
      knowledgeBases: 2,
      files: 3,
      browsers: 1,
    })
    expect(hasSessionResourceStats(stats)).toBe(true)
  })

  it('已同步加载技能列表时以 loadedSkills.total 为准', () => {
    const stats = countSessionResourceStats(
      {
        capabilities: [
          { name: 'a', type: 'skill', stage: 'loaded', position: 'Dynamic' },
          { name: 'b', type: 'skill', stage: 'loaded', position: 'Dynamic' },
        ],
      },
      5,
    )
    expect(stats.skills).toBe(5)
  })

  it('浏览器数量为用户挂载加上 Agent 自启的 background_processes', () => {
    const stats = countSessionResourceStats({
      attached_resources: { browsers: [{ device_id: 'user' }] },
      background_processes: [
        { type: 'browser', process_id: 'p1', process_name: 'rod', status: 'running', started_at: 1 },
        { type: 'browser', process_id: 'p2', process_name: 'rod-2', status: 'running', started_at: 2 },
      ],
    })
    expect(stats.browsers).toBe(3)
  })

  it('同一浏览器同时在挂载和后台进程里时按 id 去重', () => {
    const stats = countSessionResourceStats({
      attached_resources: { browsers: [{ device_id: 'p1' }] },
      background_processes: [
        { type: 'browser', process_id: 'p1', process_name: 'rod', status: 'running', started_at: 1 },
        { type: 'browser', process_id: 'p2', process_name: 'rod-2', status: 'running', started_at: 2 },
      ],
    })
    expect(stats.browsers).toBe(2)
  })
})
