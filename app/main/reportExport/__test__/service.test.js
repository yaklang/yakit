// @vitest-environment node
// 通过可注入的 Electron/worker 边界验证任务互斥、取消、进度、资源释放和最终文件定位。
import { describe, it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'

const require = createRequire(import.meta.url)
const requireService = createRequire(path.resolve('app/main/reportExport/service.js'))
function loadService(
  assetRequests = [],
  assetResponse = { dataUrl: 'data:image/png;base64,AA==', width: 1, height: 1 },
) {
  const handlers = new Map()
  const sender = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: vi.fn() })
  const electron = {
    app: Object.assign(new EventEmitter(), { isPackaged: false }),
    dialog: {
      showSaveDialog: vi.fn(async () => ({ canceled: true })),
      showMessageBox: vi.fn(async () => ({ response: 2 })),
    },
    utilityProcess: { fork: vi.fn() },
    shell: { showItemInFolder: vi.fn() },
    BrowserWindow: class {
      webContents = {
        setWindowOpenHandler: vi.fn(),
        on: vi.fn(),
        executeJavaScript: vi.fn(async (script) => {
          assetRequests.push(JSON.parse(script.slice('window.renderReportAsset('.length, -1)))
          return assetResponse
        }),
      }
      loadFile = vi.fn(async () => {})
      isDestroyed = () => false
      destroy = vi.fn()
    },
  }
  const context = {
    module: { exports: {} },
    require: (id) =>
      id === 'electron'
        ? electron
        : id === '../runtimePaths'
          ? { workerPath: () => 'worker.js', appRootPath: () => 'assets.html' }
          : requireService(id),
    setTimeout,
    clearTimeout,
    AbortController,
    console,
    Buffer,
  }
  vm.runInNewContext(readFileSync('app/main/reportExport/service.js', 'utf8'), context)
  return {
    ...context.module.exports,
    electron,
    sender,
    handlers,
    ipc: { handle: (name, fn) => handlers.set(name, fn) },
  }
}

function fakeWorker(onStart) {
  const child = new EventEmitter()
  child.kill = vi.fn(() => {
    queueMicrotask(() => child.emit('exit', 0))
    return true
  })
  child.postMessage = vi.fn((message) => {
    if (message.kind === 'start') void onStart(message, child)
  })
  return child
}

describe('native Word task lifecycle', () => {
  // 保留主进程资源边界校验，避免只测试 worker 后误以为任意 URL 都可进入资源回传。
  it.each([
    null,
    { dataUrl: 'https://example.test/image.png', width: 1, height: 1 },
    { dataUrl: 'data:text/plain;base64,AA==', width: 1, height: 1 },
    { dataUrl: 'data:image/png;base64,AA==', width: 0, height: 1 },
  ])('rejects invalid resource responses before returning them to the worker: %j', async (assetResponse) => {
    const service = loadService([], assetResponse)
    const renderer = service.createAssetRenderer()
    try {
      await expect(renderer.render({ kind: 'image' })).rejects.toThrow('invalid image')
    } finally {
      renderer.close()
    }
  })

  it('passes the initial IPC color snapshot to the resource page while querying the complete report', async () => {
    const requests = []
    const service = loadService(requests)
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-ipc-colors-'))
    const chartColors = { primary: '#5470c6', extra: '#fff' }
    const report = { Hash: 'same', JsonRaw: '[{"type":"markdown","content":"完整正文"}]' }
    const query = vi.fn((_params, callback) => callback(null, report))
    service.electron.dialog.showSaveDialog.mockImplementation(async () => {
      chartColors.primary = '#ff0000'
      return { filePath: path.join(directory, 'report.docx') }
    })
    let temporaryPath
    const child = fakeWorker(() => {})
    child.postMessage.mockImplementation(async (message) => {
      if (message.kind === 'start') {
        expect(message.report).toEqual(report)
        temporaryPath = message.temporaryPath
        child.emit('message', { kind: 'asset', id: 1, request: { kind: 'chart', item: { type: 'bar-graph' } } })
      } else if (message.kind === 'asset-result') {
        await writeFile(temporaryPath, 'complete document')
        child.emit('message', { kind: 'done' })
      }
    })
    service.electron.utilityProcess.fork.mockReturnValue(child)
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: query }))
    try {
      await expect(
        service.handlers.get('ExportReportWord')(
          { sender: service.sender },
          { jobId: 'colors', reportId: '3', type: 'project', hash: 'same', chartColors },
        ),
      ).resolves.toMatchObject({ ok: true })
      expect(query).toHaveBeenCalledWith({ Id: '3', Type: 'project' }, expect.any(Function))
      expect(requests).toEqual([{ kind: 'chart', item: { type: 'bar-graph' }, chartColors: { primary: '#5470c6' } }])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it.each([
    undefined,
    {
      primary: '#5470c6',
      serious: 'rgb(200, 30, 40)',
      high: 'var(--high)',
      medium: 'url(file:///x)',
      safe: '#abc',
      extra: '#fff',
    },
  ])('snapshots allowed theme colors for chart assets only: %j', async (chartColors) => {
    const { runWordExport } = loadService()
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-colors-'))
    const assets = { render: vi.fn(async () => ({ dataUrl: 'image' })), close: vi.fn() }
    const report = { JsonRaw: '[{"type":"markdown","content":"完整正文"}]' }
    const requests = [
      { kind: 'chart', item: { type: 'bar-graph' }, chartColors: { primary: '#000' } },
      { kind: 'math', source: 'x' },
    ]
    let temporaryPath
    let replies = 0
    const child = fakeWorker(() => {})
    child.postMessage.mockImplementation(async (message) => {
      if (message.kind === 'start') {
        temporaryPath = message.temporaryPath
        expect(message.report).toEqual(report)
        // 模拟发起任务后切换主题，已捕获的系列色不能随输入对象改变。
        if (chartColors) chartColors.primary = '#000000'
        requests.forEach((request, id) => child.emit('message', { kind: 'asset', id, request }))
      } else if (message.kind === 'asset-result' && ++replies === requests.length) {
        await writeFile(temporaryPath, 'complete document')
        child.emit('message', { kind: 'done' })
      }
    })
    try {
      await expect(
        runWordExport({
          report,
          chartColors,
          outputPath: path.join(directory, 'report.docx'),
          assets,
          fork: () => child,
        }),
      ).resolves.toMatchObject({ ok: true })
      expect(assets.render).toHaveBeenNthCalledWith(1, {
        ...requests[0],
        chartColors: chartColors ? { primary: '#5470c6', serious: 'rgb(200, 30, 40)', safe: '#abc' } : {},
      })
      expect(assets.render).toHaveBeenNthCalledWith(2, requests[1])
      expect(assets.close).toHaveBeenCalledOnce()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it.each(['success', 'warning', 'reveal-error', 'worker-error'])(
    'reveals only completed exports without changing the save result: %s',
    async (mode) => {
      const service = loadService()
      const directory = await mkdtemp(path.join(os.tmpdir(), 'word-reveal-'))
      const outputPath = path.join(directory, 'report.docx')
      const warnings = mode === 'warning' ? ['asset fallback'] : []
      service.electron.dialog.showSaveDialog.mockResolvedValue({ filePath: outputPath })
      service.electron.shell.showItemInFolder.mockImplementation((filePath) => {
        expect(readFileSync(filePath, 'utf8')).toBe('complete document')
        if (mode === 'reveal-error') throw new Error('file manager unavailable')
      })
      service.electron.utilityProcess.fork.mockReturnValue(
        fakeWorker(async ({ temporaryPath }, worker) => {
          if (mode === 'worker-error') {
            worker.emit('message', { kind: 'error', error: 'packing failed' })
            return
          }
          await writeFile(temporaryPath, 'complete document')
          worker.emit('message', { kind: 'done', warnings, bytes: 17 })
        }),
      )
      service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({
        QueryReport: (_params, callback) => callback(null, { JsonRaw: '[]' }),
      }))
      try {
        const work = service.handlers.get('ExportReportWord')(
          { sender: service.sender },
          { jobId: 'reveal', reportId: '3', type: 'project' },
        )
        if (mode === 'worker-error') {
          await expect(work).rejects.toThrow('packing failed')
          expect(service.electron.shell.showItemInFolder).not.toHaveBeenCalled()
        } else {
          await expect(work).resolves.toMatchObject({ ok: true, filePath: outputPath, warnings })
          expect(service.electron.shell.showItemInFolder).toHaveBeenCalledExactlyOnceWith(outputPath)
        }
      } finally {
        await rm(directory, { recursive: true, force: true })
      }
    },
  )

  it('recovers a blocked save using another destination without generating the document again', async () => {
    const service = loadService()
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-recovery-'))
    const blocked = path.join(directory, 'blocked.docx')
    const alternative = path.join(directory, 'alternative.docx')
    await writeFile(blocked, 'original')
    const fileSystem = require('node:fs/promises')
    const rename = fileSystem.rename.bind(fileSystem)
    const renameSpy = vi.spyOn(fileSystem, 'rename').mockImplementation((source, target) => {
      if (target === blocked) return Promise.reject(Object.assign(new Error('access denied'), { code: 'EACCES' }))
      return rename(source, target)
    })
    service.electron.dialog.showSaveDialog
      .mockResolvedValueOnce({ filePath: blocked })
      .mockResolvedValueOnce({ filePath: alternative })
    service.electron.dialog.showMessageBox.mockResolvedValue({ response: 1 })
    const child = fakeWorker(async ({ temporaryPath }, worker) => {
      await writeFile(temporaryPath, 'complete document')
      worker.emit('message', { kind: 'done', warnings: [], bytes: 17 })
    })
    service.electron.utilityProcess.fork.mockReturnValue(child)
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({
      QueryReport: (_params, callback) => callback(null, { Hash: 'same', JsonRaw: '[]' }),
    }))
    try {
      const result = await service.handlers.get('ExportReportWord')(
        { sender: service.sender },
        {
          jobId: 'save-recovery',
          reportId: '3',
          type: 'project',
          saveLabels: { title: '保存失败', message: '请重试或另存为', retry: '重试', saveAs: '另存为', cancel: '取消' },
        },
      )
      expect(result).toMatchObject({ ok: true, filePath: alternative })
      expect(service.electron.shell.showItemInFolder).toHaveBeenCalledExactlyOnceWith(alternative)
      expect(await readFile(blocked, 'utf8')).toBe('original')
      expect(await readFile(alternative, 'utf8')).toBe('complete document')
      expect(await readdir(directory)).toEqual(['alternative.docx', 'blocked.docx'])
      expect(service.electron.utilityProcess.fork).toHaveBeenCalledOnce()
      expect(service.electron.dialog.showMessageBox).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          buttons: ['重试', '另存为', '取消'],
          signal: expect.anything(),
        }),
      )
      expect(service.sender.send).toHaveBeenCalledWith(
        'ReportWordProgress',
        expect.objectContaining({ stage: 'saveBlocked' }),
      )
    } finally {
      renameSpy.mockRestore()
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('writes a complete file, forwards progress and closes resources', async () => {
    const { runWordExport } = loadService()
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-service-'))
    const outputPath = path.join(directory, 'report.docx')
    const assets = { render: vi.fn(), close: vi.fn() }
    const onProgress = vi.fn()
    const child = fakeWorker(async ({ temporaryPath }, worker) => {
      worker.emit('message', { kind: 'progress', progress: { stage: 'packing' } })
      await writeFile(temporaryPath, 'complete document')
      worker.emit('message', { kind: 'done', warnings: ['notice'], bytes: 17 })
    })
    try {
      const result = await runWordExport({ report: {}, outputPath, assets, onProgress, fork: () => child })
      expect(result.ok).toBe(true)
      expect(result.warnings).toEqual(['notice'])
      expect(await readFile(outputPath, 'utf8')).toBe('complete document')
      expect(await readdir(directory)).toEqual(['report.docx'])
      expect(onProgress).toHaveBeenCalledWith({ stage: 'packing' })
      expect(assets.close).toHaveBeenCalledOnce()
      expect(child.kill).toHaveBeenCalledOnce()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it.each(['cancel', 'destroyed'])('cleans up and releases a blocked saving job on %s', async (action) => {
    const service = loadService()
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-blocked-'))
    const outputPath = path.join(directory, 'report.docx')
    await writeFile(outputPath, 'original')
    const fileSystem = require('node:fs/promises')
    const renameSpy = vi
      .spyOn(fileSystem, 'rename')
      .mockRejectedValue(Object.assign(new Error('denied'), { code: 'EACCES' }))
    service.electron.dialog.showSaveDialog.mockResolvedValue({ filePath: outputPath })
    service.electron.dialog.showMessageBox.mockImplementation(
      (_win, options) =>
        new Promise((resolve) => {
          options.signal.addEventListener('abort', () => resolve({ response: 2 }), { once: true })
        }),
    )
    let generatedPath
    service.electron.utilityProcess.fork.mockReturnValue(
      fakeWorker(async ({ temporaryPath }, worker) => {
        generatedPath = temporaryPath
        await writeFile(temporaryPath, 'complete document')
        worker.emit('message', { kind: 'done', warnings: [], bytes: 17 })
      }),
    )
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({
      QueryReport: (_params, callback) => callback(null, { JsonRaw: '[]' }),
    }))
    try {
      const invoke = service.handlers.get('ExportReportWord')
      const work = invoke({ sender: service.sender }, { jobId: 'blocked', reportId: '3', type: 'project' })
      await vi.waitFor(() => expect(service.electron.dialog.showMessageBox).toHaveBeenCalledOnce())
      expect(await readFile(generatedPath, 'utf8')).toBe('complete document')
      await expect(
        invoke({ sender: service.sender }, { jobId: 'other', reportId: 4, type: 'project' }),
      ).rejects.toThrow('already being exported')
      if (action === 'cancel') service.handlers.get('CancelReportWord')({ sender: service.sender }, 'blocked')
      else service.sender.emit('destroyed')
      await expect(work).resolves.toEqual({ canceled: true })
      expect(service.electron.shell.showItemInFolder).not.toHaveBeenCalled()
      await expect(readFile(generatedPath)).rejects.toMatchObject({ code: 'ENOENT' })
      expect(await readFile(outputPath, 'utf8')).toBe('original')
      expect(await readdir(directory)).toEqual(['report.docx'])
      service.electron.dialog.showSaveDialog.mockResolvedValue({ canceled: true })
      await expect(
        invoke({ sender: service.sender }, { jobId: 'next', reportId: 4, type: 'project' }),
      ).resolves.toEqual({ canceled: true })
    } finally {
      renameSpy.mockRestore()
      await rm(directory, { recursive: true, force: true })
    }
  })

  it.each(['cancel', 'error', 'exit'])(
    'preserves an existing file on %s and removes the partial file',
    async (mode) => {
      const { runWordExport } = loadService()
      const directory = await mkdtemp(path.join(os.tmpdir(), 'word-service-'))
      const outputPath = path.join(directory, 'report.docx')
      await writeFile(outputPath, 'original')
      const controller = new AbortController()
      const assets = { render: vi.fn(), close: vi.fn() }
      const child = fakeWorker(async ({ temporaryPath }, worker) => {
        await writeFile(temporaryPath, 'partial')
        if (mode === 'cancel') controller.abort()
        else if (mode === 'error') worker.emit('message', { kind: 'error', error: 'packing failed' })
        else worker.emit('exit', 9)
      })
      try {
        const result = runWordExport({ report: {}, outputPath, assets, signal: controller.signal, fork: () => child })
        if (mode === 'cancel') expect(await result).toEqual({ canceled: true })
        else await expect(result).rejects.toThrow()
        expect(await readFile(outputPath, 'utf8')).toBe('original')
        expect(await readdir(directory)).toEqual(['report.docx'])
        expect(assets.close).toHaveBeenCalledOnce()
      } finally {
        await rm(directory, { recursive: true, force: true })
      }
    },
  )

  it('atomically replaces an existing destination after the worker completes', async () => {
    const { runWordExport } = loadService()
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-service-'))
    const outputPath = path.join(directory, 'report.docx')
    await writeFile(outputPath, 'old document')
    const assets = { render: vi.fn(), close: vi.fn() }
    const child = fakeWorker(async ({ temporaryPath }, worker) => {
      await writeFile(temporaryPath, 'new complete document')
      worker.emit('message', { kind: 'done', warnings: [], bytes: 21 })
    })
    try {
      await expect(runWordExport({ report: {}, outputPath, assets, fork: () => child })).resolves.toMatchObject({
        ok: true,
        filePath: outputPath,
      })
      expect(await readFile(outputPath, 'utf8')).toBe('new complete document')
      expect(await readdir(directory)).toEqual(['report.docx'])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('does not query the engine when the save dialog is cancelled', async () => {
    const service = loadService()
    const query = vi.fn()
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: query }))
    const result = await service.handlers.get('ExportReportWord')(
      { sender: service.sender },
      { jobId: 'one', reportId: 1, type: 'project' },
    )
    expect(result).toEqual({ canceled: true })
    expect(service.electron.shell.showItemInFolder).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
    expect(service.electron.utilityProcess.fork).not.toHaveBeenCalled()
  })

  it('rejects changed report snapshots and never lets fixture data bypass the engine query', async () => {
    const service = loadService()
    service.electron.dialog.showSaveDialog.mockResolvedValue({ filePath: 'report.docx' })
    const query = vi.fn((_params, cb) => cb(null, { Hash: 'new', JsonRaw: '[]' }))
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({
      QueryReport: query,
    }))
    const invoke = service.handlers.get('ExportReportWord')
    await expect(
      invoke({ sender: service.sender }, { jobId: 'one', reportId: 1, type: 'project', hash: 'old' }),
    ).rejects.toThrow('Report changed')
    await expect(
      invoke(
        { sender: service.sender },
        {
          jobId: 'two',
          reportId: 2,
          type: 'project',
          hash: 'fixture-hash',
          fixture: { Title: 'fixture', Hash: 'fixture-hash', JsonRaw: '[]' },
        },
      ),
    ).rejects.toThrow('Report changed')
    await expect(
      invoke({ sender: service.sender }, { jobId: 'three', fixture: { Title: 'fixture', JsonRaw: '[]' } }),
    ).rejects.toThrow('Invalid report ID or project type')
    expect(query).toHaveBeenCalledTimes(2)
    expect(query).toHaveBeenNthCalledWith(2, { Id: 2, Type: 'project' }, expect.any(Function))
    expect(service.electron.utilityProcess.fork).not.toHaveBeenCalled()
  })

  it.each([3, '3', '9223372036854775807'])(
    'uses the queried engine report for ID %s even when the request includes fixture data',
    async (reportId) => {
      const service = loadService()
      const directory = await mkdtemp(path.join(os.tmpdir(), 'word-service-'))
      const outputPath = path.join(directory, 'report.docx')
      service.electron.dialog.showSaveDialog.mockResolvedValue({ filePath: outputPath })
      const queriedReport = { Hash: 'same', JsonRaw: '[]', Title: 'engine report' }
      const query = vi.fn((_params, cb) => cb(null, queriedReport))
      const child = fakeWorker(async (message, worker) => {
        expect(message.report).toEqual(queriedReport)
        await writeFile(message.temporaryPath, 'engine document')
        worker.emit('message', { kind: 'done', warnings: [], bytes: 15 })
      })
      service.electron.utilityProcess.fork.mockReturnValue(child)
      service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: query }))

      try {
        await expect(
          service.handlers.get('ExportReportWord')(
            { sender: service.sender },
            {
              jobId: 'engine-only',
              reportId,
              type: 'project',
              hash: 'same',
              fixture: { Hash: 'same', JsonRaw: '[{"type":"fixture"}]' },
            },
          ),
        ).resolves.toMatchObject({ ok: true, filePath: outputPath })
        expect(query).toHaveBeenCalledWith({ Id: reportId, Type: 'project' }, expect.any(Function))
        expect(await readFile(outputPath, 'utf8')).toBe('engine document')
      } finally {
        await rm(directory, { recursive: true, force: true })
      }
    },
  )

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    '',
    '0',
    '-3',
    '3.0',
    '3e0',
    ' 3',
    '03',
    '9223372036854775808',
    null,
    undefined,
    true,
    {},
    [[]],
  ])('rejects invalid report ID %j before opening a dialog', async (reportId) => {
    const service = loadService()
    const query = vi.fn()
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: query }))
    await expect(
      service.handlers.get('ExportReportWord')(
        { sender: service.sender },
        { jobId: 'invalid-id', reportId, type: 'project' },
      ),
    ).rejects.toThrow('Invalid report ID or project type')
    expect(service.electron.dialog.showSaveDialog).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })

  it('rejects untrusted senders before opening a save dialog', async () => {
    const service = loadService()
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: vi.fn() }))
    const untrusted = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: vi.fn() })

    await expect(
      service.handlers.get('ExportReportWord')(
        { sender: untrusted },
        { jobId: 'untrusted', reportId: 1, type: 'project' },
      ),
    ).rejects.toThrow('Invalid Word export sender')
    expect(service.electron.dialog.showSaveDialog).not.toHaveBeenCalled()
  })

  it('rejects a duplicate job while the first save dialog is pending and releases the slot after cancellation', async () => {
    const service = loadService()
    let finishDialog
    service.electron.dialog.showSaveDialog.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishDialog = resolve
        }),
    )
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: vi.fn() }))
    const invoke = service.handlers.get('ExportReportWord')
    const first = invoke({ sender: service.sender }, { jobId: 'first', reportId: 1, type: 'project', title: 'first' })

    await expect(
      invoke({ sender: service.sender }, { jobId: 'second', reportId: 2, type: 'project', title: 'second' }),
    ).rejects.toThrow('already being exported')
    finishDialog({ canceled: true })
    await expect(first).resolves.toEqual({ canceled: true })

    service.electron.dialog.showSaveDialog.mockResolvedValue({ canceled: true })
    await expect(
      invoke({ sender: service.sender }, { jobId: 'third', reportId: 3, type: 'project', title: 'third' }),
    ).resolves.toEqual({ canceled: true })
  })

  it('cancels a report query promptly, verifies ownership and releases the job slot', async () => {
    const service = loadService()
    service.electron.dialog.showSaveDialog.mockResolvedValue({ filePath: 'report.docx' })
    const query = vi.fn()
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({ QueryReport: query }))
    const invoke = service.handlers.get('ExportReportWord')
    const cancel = service.handlers.get('CancelReportWord')
    const first = invoke(
      { sender: service.sender },
      { jobId: 'query-job', reportId: 7, type: 'project', title: 'query' },
    )
    await vi.waitFor(() => expect(query).toHaveBeenCalledWith({ Id: 7, Type: 'project' }, expect.any(Function)))

    const untrusted = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: vi.fn() })
    cancel({ sender: untrusted }, 'query-job')
    cancel({ sender: service.sender }, 'different-job')
    await expect(
      Promise.race([first.then(() => 'settled'), new Promise((resolve) => setTimeout(() => resolve('pending'), 10))]),
    ).resolves.toBe('pending')

    cancel({ sender: service.sender }, 'query-job')
    await expect(first).resolves.toEqual({ canceled: true })
    expect(service.electron.utilityProcess.fork).not.toHaveBeenCalled()

    service.electron.dialog.showSaveDialog.mockResolvedValue({ canceled: true })
    await expect(
      invoke({ sender: service.sender }, { jobId: 'after-cancel', reportId: 8, type: 'project' }),
    ).resolves.toEqual({ canceled: true })
  })

  it('cancels the worker if the progress recipient disappears during export', async () => {
    const service = loadService()
    service.electron.dialog.showSaveDialog.mockResolvedValue({ filePath: 'report.docx' })
    let progressCount = 0
    service.sender.send.mockImplementation(() => {
      progressCount += 1
      if (progressCount > 1) throw new Error('webContents destroyed')
    })
    const child = fakeWorker(async (_message, worker) => {
      worker.emit('message', { kind: 'progress', progress: { stage: 'packing' } })
    })
    service.electron.utilityProcess.fork.mockReturnValue(child)
    service.registerWordExport(service.ipc, { webContents: service.sender }, () => ({
      QueryReport: (_params, callback) => callback(null, { Hash: 'same', JsonRaw: '[]' }),
    }))

    await expect(
      service.handlers.get('ExportReportWord')(
        { sender: service.sender },
        { jobId: 'lost-recipient', reportId: 9, type: 'project', hash: 'same' },
      ),
    ).resolves.toEqual({ canceled: true })
    expect(child.kill).toHaveBeenCalledOnce()
  })

  it('rejects cleanly if the worker exits before an asset response can be posted', async () => {
    const { runWordExport } = loadService()
    const directory = await mkdtemp(path.join(os.tmpdir(), 'word-service-'))
    const outputPath = path.join(directory, 'report.docx')
    const assets = {
      render: vi.fn(async () => ({ dataUrl: 'data:image/png;base64,AA==', width: 1, height: 1 })),
      close: vi.fn(),
    }
    const child = fakeWorker(async () => {})
    child.postMessage.mockImplementation((message) => {
      if (message.kind === 'start') {
        queueMicrotask(() => child.emit('message', { kind: 'asset', id: 1, request: { kind: 'chart' } }))
        return
      }
      throw new Error('worker port closed')
    })

    try {
      await expect(runWordExport({ report: {}, outputPath, assets, fork: () => child })).rejects.toThrow(
        'worker port closed',
      )
      expect(assets.close).toHaveBeenCalledOnce()
      expect(child.kill).toHaveBeenCalledOnce()
      expect(await readdir(directory)).toEqual([])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
