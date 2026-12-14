import React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { blockWorkspaceEdit, createWorkspaceHandoff, workspacePhase } from '@/store/webFuzzerHandoff'
import { WebFuzzerWorkspaceBoundary } from '../WebFuzzerWorkspaceBoundary'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

const read = vi.fn(async () => ({ projectId: 'p', workspaceRevision: 'p/1', cache: '[]', sequence: '[]' }))
let handoff: ReturnType<typeof createWorkspaceHandoff>
const frame = (phase: 'prepare' | 'finish' | 'abort', operationId = 'first') =>
  act(async () => {
    await handoff.receive({ phase, operationId, projectId: 'p', workspaceRevision: 'p/1' })
  })
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const locked = () => !!screen.getByText('editor').closest('[inert]')
const mask = () => screen.queryByRole('status')

beforeEach(() => {
  vi.useFakeTimers()
  handoff = createWorkspaceHandoff({
    initialize: async () => {},
    flush: async () => {},
    read,
    apply: vi.fn(),
    reply: async () => {},
    report: vi.fn(),
  })
  render(
    <WebFuzzerWorkspaceBoundary>
      <button>editor</button>
    </WebFuzzerWorkspaceBoundary>,
  )
})
afterEach(() => {
  cleanup()
  handoff.dispose()
  vi.useRealTimers()
})

it.each(['finish', 'abort'] as const)('locks immediately but skips the mask for a quick %s', async (phase) => {
  await frame('prepare')
  expect(locked()).toBe(true)
  expect(blockWorkspaceEdit()).toBe(true)
  await advance(179)
  expect(mask()).toBeNull()
  await frame(phase)
  expect(locked()).toBe(false)
  await advance(500)
  expect(mask()).toBeNull()
})

it('keeps the mask for at least 300 ms without delaying the backend acknowledgement', async () => {
  await frame('prepare')
  await advance(180)
  const visible = screen.getByRole('status')
  expect(visible.textContent).toContain('MainOperatorContent.workspaceUpdating')
  expect(visible.textContent).toContain('MainOperatorContent.workspaceReadOnly')
  await frame('finish')
  expect(workspacePhase()).toBe('idle')
  expect(blockWorkspaceEdit()).toBe(false)
  await advance(299)
  expect(mask()).toBe(visible)
  expect(locked()).toBe(true)
  await advance(1)
  expect(mask()).toBeNull()
  expect(locked()).toBe(false)
})

it('reuses one mask across a burst and cancels the old hide timer until the last call settles', async () => {
  await frame('prepare')
  await advance(600)
  const visible = screen.getByRole('status')
  await frame('finish')
  await advance(170)
  await frame('prepare', 'next')
  await advance(500)
  expect(mask()).toBe(visible)
  await frame('abort', 'next')
  await advance(179)
  expect(mask()).toBe(visible)
  await advance(1)
  expect(locked()).toBe(false)
  expect(mask()).toBeNull()
})

it('shows recovery immediately and keeps its label until the mask closes', async () => {
  read.mockRejectedValueOnce(new Error('offline'))
  await frame('prepare')
  await frame('finish')
  const visible = screen.getByRole('status')
  expect(visible.textContent).toContain('MainOperatorContent.workspaceRecovering')
  expect(visible.textContent).toContain('MainOperatorContent.workspaceReadOnly')
  expect(visible.textContent).not.toContain('MainOperatorContent.workspaceUpdating')
  await advance(2000)
  expect(workspacePhase()).toBe('idle')
  expect(mask()).toBe(visible)
  expect(visible.textContent).toContain('MainOperatorContent.workspaceRecovering')
  await advance(180)
  expect(mask()).toBeNull()
})

it('cancels a pending reveal when the workspace unmounts', async () => {
  await frame('prepare')
  cleanup()
  handoff.dispose()
  expect(vi.getTimerCount()).toBe(0)
})
