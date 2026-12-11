import { render, screen } from '@testing-library/react'
import { createStore } from 'zustand/vanilla'
import { describe, expect, it, vi } from 'vitest'
import { AIContextBrowserInspect } from '../AIContextBrowserInspect'

const snapshotStore = createStore(() => ({
  sessionSnapshot: {
    attached_resources: { browsers: [{ device_id: 'd1', name: '挂载浏览器' }] },
  },
}))

vi.mock('../../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => snapshotStore,
}))

vi.mock('@/pages/ai-agent/browserInstances/browserInstanceStore', () => ({
  useBrowserInstances: () => ({
    instances: [
      {
        id: 'd1',
        installationId: '',
        name: 'Edge A',
        client: 'Microsoft Edge',
        clientVersion: '158',
        origin: '',
        createdAt: 0,
        lastSeenAt: 0,
        online: true,
        running: true,
      },
    ],
  }),
}))

vi.mock('@/pages/ai-agent/browserInstances/BrowserInstancesPanel', () => ({
  BrowserInstanceCard: ({ instance }: { instance: { id: string; name: string } }) => (
    <div data-testid={`browser-card-${instance.id}`}>{instance.name}</div>
  ),
}))

vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({
  YakitEmpty: () => <div>暂无数据</div>,
}))

describe('AIContextBrowserInspect', () => {
  it('用左侧同款卡片列出会话已加载浏览器', () => {
    const onTotalChange = vi.fn()
    render(<AIContextBrowserInspect onTotalChange={onTotalChange} />)
    expect(screen.getByTestId('browser-inspect')).toBeInTheDocument()
    expect(screen.getByTestId('browser-card-d1')).toHaveTextContent('Edge A')
    expect(onTotalChange).toHaveBeenCalledWith(1)
  })
})
