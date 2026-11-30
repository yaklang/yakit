// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'

const require = createRequire(import.meta.url)
const builder = require('builder-util')
const hookPath = require.resolve('../../../packageScript/buildHook/nsis-compression-progress.js')

it('streams NSIS percentages in a terminal and only finishes the bar on success', async () => {
  const original = builder.exec
  const dir = await mkdtemp(path.join(tmpdir(), 'nsis-progress-'))
  const tty = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY')
  try {
    // Node runs this stand-in for the 7-Zip "a" command so the test works on every host.
    await writeFile(
      path.join(dir, 'a'),
      `
      const args = process.argv.slice(2)
      if (args.includes('-bd') || !args.includes('-bsp1') || !args.includes('-bso0')) process.exit(2)
      process.stdout.write('  27%\\r    \\r')
      process.exitCode = args.includes('--fail') ? 1 : 0
    `,
    )
    const install = require(hookPath)
    Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: false })
    install({ targetPresentableName: 'nsis' })
    expect(builder.exec).toBe(original)
    Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: true })
    install({ targetPresentableName: 'dmg' })
    expect(builder.exec).toBe(original)
    install({ targetPresentableName: 'nsis' })
    const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const args = ['a', '-bd', 'fixture.nsis.7z']
    await builder.exec(process.execPath, args, { cwd: dir })
    expect(output.mock.calls.flat().join('')).toMatch(/27%.*100%/s)
    output.mockClear()
    await expect(builder.exec(process.execPath, [...args, '--fail'], { cwd: dir })).rejects.toThrow()
    expect(output.mock.calls.flat().join('')).not.toContain('100%')
    expect(await builder.exec(process.execPath, ['-p', '2+2'])).toMatch(/^4/)
  } finally {
    vi.restoreAllMocks()
    builder.exec = original
    if (tty) Object.defineProperty(process.stdout, 'isTTY', tty)
    else delete process.stdout.isTTY
    delete require.cache[hookPath]
    await rm(dir, { recursive: true, force: true })
  }
})
it.each([
  { platform: 'Windows', refresh: '\r    \r' },
  { platform: 'Unix', refresh: '\b\b\b\b    \b\b\b\b' },
])(
  'streams $platform NSIS progress and only finishes the bar on success',
  async ({ refresh }) => {
    const original = builder.exec
    const dir = await mkdtemp(path.join(tmpdir(), 'nsis-progress-'))
    const tty = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY')
    try {
      // Node runs this stand-in for the 7-Zip "a" command so the test works on every host.
      await writeFile(
        path.join(dir, 'a'),
        `
      const args = process.argv.slice(2)
      if (args.includes('-bd') || !args.includes('-bsp1') || !args.includes('-bso0')) process.exit(2)
      if (args.includes('--fail')) {
        process.stdout.write('  100%')
        process.exitCode = 1
      } else {
        const refresh = ${JSON.stringify(refresh)}
        process.stdout.write('  8%' + refresh + '  2')
        process.stdin.once('data', () => process.stdout.write('7%' + refresh + '100%'))
        process.stdin.resume()
      }
    `,
      )
      const install = require(hookPath)
      Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: false })
      install({ targetPresentableName: 'nsis' })
      expect(builder.exec).toBe(original)
      Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: true })
      install({ targetPresentableName: 'dmg' })
      expect(builder.exec).toBe(original)
      install({ targetPresentableName: 'nsis' })
      const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
      const args = ['a', '-bd', 'fixture.nsis.7z']
      const input = new PassThrough()
      const compression = builder.exec(process.execPath, args, { cwd: dir, input, timeout: 8000 })
      const displayed = () => output.mock.calls.flat().join('')
      try {
        await vi.waitFor(() => expect(displayed()).toContain('8%'), { timeout: 3000 })
        input.write('continue')
        await vi.waitFor(() => expect(displayed()).toContain('27%'), { timeout: 3000 })
        expect(displayed()).not.toContain('100%')
      } finally {
        input.end()
        await compression
      }
      expect(displayed()).toMatch(/27%.*100%/s)
      output.mockClear()
      await expect(builder.exec(process.execPath, [...args, '--fail'], { cwd: dir })).rejects.toThrow()
      expect(output.mock.calls.flat().join('')).not.toContain('100%')
      expect(await builder.exec(process.execPath, ['-p', '2+2'])).toMatch(/^4/)
    } finally {
      vi.restoreAllMocks()
      builder.exec = original
      if (tty) Object.defineProperty(process.stdout, 'isTTY', tty)
      else delete process.stdout.isTTY
      delete require.cache[hookPath]
      await rm(dir, { recursive: true, force: true })
    }
  },
  10000,
)
