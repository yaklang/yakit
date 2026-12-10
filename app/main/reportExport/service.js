const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { app, BrowserWindow, dialog, shell, utilityProcess } = require('electron')
const { appRootPath, workerPath } = require('../runtimePaths')
const { saveWordFile } = require('./save')

const JOB_TIMEOUT = 10 * 60 * 1000
const ASSET_TIMEOUT = 30 * 1000

// 仅传递主题系列色的纯颜色值，避免隐藏资源页依赖主窗口 CSS 或接收任意配置。
function normalizeChartColors(colors) {
  const result = {}
  for (const key of ['primary', 'serious', 'high', 'medium', 'safe']) {
    const value = colors?.[key]
    if (
      typeof value === 'string' &&
      value.length <= 80 &&
      /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?\s*\))$/i.test(
        value,
      )
    )
      result[key] = value
  }
  return result
}

// 每个耗时边界同时监听超时和取消，确保关闭窗口或退出应用时能尽快释放资源。
const withTimeout = (promise, milliseconds, label, signal) => {
  let timer
  let abort
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label)), milliseconds)
    }),
    ...(signal
      ? [
          new Promise((_, reject) => {
            abort = () => reject(new Error('Export cancelled'))
            signal.addEventListener('abort', abort, { once: true })
            if (signal.aborted) abort()
          }),
        ]
      : []),
  ]).finally(() => {
    clearTimeout(timer)
    if (abort) signal.removeEventListener('abort', abort)
  })
}

function createAssetRenderer() {
  // 一个导出任务复用一个隐藏页面串行渲染资源，任务结束时统一销毁。
  let window
  let ready
  let closed = false
  return {
    async render(request) {
      if (closed) throw new Error('Export cancelled')
      if (!window) {
        window = new BrowserWindow({
          show: false,
          width: 1200,
          height: 1000,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
          },
        })
        window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        window.webContents.on('will-navigate', (event) => event.preventDefault())
        ready = window.loadFile(appRootPath('dist', 'electron', 'resources', 'report-export', 'index.html'))
      }
      try {
        await withTimeout(ready, ASSET_TIMEOUT, 'Report resource page timed out')
        const asset = await withTimeout(
          window.webContents.executeJavaScript(`window.renderReportAsset(${JSON.stringify(request)})`),
          ASSET_TIMEOUT,
          'Report asset rendering timed out',
        )
        if (!/^data:image\/png;base64,/.test(asset?.dataUrl || '') || asset.width <= 0 || asset.height <= 0) {
          throw new Error('Report asset renderer returned an invalid image')
        }
        return asset
      } catch (error) {
        // 超时的渲染脚本可能仍在执行；销毁页面后再处理下一项，避免结果串到后续资源。
        if (window && !window.isDestroyed()) window.destroy()
        window = null
        ready = null
        throw error
      }
    },
    close() {
      closed = true
      if (window && !window.isDestroyed()) window.destroy()
      window = null
    },
  }
}

// 将进程和资源渲染器设为可注入边界，生命周期测试可覆盖真实文件操作而无需启动 Electron。
async function runWordExport({
  report,
  outputPath,
  chartColors,
  onProgress = () => {},
  signal,
  onSaveError,
  fork = utilityProcess.fork,
  assets = createAssetRenderer(),
}) {
  const colorSnapshot = normalizeChartColors(chartColors)
  // 先在系统临时目录生成完整文档；目标目录无权限时仍可复用结果执行“另存为”。
  const temporaryPath = path.join(os.tmpdir(), `yakit-word-${randomUUID()}.tmp`)
  let child
  let timer
  let abort
  let settled = false
  try {
    if (signal?.aborted) return { canceled: true }
    const result = await new Promise((resolve, reject) => {
      const finish = (error, value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (error) reject(error)
        else resolve(value)
      }
      child = fork(workerPath('report-export'), [], { serviceName: 'Word report export', stdio: 'pipe' })
      // 持续读取 worker 输出，避免管道写满后阻塞长时间导出。
      child.stdout?.on('data', () => {})
      child.stderr?.on('data', () => {})
      child.once('exit', (code) => finish(new Error(`Word export process exited (${code})`)))
      child.on('error', (error) => finish(error))
      child.on('message', async (message) => {
        if (settled) return
        if (message.kind === 'progress') onProgress(message.progress)
        if (message.kind === 'error') finish(new Error(message.error))
        if (message.kind === 'done') finish(null, message)
        if (message.kind === 'asset') {
          try {
            const request =
              message.request?.kind === 'chart' ? { ...message.request, chartColors: colorSnapshot } : message.request
            const asset = await assets.render(request)
            if (!settled) {
              try {
                child.postMessage({ kind: 'asset-result', id: message.id, asset })
              } catch (error) {
                finish(error)
              }
            }
          } catch (error) {
            if (!settled) {
              try {
                child.postMessage({ kind: 'asset-result', id: message.id, error: String(error?.message || error) })
              } catch (postError) {
                finish(postError)
              }
            }
          }
        }
      })
      abort = () => finish(null, { canceled: true })
      signal?.addEventListener('abort', abort, { once: true })
      if (signal?.aborted) return abort()
      timer = setTimeout(() => finish(new Error('Word export timed out')), JOB_TIMEOUT)
      child.postMessage({ kind: 'start', report, temporaryPath })
    })
    if (result.canceled || signal?.aborted) return { canceled: true }
    const saved = await saveWordFile({ temporaryPath, outputPath, signal, onProgress, onSaveError })
    if (saved.canceled) return saved
    return {
      ok: true,
      filePath: saved.filePath,
      warnings: result.warnings || [],
      bytes: result.bytes,
      durationMs: result.durationMs,
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    assets.close()
    if (child) {
      // Windows 上 worker 退出前可能仍持有临时文件，先等待进程结束再删除。
      await withTimeout(
        new Promise((resolve) => {
          child.once('exit', resolve)
          if (!child.kill()) resolve()
        }),
        3000,
        'Export process shutdown timed out',
      ).catch(() => {})
    }
    await fs.rm(temporaryPath, { force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {})
  }
}

function registerWordExport(ipcMain, win, getClient) {
  let active
  ipcMain.handle('ExportReportWord', async (event, request = {}) => {
    // 导出只接受当前受信窗口，且同一报告页只允许一个任务，避免交叉取消或覆盖进度。
    if (event.sender !== win.webContents) throw new Error('Invalid Word export sender')
    if (active) throw new Error('A Word report is already being exported')
    if (typeof request.jobId !== 'string' || !request.jobId) throw new Error('Word export job ID required')
    // proto-loader 将 long 配置为 String；十进制 ID 直接传给 int64 请求，避免 Number 精度丢失。
    const validReportId =
      typeof request.reportId === 'string'
        ? /^[1-9]\d{0,18}$/.test(request.reportId) && BigInt(request.reportId) <= 9223372036854775807n
        : Number.isSafeInteger(request.reportId) && request.reportId > 0
    if (!validReportId || !['project', 'ssa_project'].includes(request.type)) {
      throw new Error('Invalid report ID or project type')
    }
    const controller = new AbortController()
    // 在保存对话框和查询之前固定本次配色，后续主题切换不影响正在导出的文档。
    const chartColors = normalizeChartColors(request.chartColors)
    active = { id: request.jobId, sender: event.sender, controller }
    const onDestroyed = () => controller.abort()
    event.sender.once('destroyed', onDestroyed)
    const progress = (value) => {
      try {
        if (!event.sender.isDestroyed()) event.sender.send('ReportWordProgress', { ...value, jobId: request.jobId })
      } catch (_) {
        controller.abort()
      }
    }
    try {
      const title = String(request.title || 'Report')
        .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
        .slice(0, 160)
      const save = await dialog.showSaveDialog(win, {
        defaultPath: `${title}.docx`,
        filters: [{ name: 'Word Document', extensions: ['docx'] }],
        properties: ['showOverwriteConfirmation'],
      })
      if (save.canceled || !save.filePath || controller.signal.aborted) return { canceled: true }
      progress({ stage: 'loading' })
      const report = await withTimeout(
        new Promise((resolve, reject) => {
          getClient().QueryReport({ Id: request.reportId, Type: request.type }, (error, data) =>
            error ? reject(error) : resolve(data),
          )
        }),
        30000,
        'Query report timed out',
        controller.signal,
      )
      if (!report || typeof report.JsonRaw !== 'string' || !report.JsonRaw || report.JsonRaw === '-')
        throw new Error('Report data is empty')
      if (request.hash && report.Hash !== request.hash)
        throw new Error('Report changed. Refresh the preview before exporting.')
      const defaults = {
        title: 'Unable to save Word report',
        message:
          'The file may be in use, or the destination may not be writable. Close the document and retry, or save to another location.',
        retry: 'Retry saving',
        saveAs: 'Save as',
        cancel: 'Cancel',
      }
      const labels = Object.fromEntries(
        Object.entries(defaults).map(([key, fallback]) => [
          key,
          typeof request.saveLabels?.[key] === 'string' ? request.saveLabels[key].slice(0, 1000) : fallback,
        ]),
      )
      const result = await runWordExport({
        report,
        outputPath: save.filePath,
        chartColors,
        onProgress: progress,
        signal: controller.signal,
        onSaveError: async ({ code, outputPath }) => {
          // 保存受阻时复用已生成文档；用户可重试、另存为或取消，不重新启动 worker。
          if (controller.signal.aborted) return { action: 'cancel' }
          console.warn('[Word export] Save failed', { code, outputPath })
          const choice = await dialog.showMessageBox(win, {
            type: 'warning',
            title: labels.title,
            message: labels.message,
            detail: `${path.basename(outputPath)} (${code || 'IO_ERROR'})`,
            buttons: [labels.retry, labels.saveAs, labels.cancel],
            defaultId: 1,
            cancelId: 2,
            noLink: true,
            signal: controller.signal,
          })
          if (controller.signal.aborted || choice.response === 2) return { action: 'cancel' }
          if (choice.response === 0) return { action: 'retry' }
          const destination = await withTimeout(
            dialog.showSaveDialog(win, {
              defaultPath: outputPath,
              filters: [{ name: 'Word Document', extensions: ['docx'] }],
              properties: ['showOverwriteConfirmation'],
            }),
            JOB_TIMEOUT,
            'Save dialog timed out',
            controller.signal,
          )
          if (controller.signal.aborted || destination.canceled || !destination.filePath) return { action: 'cancel' }
          return { action: 'saveAs', filePath: destination.filePath }
        },
      })
      if (result.ok) {
        try {
          shell.showItemInFolder(result.filePath)
        } catch (error) {
          // 文档已经保存成功；文件管理器定位失败不能反向把导出标记为失败。
          console.warn('[Word export] Failed to reveal saved file', { filePath: result.filePath, error })
        }
      }
      return result
    } catch (error) {
      if (controller.signal.aborted) return { canceled: true }
      throw error
    } finally {
      event.sender.removeListener('destroyed', onDestroyed)
      active = null
    }
  })
  ipcMain.handle('CancelReportWord', (event, jobId) => {
    // 取消请求必须同时匹配任务 ID 和发起窗口，防止其他窗口终止当前导出。
    if (active?.id === jobId && active.sender === event.sender) active.controller.abort()
  })
  app.once('before-quit', () => active?.controller.abort())
}

module.exports = { runWordExport, registerWordExport, createAssetRenderer }
