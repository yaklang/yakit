const { ipcMain, dialog } = require('electron')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { Transform } = require('stream')
const { pipeline } = require('stream/promises')
const { execFile } = require('child_process')
const { promisify } = require('util')
const { pathToFileURL } = require('url')
const { getYakitHome, getLocalYaklangEngine } = require('../filePath')
const { assertTrustedAppSender } = require('../security')
const { getEngineSession } = require('./utils/engineSessionRuntime')

const MAX_DB_SIZE = 16 * 1024 ** 3
const runEngine = promisify(execFile)
let importing = false

const VALIDATION_QUERIES = Object.freeze({
  integrity: 'PRAGMA quick_check(1)',
  tables: "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('cves', 'cwes')",
  cves: 'SELECT id, cve, cwe, product, severity, access_vector, access_complexity, published_date, last_modified_data, deleted_at FROM cves WHERE deleted_at IS NULL LIMIT 1',
  cwes: 'SELECT id, id_str FROM cwes LIMIT 1',
})

// 复用 Yak 引擎的 SQLite 能力，兼容 Legacy Electron，不引入新依赖。
const VALIDATION_CODE = [
  'conn = db.OpenDatabase("sqlite3", os.Getenv("YAKIT_CVE_IMPORT_URI"))~',
  'defer conn.Close()',
  `result = db.ScanResult(conn, ${JSON.stringify(VALIDATION_QUERIES.integrity)})~`,
  'assert len(result) == 1 && string(result[0]["quick_check"]) == "ok"',
  `tables = db.ScanResult(conn, ${JSON.stringify(VALIDATION_QUERIES.tables)})~`,
  'assert len(tables) == 2',
  `cves = db.ScanResult(conn, ${JSON.stringify(VALIDATION_QUERIES.cves)})~`,
  `cwes = db.ScanResult(conn, ${JSON.stringify(VALIDATION_QUERIES.cwes)})~`,
  'assert len(cves) > 0 && len(cwes) > 0',
  'println("CVE_DATABASE_OK")',
].join('\n')

const validateDatabase = async (file) => {
  try {
    const { stdout } = await runEngine(getLocalYaklangEngine(), ['-c', VALIDATION_CODE], {
      cwd: path.dirname(file),
      env: {
        ...process.env,
        YAKIT_HOME: path.join(path.dirname(file), 'validator-home'),
        YAKIT_CVE_IMPORT_URI: pathToFileURL(file).href + '?mode=ro&immutable=1',
      },
      windowsHide: true,
      timeout: 10 * 60 * 1000,
      maxBuffer: 2 * 1024 * 1024,
    })
    if (!stdout.split(/\r?\n/).includes('CVE_DATABASE_OK')) throw new Error('Invalid database')
  } catch {
    throw new Error('CVE 数据库校验失败，请选择完整的官方数据库文件')
  }
}

// 先备份原库和日志，替换失败时原样恢复。恢复失败保留备份，禁止自动重启。
const replaceDatabase = async (target, temp, dir) => {
  const moved = []
  try {
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      const from = target + suffix
      const to = path.join(dir, 'backup.db' + suffix)
      try {
        await fs.promises.rename(from, to)
        moved.push({ from, to })
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    await fs.promises.rename(temp, target)
  } catch (error) {
    let restoreFailed = false
    for (const { from, to } of moved.reverse()) {
      try {
        await fs.promises.rename(to, from)
      } catch {
        restoreFailed = true
      }
    }
    if (restoreFailed) {
      const failure = new Error('CVE 数据库恢复失败，旧库备份保留在：' + dir)
      failure.keepBackup = true
      throw failure
    }
    if (['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) {
      throw new Error('CVE 数据库被占用或无法写入，请关闭其他 yak 进程后重试')
    }
    throw error
  }
}

const importCVEDatabase = async (filePath, relaunch) => {
  const session = getEngineSession()
  const current = session.current()
  if (!current?.current) throw new Error('请连接本地引擎后再进行离线更新')
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || !/\.(gzip|gz)$/i.test(filePath)) {
    throw new Error('请选择 gzip 或 gz 文件')
  }
  const stats = await fs.promises.stat(filePath)
  if (!stats.isFile() || stats.size === 0 || stats.size > MAX_DB_SIZE) throw new Error('CVE 数据库文件大小或类型无效')

  const home = getYakitHome()
  const target = path.join(home, 'default-cve.db')
  const dir = await fs.promises.mkdtemp(path.join(home, '.cve-import-'))
  const temp = path.join(dir, 'import.db')
  let stopped = false
  let failure
  try {
    let size = 0
    const limit = new Transform({
      transform(chunk, _, callback) {
        size += chunk.length
        callback(size > MAX_DB_SIZE ? new Error('CVE 数据库解压后超过 16GB') : null, chunk)
      },
    })
    try {
      await pipeline(
        fs.createReadStream(filePath),
        zlib.createGunzip(),
        limit,
        fs.createWriteStream(temp, { flags: 'wx' }),
      )
    } catch (error) {
      if (String(error.code).startsWith('Z_')) throw new Error('文件不是有效的 gzip 压缩包或已损坏')
      throw error
    }
    await validateDatabase(temp)
    const active = session.current()
    if (!active?.current || active.id !== current.id || getYakitHome() !== home) {
      throw new Error('引擎连接或数据目录已改变，请重新选择文件')
    }
    await session.withStopped(async () => {
      stopped = true
      await replaceDatabase(target, temp, dir)
    })
  } catch (error) {
    failure = error
  } finally {
    if (!failure?.keepBackup) {
      await fs.promises
        .rm(dir, { recursive: true, force: true })
        .catch((error) => console.warn('CVE import cleanup failed:', error.message))
    }
  }

  if (failure && !stopped) throw failure
  if (failure?.keepBackup) {
    await dialog.showMessageBox({
      type: 'error',
      title: 'CVE 数据库恢复失败',
      message: failure.message,
      detail: '请先恢复备份，再手动重启 Yakit。',
    })
    throw failure
  }
  if (failure) {
    await dialog.showMessageBox({
      type: 'error',
      title: 'CVE 数据库离线更新失败',
      message: failure.message,
      detail: '旧库已保留，引擎已停止，需要重启 Yakit 恢复。',
      buttons: ['重启 Yakit'],
    })
  }
  // 由主进程完成重启，不依赖停止引擎后可能卸载的页面。
  await relaunch()
}

module.exports = (relaunch) => {
  ipcMain.handle('ImportCVEDatabase', async (e, filePath) => {
    assertTrustedAppSender(e, 'ImportCVEDatabase')
    if (importing) throw new Error('正在导入 CVE 数据库，请稍候')
    importing = true
    try {
      await importCVEDatabase(filePath, relaunch)
    } finally {
      importing = false
    }
  })
}
module.exports.VALIDATION_QUERIES = VALIDATION_QUERIES
module.exports.VALIDATION_CODE = VALIDATION_CODE
