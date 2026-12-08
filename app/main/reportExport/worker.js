const fs = require('node:fs/promises')
const { buildReportDocument } = require('./document')

// Electron utilityProcess 提供 parentPort；DOCX 打包在独立进程完成，不阻塞渲染端或主进程事件循环。
const port = process.parentPort
const pending = new Map()
let nextId = 0
let started = false

port.on('message', async ({ data: message }) => {
  // 图表、公式和图片必须由带 DOM 的隐藏页面渲染，worker 通过消息关联请求与结果。
  if (message.kind === 'asset-result') {
    const request = pending.get(message.id)
    if (!request) return
    pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error))
    else {
      const { dataUrl, width, height } = message.asset
      request.resolve({ data: Buffer.from(dataUrl.split(',')[1], 'base64'), width, height })
    }
    return
  }
  if (message.kind !== 'start' || started) return
  started = true
  const start = Date.now()
  try {
    const result = await buildReportDocument(message.report, {
      onProgress: (progress) => port.postMessage({ kind: 'progress', progress }),
      renderAsset: (request) =>
        new Promise((resolve, reject) => {
          const id = ++nextId
          pending.set(id, { resolve, reject })
          port.postMessage({ kind: 'asset', id, request })
        }),
    })
    port.postMessage({ kind: 'progress', progress: { stage: 'saving' } })
    await fs.writeFile(message.temporaryPath, result.buffer, { flag: 'wx' })
    port.postMessage({
      kind: 'done',
      warnings: result.warnings,
      bytes: result.buffer.length,
      durationMs: Date.now() - start,
    })
  } catch (error) {
    port.postMessage({ kind: 'error', error: String(error?.message || error) })
  }
})
