// @vitest-environment node
// 直接执行 worker 入口，保留真实临时文件读写，验证进程消息协议而非只模拟子进程结果。
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const { buildReportDocument } = require('../document')
const AdmZip = require('adm-zip')
const source = readFileSync(new URL('../worker.js', import.meta.url), 'utf8')
const imageData = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const asset = { dataUrl: `data:image/png;base64,${imageData}`, width: 1, height: 1 }

const loadWorker = (build = buildReportDocument) => {
  let receive
  const messages = []
  runInNewContext(source, {
    require: (id) => (id === './document' ? { buildReportDocument: build } : require(id)),
    process: {
      parentPort: {
        on: (_event, handler) => {
          receive = handler
        },
        postMessage: (message) => messages.push(message),
      },
    },
    Buffer,
  })
  return { messages, send: (data) => receive({ data }) }
}

const withTemporaryFile = async (run) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yakit-worker-test-'))
  const temporaryPath = path.join(directory, 'report.tmp')
  try {
    await run(temporaryPath)
  } finally {
    await rm(temporaryPath, { force: true })
    await rmdir(directory)
  }
}

describe('Word export worker entry', () => {
  it('packs a real report, writes the DOCX and reports progress and completion', async () => {
    await withTemporaryFile(async (temporaryPath) => {
      const worker = loadWorker()
      await worker.send({
        kind: 'start',
        temporaryPath,
        report: { Title: '测试报告', JsonRaw: JSON.stringify([{ type: 'markdown', content: 'WORKER-CONTENT-END' }]) },
      })
      const buffer = await readFile(temporaryPath)
      const document = new AdmZip(buffer).readAsText('word/document.xml')
      expect(document).toContain('WORKER-CONTENT-END')
      if (process.platform !== 'win32') expect((await stat(temporaryPath)).mode & 0o777).toBe(0o600)
      expect(worker.messages).toContainEqual({ kind: 'progress', progress: { stage: 'saving' } })
      expect(worker.messages.at(-1)).toMatchObject({ kind: 'done', warnings: [], bytes: buffer.length })
      expect(worker.messages.at(-1).durationMs).toBeGreaterThanOrEqual(0)
    })
  })

  it('matches out-of-order asset responses and ignores duplicate starts and stale responses', async () => {
    await withTemporaryFile(async (temporaryPath) => {
      let received
      const build = vi.fn(async (_report, { renderAsset }) => {
        received = await Promise.all([renderAsset({ kind: 'chart' }), renderAsset({ kind: 'image' })])
        return { buffer: Buffer.from('complete report'), warnings: ['保留提示'] }
      })
      const worker = loadWorker(build)
      const running = worker.send({ kind: 'start', temporaryPath, report: {} })
      const requests = worker.messages.filter((message) => message.kind === 'asset')
      expect(requests).toHaveLength(2)
      expect(requests[0].id).not.toBe(requests[1].id)
      await worker.send({ kind: 'start', temporaryPath, report: {} })
      await worker.send({ kind: 'asset-result', id: -1 })
      await worker.send({ kind: 'asset-result', id: requests[1].id, asset: { ...asset, width: 2 } })
      await worker.send({ kind: 'asset-result', id: requests[1].id, error: '迟到的重复结果' })
      await worker.send({ kind: 'asset-result', id: requests[0].id, asset })
      await running
      expect(build).toHaveBeenCalledOnce()
      expect(received.map((result) => result.width)).toEqual([1, 2])
      expect(received[0].data).toEqual(Buffer.from(imageData, 'base64'))
      expect(worker.messages.at(-1)).toMatchObject({ kind: 'done', warnings: ['保留提示'] })
      expect(await readFile(temporaryPath, 'utf8')).toBe('complete report')
    })
  })

  it('propagates a resource error without writing a partial file', async () => {
    await withTemporaryFile(async (temporaryPath) => {
      const worker = loadWorker(async (_report, { renderAsset }) => {
        await renderAsset({ kind: 'chart' })
        return { buffer: Buffer.from('unexpected'), warnings: [] }
      })
      const running = worker.send({ kind: 'start', temporaryPath, report: {} })
      await worker.send({ kind: 'asset-result', id: worker.messages[0].id, error: '资源渲染失败' })
      await running
      expect(worker.messages.at(-1)).toEqual({ kind: 'error', error: '资源渲染失败' })
      await expect(readFile(temporaryPath)).rejects.toMatchObject({ code: 'ENOENT' })
    })
  })

  it.each([
    undefined,
    { ...asset, dataUrl: 'https://example.test/image.png' },
    { ...asset, dataUrl: 'data:text/plain;base64,aGVsbG8=' },
    { ...asset, dataUrl: 'data:image/png;base64,###' },
    { ...asset, width: Number.NaN },
    { ...asset, height: 0 },
  ])('rejects malformed asset responses through the task error channel: %j', async (invalidAsset) => {
    await withTemporaryFile(async (temporaryPath) => {
      const worker = loadWorker(async (_report, { renderAsset }) => {
        await renderAsset({ kind: 'image' })
        return { buffer: Buffer.from('unexpected'), warnings: [] }
      })
      const running = worker.send({ kind: 'start', temporaryPath, report: {} })
      await expect(
        worker.send({ kind: 'asset-result', id: worker.messages[0].id, asset: invalidAsset }),
      ).resolves.toBeUndefined()
      await running
      expect(worker.messages.at(-1)).toMatchObject({ kind: 'error', error: expect.stringContaining('invalid image') })
      await expect(readFile(temporaryPath)).rejects.toMatchObject({ code: 'ENOENT' })
    })
  })

  it('reports packing failures without a successful completion message', async () => {
    const worker = loadWorker(async () => {
      throw new Error('packing failed')
    })
    await worker.send({ kind: 'start', report: {} })
    expect(worker.messages).toEqual([{ kind: 'error', error: 'packing failed' }])
  })

  it('preserves an existing temporary file with exclusive creation and reports the write failure', async () => {
    await withTemporaryFile(async (temporaryPath) => {
      await writeFile(temporaryPath, 'existing document')
      const worker = loadWorker(async () => ({ buffer: Buffer.from('replacement'), warnings: [] }))
      await worker.send({ kind: 'start', temporaryPath, report: {} })
      expect(await readFile(temporaryPath, 'utf8')).toBe('existing document')
      expect(worker.messages.at(-1)).toMatchObject({ kind: 'error', error: expect.stringContaining('EEXIST') })
      expect(worker.messages.some((message) => message.kind === 'done')).toBe(false)
    })
  })
})
