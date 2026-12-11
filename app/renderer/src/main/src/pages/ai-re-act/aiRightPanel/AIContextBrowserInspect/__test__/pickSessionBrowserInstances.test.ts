import { describe, expect, it } from 'vitest'
import type { AIBrowserInstance } from '@/pages/ai-agent/browserInstances/browserInstanceStore'
import { pickSessionBrowserInstances } from '../pickSessionBrowserInstances'

const live = (id: string, name: string): AIBrowserInstance => ({
  id,
  installationId: 'inst',
  name,
  client: 'Microsoft Edge',
  clientVersion: '158',
  origin: 'https://example.com',
  createdAt: 1,
  lastSeenAt: 2,
  online: true,
  running: true,
})

describe('pickSessionBrowserInstances', () => {
  it('无快照时为空', () => {
    expect(pickSessionBrowserInstances()).toEqual([])
  })

  it('用户挂载优先，能匹配实时实例则用实时数据', () => {
    expect(
      pickSessionBrowserInstances({ attached_resources: { browsers: [{ device_id: 'd1', name: '挂载名' }] } }, [
        live('d1', 'Edge A'),
      ]),
    ).toEqual([live('d1', 'Edge A')])
  })

  it('匹配不到实时实例时用快照兜底，并去重自启进程', () => {
    const rows = pickSessionBrowserInstances({
      attached_resources: { browsers: [{ device_id: 'user', name: '用户浏览器' }] },
      background_processes: [
        { type: 'browser', process_id: 'user', process_name: 'rod', status: 'running', started_at: 1 },
        { type: 'browser', process_id: 'p2', process_name: 'rod-2', status: 'running', started_at: 2 },
      ],
    })
    expect(rows.map((item) => item.id)).toEqual(['user', 'p2'])
    expect(rows[0]).toMatchObject({ id: 'user', name: '用户浏览器', online: false })
    expect(rows[1]).toMatchObject({ id: 'p2', name: 'rod-2', online: false })
  })
})
