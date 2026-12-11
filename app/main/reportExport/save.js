const { randomUUID } = require('node:crypto')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')

const RETRY_DELAYS = [100, 300, 600]
const TRANSIENT_CODES = new Set(['EBUSY', 'EPERM'])

// 保存阶段只负责把已完成的临时文档安全提交到用户目标，不参与文档生成。
const aborted = (signal) => signal?.aborted

function wait(milliseconds, signal) {
  if (aborted(signal)) return Promise.resolve(false)
  return new Promise((resolve) => {
    let timer
    const finish = (value) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const onAbort = () => finish(false)
    timer = setTimeout(() => finish(true), milliseconds)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function removeStaging(fileSystem, stagingPath) {
  // 清理失败只记录诊断信息，不能覆盖原始保存结果或误删非本任务文件。
  try {
    await fileSystem.rm(stagingPath, { force: true, maxRetries: 3, retryDelay: 100 })
  } catch (error) {
    console.warn('[word-export] failed to remove staging file', {
      code: error?.code || 'UNKNOWN',
      stagingPath,
    })
  }
}

async function retryTransient(work, signal) {
  // Windows 占用文件时常返回 EBUSY/EPERM；重试等待可被取消，避免退出时继续挂起任务。
  for (let attempt = 0; ; attempt++) {
    if (aborted(signal)) return { canceled: true }
    try {
      await work()
      return { ok: true }
    } catch (error) {
      if (!TRANSIENT_CODES.has(error?.code) || attempt >= RETRY_DELAYS.length) throw error
      if (!(await wait(RETRY_DELAYS[attempt], signal))) return { canceled: true }
    }
  }
}

async function saveToPath({ temporaryPath, outputPath, signal, fileSystem }) {
  // 先独占复制到目标目录，再原子替换正式文件；失败时不会截断用户已有文档。
  const createStagingPath = () =>
    path.join(path.dirname(outputPath), `.${path.basename(outputPath)}.${randomUUID()}.tmp`)
  let stagingPath = createStagingPath()
  let copied = false
  let collisions = 0
  try {
    for (let attempt = 0; ; attempt++) {
      if (aborted(signal)) return { canceled: true }
      try {
        await fileSystem.copyFile(temporaryPath, stagingPath, constants.COPYFILE_EXCL)
        copied = true
        break
      } catch (error) {
        // COPYFILE_EXCL 返回 EEXIST 表示该路径可能属于另一个写入者，必须换名而不能删除。
        if (error?.code === 'EEXIST' && collisions++ < 4) {
          stagingPath = createStagingPath()
          attempt--
          continue
        }
        if (error?.code !== 'EEXIST') await removeStaging(fileSystem, stagingPath)
        if (!TRANSIENT_CODES.has(error?.code) || attempt >= RETRY_DELAYS.length) throw error
        if (!(await wait(RETRY_DELAYS[attempt], signal))) return { canceled: true }
      }
    }
    if (aborted(signal)) return { canceled: true }
    const renamed = await retryTransient(() => fileSystem.rename(stagingPath, outputPath), signal)
    if (renamed.canceled) return renamed
    copied = false
    return { filePath: outputPath }
  } finally {
    if (copied) await removeStaging(fileSystem, stagingPath)
  }
}

async function saveWordFile({
  temporaryPath,
  outputPath,
  signal,
  onProgress = () => {},
  onSaveError,
  fileSystem = fs,
}) {
  let destination = outputPath
  onProgress({ stage: 'saving' })
  while (true) {
    if (aborted(signal)) return { canceled: true }
    try {
      return await saveToPath({ temporaryPath, outputPath: destination, signal, fileSystem })
    } catch (error) {
      if (aborted(signal)) return { canceled: true }
      if (!onSaveError) throw error
      // 保留已生成的源文件，让“重试”和“另存为”只重做落盘，不重复构建 DOCX。
      onProgress({ stage: 'saveBlocked' })
      const choice = await onSaveError({ code: error?.code || 'UNKNOWN', outputPath: destination })
      if (aborted(signal)) return { canceled: true }
      if (choice?.action === 'cancel') return { canceled: true }
      if (choice?.action === 'saveAs' && typeof choice.filePath === 'string' && choice.filePath) {
        destination = choice.filePath
      } else if (choice?.action !== 'retry') {
        throw new Error('Invalid Word save recovery action')
      }
      onProgress({ stage: 'saving' })
    }
  }
}

module.exports = { saveWordFile }
