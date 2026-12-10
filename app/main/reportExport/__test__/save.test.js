// @vitest-environment node
// 覆盖原文件保护、临时文件归属、占用重试、另存为和取消，防止保存失败破坏已有文档。
import { constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const { saveWordFile } = require('../save')
const roots = []
const temporaryDirectory = async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'word-save-'))
  roots.push(directory)
  return directory
}
const stageFiles = async (directory) => (await fs.readdir(directory)).filter((name) => name.endsWith('.tmp'))
const fsError = (code) => Object.assign(new Error(code), { code })

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(roots.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })))
})

describe('Word file save recovery', () => {
  it('copies into the destination directory before atomically replacing an existing file', async () => {
    const directory = await temporaryDirectory()
    const sourceDirectory = await temporaryDirectory()
    const source = path.join(sourceDirectory, 'complete.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'new document')
    await fs.writeFile(output, 'old document')
    const copyFile = vi.fn(fs.copyFile)
    const rename = vi.fn(fs.rename)

    await expect(
      saveWordFile({ temporaryPath: source, outputPath: output, fileSystem: { ...fs, copyFile, rename } }),
    ).resolves.toEqual({ filePath: output })

    expect(await fs.readFile(output, 'utf8')).toBe('new document')
    expect(await fs.readFile(source, 'utf8')).toBe('new document')
    expect(copyFile).toHaveBeenCalledWith(
      source,
      expect.stringMatching(/\.report\.docx\..+\.tmp$/),
      constants.COPYFILE_EXCL,
    )
    expect(path.dirname(rename.mock.calls[0][0])).toBe(directory)
    expect(await stageFiles(directory)).toEqual([])
  })

  it('retries transient rename failures and commits without asking for recovery', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    let attempts = 0
    const rename = vi.fn(async (...args) => {
      if (++attempts < 3) throw fsError('EPERM')
      return fs.rename(...args)
    })
    const onSaveError = vi.fn()

    await expect(
      saveWordFile({ temporaryPath: source, outputPath: output, onSaveError, fileSystem: { ...fs, rename } }),
    ).resolves.toEqual({ filePath: output })
    expect(rename).toHaveBeenCalledTimes(3)
    expect(onSaveError).not.toHaveBeenCalled()
  })

  it('chooses a new staging path after an EXCL collision without deleting the existing file', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    let collisionPath
    const copyFile = vi.fn(async (...args) => {
      if (!collisionPath) {
        collisionPath = args[1]
        await fs.writeFile(collisionPath, 'belongs to another writer')
        throw fsError('EEXIST')
      }
      return fs.copyFile(...args)
    })
    const rm = vi.fn(fs.rm)

    await expect(
      saveWordFile({ temporaryPath: source, outputPath: output, fileSystem: { ...fs, copyFile, rm } }),
    ).resolves.toEqual({ filePath: output })
    expect(copyFile).toHaveBeenCalledTimes(2)
    expect(copyFile.mock.calls[1][1]).not.toBe(collisionPath)
    expect(rm).not.toHaveBeenCalledWith(collisionPath, expect.anything())
    expect(await fs.readFile(collisionPath, 'utf8')).toBe('belongs to another writer')
  })

  it('preserves the target and cleans staging when the user cancels a permanent occupied-file error', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    await fs.writeFile(output, 'original')
    const rename = vi.fn(async () => {
      throw fsError('EBUSY')
    })
    const onSaveError = vi.fn(async () => ({ action: 'cancel' }))
    const progress = vi.fn()

    const result = saveWordFile({
      temporaryPath: source,
      outputPath: output,
      onSaveError,
      onProgress: progress,
      fileSystem: { ...fs, rename },
    })
    await expect(result).resolves.toEqual({ canceled: true })
    expect(await fs.readFile(output, 'utf8')).toBe('original')
    expect(onSaveError).toHaveBeenCalledWith({ code: 'EBUSY', outputPath: output })
    expect(progress).toHaveBeenNthCalledWith(1, { stage: 'saving' })
    expect(progress).toHaveBeenNthCalledWith(2, { stage: 'saveBlocked' })
    expect(await stageFiles(directory)).toEqual([])
  })

  it('prompts immediately for EACCES and can retry the same destination', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    let attempts = 0
    const rename = vi.fn(async (...args) => {
      if (++attempts === 1) throw fsError('EACCES')
      return fs.rename(...args)
    })
    const onSaveError = vi.fn(async () => ({ action: 'retry' }))

    await expect(
      saveWordFile({ temporaryPath: source, outputPath: output, onSaveError, fileSystem: { ...fs, rename } }),
    ).resolves.toEqual({ filePath: output })
    expect(rename).toHaveBeenCalledTimes(2)
    expect(onSaveError).toHaveBeenCalledOnce()
    expect(await stageFiles(directory)).toEqual([])
  })

  it('saves to another directory without renaming the generated source across volumes', async () => {
    const sourceDirectory = await temporaryDirectory()
    const firstDirectory = await temporaryDirectory()
    const secondDirectory = await temporaryDirectory()
    const source = path.join(sourceDirectory, 'source.docx')
    const first = path.join(firstDirectory, 'report.docx')
    const second = path.join(secondDirectory, 'report.docx')
    await fs.writeFile(source, 'complete')
    await fs.writeFile(first, 'original')
    const rename = vi.fn(async (...args) => {
      if (path.dirname(args[1]) === firstDirectory) throw fsError('EPERM')
      return fs.rename(...args)
    })
    const onSaveError = vi.fn(async () => ({ action: 'saveAs', filePath: second }))

    const result = saveWordFile({
      temporaryPath: source,
      outputPath: first,
      onSaveError,
      fileSystem: { ...fs, rename },
    })
    await expect(result).resolves.toEqual({ filePath: second })
    expect(await fs.readFile(first, 'utf8')).toBe('original')
    expect(await fs.readFile(second, 'utf8')).toBe('complete')
    for (const [from, to] of rename.mock.calls) expect(path.dirname(from)).toBe(path.dirname(to))
    expect(await stageFiles(firstDirectory)).toEqual([])
    expect(await stageFiles(secondDirectory)).toEqual([])
  })

  it('throws the original error without a recovery callback and removes staging', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    const copyFile = vi.fn(async () => {
      throw fsError('EACCES')
    })

    await expect(
      saveWordFile({ temporaryPath: source, outputPath: output, fileSystem: { ...fs, copyFile } }),
    ).rejects.toMatchObject({ code: 'EACCES' })
    expect(await stageFiles(directory)).toEqual([])
  })

  it('logs a bounded cleanup failure without replacing the original save outcome', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    await fs.writeFile(output, 'original')
    const rename = vi.fn(async () => {
      throw fsError('EACCES')
    })
    const rm = vi.fn(async () => {
      throw fsError('EPERM')
    })
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(
        saveWordFile({
          temporaryPath: source,
          outputPath: output,
          onSaveError: async () => ({ action: 'cancel' }),
          fileSystem: { ...fs, rename, rm },
        }),
      ).resolves.toEqual({ canceled: true })
      expect(await fs.readFile(output, 'utf8')).toBe('original')
      expect(warning).toHaveBeenCalledWith(
        '[word-export] failed to remove staging file',
        expect.objectContaining({ code: 'EPERM', stagingPath: expect.stringMatching(/\.tmp$/) }),
      )
    } finally {
      warning.mockRestore()
    }
  })

  it('cancels during a retry delay and never commits the target', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    await fs.writeFile(output, 'original')
    vi.useFakeTimers()
    const controller = new AbortController()
    let signalFirstRename
    const firstRenameStarted = new Promise((resolve) => {
      signalFirstRename = resolve
    })
    const rename = vi.fn(async () => {
      signalFirstRename()
      throw fsError('EPERM')
    })
    // 立即接管结果，避免断言提前失败时留下未处理的异步拒绝。
    const outcome = saveWordFile({
      temporaryPath: source,
      outputPath: output,
      signal: controller.signal,
      fileSystem: { ...fs, rename },
    }).then(
      (value) => ({ value }),
      (error) => ({ error }),
    )
    await firstRenameStarted
    // 刷新微任务，让首次失败进入可取消的重试等待后再触发取消。
    await vi.advanceTimersByTimeAsync(0)
    controller.abort()
    await expect(outcome).resolves.toEqual({ value: { canceled: true } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(await fs.readFile(output, 'utf8')).toBe('original')
    expect(rename).toHaveBeenCalledOnce()
    expect(await stageFiles(directory)).toEqual([])
  })

  it('cancels after a pending copy and removes the copied staging file before rename', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    await fs.writeFile(output, 'original')
    const controller = new AbortController()
    let finishCopy
    const copyFile = vi.fn(
      (...args) =>
        new Promise((resolve) => {
          finishCopy = async () => {
            await fs.copyFile(...args)
            resolve()
          }
        }),
    )
    const rename = vi.fn(fs.rename)
    const result = saveWordFile({
      temporaryPath: source,
      outputPath: output,
      signal: controller.signal,
      fileSystem: { ...fs, copyFile, rename },
    })
    controller.abort()
    await finishCopy()

    await expect(result).resolves.toEqual({ canceled: true })
    expect(rename).not.toHaveBeenCalled()
    expect(await fs.readFile(output, 'utf8')).toBe('original')
    expect(await stageFiles(directory)).toEqual([])
  })

  it('does not commit after cancellation while recovery input is pending', async () => {
    const directory = await temporaryDirectory()
    const source = path.join(directory, 'source.docx')
    const output = path.join(directory, 'report.docx')
    await fs.writeFile(source, 'complete')
    await fs.writeFile(output, 'original')
    const controller = new AbortController()
    const rename = vi.fn(async () => {
      throw fsError('EACCES')
    })
    let answer
    const onSaveError = vi.fn(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    const result = saveWordFile({
      temporaryPath: source,
      outputPath: output,
      signal: controller.signal,
      onSaveError,
      fileSystem: { ...fs, rename },
    })
    await vi.waitFor(() => expect(onSaveError).toHaveBeenCalledOnce())
    controller.abort()
    answer({ action: 'retry' })

    await expect(result).resolves.toEqual({ canceled: true })
    expect(rename).toHaveBeenCalledOnce()
    expect(await fs.readFile(output, 'utf8')).toBe('original')
    expect(await stageFiles(directory)).toEqual([])
  })
})
