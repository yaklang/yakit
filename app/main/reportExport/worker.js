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
      // 坏资源必须拒绝对应请求，不能从消息回调抛出后让文档生成一直等待。
      try {
        const { dataUrl, width, height } = message.asset || {}
        const encoded = typeof dataUrl === 'string' && /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
        if (!encoded || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
          throw new Error('Report asset renderer returned an invalid image')
        }
        const data = Buffer.from(encoded[1], 'base64')
        if (!data.length) throw new Error('Report asset renderer returned an invalid image')
        request.resolve({ data, width, height })
      } catch (error) {
        request.reject(error)
      }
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
    // 临时目录可能被同机其他用户读取；只给所有者读写，最终保存仍按目标文件的默认权限创建。
    await fs.writeFile(message.temporaryPath, result.buffer, { flag: 'wx', mode: 0o600 })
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
