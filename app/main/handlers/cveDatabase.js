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
const runFile = promisify(execFile)

const VALIDATION_QUERIES = Object.freeze({
  integrity: 'PRAGMA quick_check(1)',
  tables: "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('cves', 'cwes')",
  // GetCVE 解析 references 时接受对象或对象数组，旧版官方库中该列为 BLOB。
  cves: `SELECT id, cve, cwe, product, severity, access_vector, access_complexity,
                published_date, last_modified_data, title_zh, description_main, description_main_zh
         FROM cves WHERE deleted_at IS NULL AND trim(cve) <> ''
           AND CASE WHEN json_valid(CAST([references] AS TEXT)) THEN
             json_type(CAST([references] AS TEXT)) = 'object' OR
             (json_type(CAST([references] AS TEXT)) = 'array' AND NOT EXISTS (
               SELECT 1 FROM json_each(CAST([references] AS TEXT)) WHERE type <> 'object'
             ))
           END LIMIT 1`,
  cwes: "SELECT id, id_str, name FROM cwes WHERE trim(id_str) <> '' LIMIT 1",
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
    const { stdout } = await runFile(getLocalYaklangEngine(), ['-c', VALIDATION_CODE], {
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

const assertRegularFile = async (file) => {
  const stat = await fs.promises.lstat(file)
  if (!stat.isFile()) throw new Error('数据库或日志路径不是普通文件：' + file)
}

const databaseFiles = async (target) => {
  const files = []
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const file = target + suffix
    try {
      await assertRegularFile(file)
      files.push(file)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return files
}

// Windows 上 SQLite 打开的文件会阻止重命名，Unix 上需要先检查其他进程的打开句柄。
const checkDatabaseUsage = async (files) => {
  if (process.platform === 'win32' || !files.length) return
  try {
    await runFile('lsof', ['-t', '--', ...files], { timeout: 10000 })
  } catch (error) {
    if (error.code === 1 && !error.stdout && !error.stderr) return
    throw new Error('无法确认 CVE 数据库是否被占用，请检查 lsof 是否可用')
  }
  throw new Error('CVE 数据库被占用，请关闭其他 yak 进程后重试')
}

// 先备份原库和日志，替换失败时原样恢复。恢复失败保留备份，禁止自动重启。
const replaceDatabase = async (target, temp, dir) => {
  const files = await databaseFiles(target)
  await checkDatabaseUsage(files)
  const moved = []
  try {
    for (const from of files) {
      const to = path.join(dir, 'backup.db' + from.slice(target.length))
      await fs.promises.rename(from, to)
      moved.push({ from, to })
      // 占用检查期间路径可能被替换，确保清理时不会递归删除误移入的目录。
      await assertRegularFile(to)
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
  // 同一数据目录下原子创建，只有创建成功的进程可以清理本次导入。
  const dir = path.join(home, '.cve-import-staging')
  try {
    await fs.promises.mkdir(dir, { mode: 0o700 })
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('正在导入 CVE 数据库或上次导入未完成，请检查：' + dir)
    throw error
  }
  const temp = path.join(dir, 'import.db')
  let stopped = false
  let failure
  try {
    await databaseFiles(target)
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
    await importCVEDatabase(filePath, relaunch)
  })
}
module.exports.VALIDATION_QUERIES = VALIDATION_QUERIES
module.exports.VALIDATION_CODE = VALIDATION_CODE
