import { afterEach, expect, it, vi } from 'vitest'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { closeWebFuzzerProject, currentWebFuzzerProject, openWebFuzzerProject } from '../webFuzzerProject'
import { flushWorkspaceDrafts, trackWorkspaceHistory } from '../webFuzzerHandoff'

const write = vi.hoisted(() => vi.fn())
vi.mock('@/utils/kv', () => ({ setRemoteProjectValue: write }))

afterEach(() => {
  const project = currentWebFuzzerProject()
  if (project) closeWebFuzzerProject(project)
  write.mockReset()
})

it('shares the initial read, then binds a confirmed identity without replacing it', async () => {
  const read = vi.fn().mockResolvedValueOnce('').mockResolvedValueOnce('project-1')
  const project = openWebFuzzerProject(read)
  expect(await Promise.all([project.identity, project.identity])).toEqual(['', ''])
  expect(read).toHaveBeenCalledOnce()
  await project.tabs.enqueue('legacy')
  expect(write).toHaveBeenCalledWith(FuzzerRemoteGV.FuzzerCache, 'legacy', undefined)
  expect(await project.confirmIdentity(await read())).toBe(true)
  expect(await project.confirmIdentity('other')).toBe(false)
  expect(await project.identity).toBe('project-1')
  await project.sequence.enqueue('steps')
  expect(write).toHaveBeenLastCalledWith(FuzzerRemoteGV.FuzzerSequenceCache, 'steps', 'project-1')
})

it('does not bind or write for a closed session after an identity read completes', async () => {
  let resolve!: (id: string) => void
  const old = openWebFuzzerProject(
    new Promise<string>((done) => {
      resolve = done
    }),
  )
  const pending = old.tabs.enqueue('stale')
  const current = openWebFuzzerProject('new')
  closeWebFuzzerProject(old)
  resolve('')
  await pending
  expect(await old.confirmIdentity('new')).toBe(false)
  expect(currentWebFuzzerProject()).toBe(current)
  expect(write).not.toHaveBeenCalled()
})

it('isolates outstanding history jobs and waits for failures without blocking a switch', async () => {
  const old = openWebFuzzerProject('old')
  let finish!: () => void
  const history = trackWorkspaceHistory(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  const next = openWebFuzzerProject('next')
  expect(old.historyWrites.size).toBe(1)
  expect(next.historyWrites.size).toBe(0)
  const failed = trackWorkspaceHistory(async () => {
    throw new Error('offline')
  })
  await expect(flushWorkspaceDrafts()).resolves.toBeUndefined()
  await expect(failed).rejects.toThrow('offline')
  finish()
  await history
  expect(old.historyWrites.size).toBe(0)
})
