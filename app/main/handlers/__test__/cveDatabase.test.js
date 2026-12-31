// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import { createRequire } from 'node:module'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { PassThrough, Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import zlib from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const source = fs.readFileSync(path.resolve('app/main/handlers/cveDatabase.js'), 'utf8')

describe('ImportCVEDatabase', () => {
  let home
  let importDatabase
  let withStopped
  let current
  let showMessageBox
  let rename
  let relaunch
  let validate
  let lsof
  let runtime
  let stubs
  let validationQueries
  let validationCode
  let database

  const file = (name) => path.join(home, name)
  const target = () => file('default-cve.db')
  const importDirs = () => fs.readdirSync(home).filter((name) => name.startsWith('.cve-import-'))
  const expectOld = () => {
    expect(fs.readFileSync(target(), 'utf8')).toBe('old')
    expect(fs.readFileSync(target() + '-wal', 'utf8')).toBe('old-wal')
  }

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-cve-'))
    fs.writeFileSync(target(), 'old')
    fs.writeFileSync(target() + '-wal', 'old-wal')

    const db = new DatabaseSync(file('fixture.db'))
    db.exec(`
      CREATE TABLE cves(id INTEGER PRIMARY KEY, deleted_at DATETIME, cve TEXT, cwe TEXT, product TEXT,
        severity TEXT, access_vector TEXT, access_complexity TEXT, published_date DATETIME, last_modified_data DATETIME,
        title_zh TEXT, description_main TEXT, description_main_zh TEXT, [references] BLOB);
      CREATE TABLE cwes(id INTEGER PRIMARY KEY, id_str TEXT, name TEXT);
      INSERT INTO cwes VALUES (1,'1','Test fixture');
      INSERT INTO cves(cve,cwe,product,severity,access_vector,access_complexity,published_date,last_modified_data,
        description_main,[references]) VALUES ('CVE-2026-0001','1','Test fixture','LOW','LOCAL','LOW',
        '2026-01-01','2026-01-01','Test fixture',CAST('[]' AS BLOB));
    `)
    db.close()
    database = fs.readFileSync(file('fixture.db'))
    fs.writeFileSync(file('import.gzip'), zlib.gzipSync(database))

    let handler
    current = vi.fn(() => ({ id: 'local', current: true }))
    withStopped = vi.fn((work) => work())
    showMessageBox = vi.fn().mockResolvedValue({ response: 0 })
    relaunch = vi.fn().mockResolvedValue(undefined)
    rename = vi.fn(fs.promises.rename)
    runtime = { platform: 'linux', env: {} }
    lsof = vi.fn().mockRejectedValue({ code: 1, stdout: '', stderr: '' })
    // Test the real gzip/file lifecycle; the separate Yak process is replaced by
    // a read-only SQLite validator over the actual extracted fixture.
    validate = vi.fn(async (_, args, opts) => {
      expect(args[0]).toBe('-c')
      expect(args[1]).toBe(validationCode)
      expect(opts.env.YAKIT_CVE_IMPORT_URI).toMatch(/\?mode=ro&immutable=1$/)
      const filename = fileURLToPath(opts.env.YAKIT_CVE_IMPORT_URI)
      expect(opts.env.YAKIT_HOME).toBe(path.join(path.dirname(filename), 'validator-home'))
      const db = new DatabaseSync(filename, { readOnly: true })
      try {
        if (db.prepare(validationQueries.integrity).get().quick_check !== 'ok') throw new Error('integrity')
        if (db.prepare(validationQueries.tables).all().length !== 2) throw new Error('missing tables')
        if (!db.prepare(validationQueries.cves).get()) throw new Error('empty cves')
        if (!db.prepare(validationQueries.cwes).get()) throw new Error('empty cwes')
        return { stdout: 'CVE_DATABASE_OK\n' }
      } finally {
        db.close()
      }
    })
    stubs = {
      zlib: { ...zlib },
      electron: { ipcMain: { handle: (_, fn) => (handler = fn) }, dialog: { showMessageBox } },
      fs: { ...fs, promises: { ...fs.promises, rename } },
      child_process: { execFile: (cmd, ...args) => (cmd === 'lsof' ? lsof(...args) : validate(cmd, ...args)) },
      util: { promisify: (fn) => fn },
      '../filePath': { getYakitHome: () => home, getLocalYaklangEngine: () => file('yak.exe') },
      '../security': { assertTrustedAppSender: vi.fn() },
      './utils/engineSessionRuntime': { getEngineSession: () => ({ current, withStopped }) },
    }
    const context = {
      module: { exports: {} },
      require: (id) => stubs[id] ?? require(id),
      Buffer,
      process: runtime,
      console,
    }
    vm.runInNewContext(source, context)
    validationQueries = context.module.exports.VALIDATION_QUERIES
    validationCode = context.module.exports.VALIDATION_CODE
    context.module.exports(relaunch)
    importDatabase = (name) => handler({}, file(name))
  })

  afterEach(() => fs.rmSync(home, { recursive: true, force: true }))

  const updateFixture = (sql) => {
    const db = new DatabaseSync(file('fixture.db'))
    db.exec(sql)
    db.close()
    fs.writeFileSync(file('import.gzip'), zlib.gzipSync(fs.readFileSync(file('fixture.db'))))
  }

  it('validates the actual SQLite file before stopping, replaces the old database and restarts', async () => {
    await importDatabase('import.gzip')
    expect(validate).toHaveBeenCalledTimes(1)
    expect(withStopped).toHaveBeenCalledTimes(1)
    expect(validate.mock.invocationCallOrder[0]).toBeLessThan(withStopped.mock.invocationCallOrder[0])
    expect(fs.readFileSync(target())).toEqual(database)
    expect(fs.existsSync(target() + '-wal')).toBe(false)
    expect(importDirs()).toEqual([])
    expect(relaunch).toHaveBeenCalledTimes(1)
  })

  it('keeps the Yak validation script aligned with the exported SQL queries', () => {
    expect(validationQueries.integrity).toBe('PRAGMA quick_check(1)')
    for (const query of Object.values(validationQueries)) expect(validationCode).toContain(JSON.stringify(query))
    expect(validationCode).toContain('db.OpenDatabase("sqlite3", os.Getenv("YAKIT_CVE_IMPORT_URI"))~')
    expect(validationCode).toContain('defer conn.Close()')
    expect(validationCode).toContain('assert len(result) == 1 && string(result[0]["quick_check"]) == "ok"')
    expect(validationCode).toContain('assert len(tables) == 2')
    expect(validationCode).toContain('assert len(cves) > 0 && len(cwes) > 0')
    expect(validationCode).toContain('println("CVE_DATABASE_OK")')
  })

  it('also imports when no previous database exists', async () => {
    fs.unlinkSync(target())
    fs.unlinkSync(target() + '-wal')
    await importDatabase('import.gzip')
    expect(fs.readFileSync(target())).toEqual(database)
    expect(lsof).not.toHaveBeenCalled()
    expect(relaunch).toHaveBeenCalledTimes(1)
  })

  it('accepts the legacy reference object format', async () => {
    updateFixture(`UPDATE cves SET [references] = '{"reference_data":[]}'`)
    await importDatabase('import.gzip')
    expect(relaunch).toHaveBeenCalledTimes(1)
  })

  it.each([
    'UPDATE cves SET [references] = NULL',
    "UPDATE cves SET [references] = 'invalid'",
    "UPDATE cves SET [references] = '[1]'",
    "UPDATE cves SET cve = ''",
    "UPDATE cves SET deleted_at = '2026-01-01'",
    "UPDATE cwes SET id_str = ''",
  ])('rejects unusable records before stopping: %s', async (sql) => {
    updateFixture(sql)
    await expect(importDatabase('import.gzip')).rejects.toThrow('校验失败')
    expect(withStopped).not.toHaveBeenCalled()
    expectOld()
    expect(importDirs()).toEqual([])
  })

  it.each(['timeout', 'missing success marker'])('keeps the old database on validator %s', async (failure) => {
    if (failure === 'timeout') validate.mockRejectedValueOnce(new Error('ETIMEDOUT'))
    else validate.mockResolvedValueOnce({ stdout: 'not CVE_DATABASE_OK' })
    await expect(importDatabase('import.gzip')).rejects.toThrow('校验失败')
    expect(withStopped).not.toHaveBeenCalled()
    expectOld()
    expect(importDirs()).toEqual([])
  })

  it('limits decompressed bytes before validation without writing 16 GiB to disk', async () => {
    const chunk = Buffer.alloc(16 * 1024 ** 2)
    stubs.fs.createReadStream = () => Readable.from(Array(1025).fill(chunk))
    stubs.zlib.createGunzip = () => new PassThrough()
    stubs.fs.createWriteStream = () => new Writable({ write: (_, __, done) => done() })
    await expect(importDatabase('import.gzip')).rejects.toThrow('解压后超过 16GB')
    expect(validate).not.toHaveBeenCalled()
    expect(withStopped).not.toHaveBeenCalled()
    expectOld()
    expect(importDirs()).toEqual([])
  })

  it.each(['', '-journal', '-wal', '-shm'])('preserves directories named default-cve.db%s', async (suffix) => {
    const dir = target() + suffix
    fs.rmSync(dir, { force: true })
    fs.mkdirSync(dir)
    const sentinel = path.join(dir, 'keep.txt')
    fs.writeFileSync(sentinel, 'keep')
    await expect(importDatabase('import.gzip')).rejects.toThrow('不是普通文件')
    expect(fs.readFileSync(sentinel, 'utf8')).toBe('keep')
    expect(withStopped).not.toHaveBeenCalled()
    expect(rename).not.toHaveBeenCalled()
    expect(importDirs()).toEqual([])
  })

  it('rechecks files created while stopping the engine', async () => {
    withStopped.mockImplementationOnce((work) => {
      fs.mkdirSync(target() + '-shm')
      return work()
    })
    await importDatabase('import.gzip')
    expect(rename).not.toHaveBeenCalled()
    expect(fs.statSync(target() + '-shm').isDirectory()).toBe(true)
    expectOld()
  })

  it('rolls back a directory substituted during the usage check', async () => {
    const wal = target() + '-wal'
    lsof.mockImplementationOnce(async () => {
      fs.unlinkSync(wal)
      fs.mkdirSync(wal)
      fs.writeFileSync(path.join(wal, 'keep.txt'), 'keep')
      throw Object.assign(new Error('no open files'), { code: 1, stdout: '', stderr: '' })
    })
    await importDatabase('import.gzip')
    expect(fs.readFileSync(target(), 'utf8')).toBe('old')
    expect(fs.readFileSync(path.join(wal, 'keep.txt'), 'utf8')).toBe('keep')
    expect(importDirs()).toEqual([])
  })

  it.each(['linux', 'darwin'])('blocks external database users on %s after the managed engine stops', async (os) => {
    runtime.platform = os
    lsof.mockResolvedValueOnce({ stdout: '1234' })
    await importDatabase('import.gzip')
    expect(lsof).toHaveBeenCalledWith(['-t', '--', target(), target() + '-wal'], expect.anything())
    expect(lsof.mock.invocationCallOrder[0]).toBeGreaterThan(withStopped.mock.invocationCallOrder[0])
    expect(rename).not.toHaveBeenCalled()
    expect(showMessageBox).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('被占用') }))
    expectOld()
    expect(relaunch).toHaveBeenCalledTimes(1)
  })

  it('does not replace files when the occupancy check fails', async () => {
    lsof.mockRejectedValueOnce({ code: 'ENOENT' })
    await importDatabase('import.gzip')
    expect(rename).not.toHaveBeenCalled()
    expectOld()
  })

  it('reports Windows sharing violations and keeps the original files', async () => {
    runtime.platform = 'win32'
    rename.mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }))
    await importDatabase('import.gzip')
    expect(lsof).not.toHaveBeenCalled()
    expect(showMessageBox).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('被占用') }))
    expectOld()
  })

  it('leaves another process or interrupted import staging directory intact', async () => {
    const dir = file('.cve-import-staging')
    fs.mkdirSync(dir)
    const backup = path.join(dir, 'backup.db')
    fs.writeFileSync(backup, 'backup')
    await expect(importDatabase('import.gzip')).rejects.toThrow('正在导入')
    expect(fs.readFileSync(backup, 'utf8')).toBe('backup')
    expect(withStopped).not.toHaveBeenCalled()
    expectOld()
  })

  it('restores the old database and WAL when the final replacement fails', async () => {
    rename.mockImplementation(async (from, to) => {
      if (path.basename(from) === 'import.db' && to === target())
        throw Object.assign(new Error('busy'), { code: 'EBUSY' })
      return fs.promises.rename(from, to)
    })
    await importDatabase('import.gzip')
    expectOld()
    expect(showMessageBox).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
    expect(relaunch).toHaveBeenCalledTimes(1)
    expect(importDirs()).toEqual([])
  })

  it('keeps the recovery directory and does not restart if rollback itself fails', async () => {
    rename.mockImplementation(async (from, to) => {
      if (to === target() && ['import.db', 'backup.db'].includes(path.basename(from))) {
        throw Object.assign(new Error('busy'), { code: 'EBUSY' })
      }
      return fs.promises.rename(from, to)
    })
    await expect(importDatabase('import.gzip')).rejects.toThrow('恢复失败')
    expect(importDirs()).toHaveLength(1)
    expect(fs.readFileSync(path.join(home, importDirs()[0], 'backup.db'), 'utf8')).toBe('old')
    expect(fs.readFileSync(target() + '-wal', 'utf8')).toBe('old-wal')
    expect(relaunch).not.toHaveBeenCalled()
  })

  it.each([
    ['not gzip', () => Buffer.from('plain text'), 'gzip'],
    ['truncated gzip', () => zlib.gzipSync(database).subarray(0, 20), 'gzip'],
    ['fake SQLite header', () => zlib.gzipSync('SQLite format 3\0not a database'), '校验失败'],
  ])('rejects %s without stopping the engine or touching the original files', async (_, content, message) => {
    fs.writeFileSync(file('bad.gzip'), content())
    await expect(importDatabase('bad.gzip')).rejects.toThrow(message)
    expect(withStopped).not.toHaveBeenCalled()
    expect(relaunch).not.toHaveBeenCalled()
    expectOld()
    expect(importDirs()).toEqual([])
  })

  it('rejects without dialog or restart when another operation blocks withStopped', async () => {
    current
      .mockReturnValueOnce({ id: 'local', current: true })
      .mockReturnValueOnce({ id: 'local', current: true })
      .mockReturnValueOnce(null)
    withStopped.mockRejectedValueOnce(new Error('Engine operation already in progress'))
    await expect(importDatabase('import.gzip')).rejects.toThrow('Engine operation already in progress')
    expect(showMessageBox).not.toHaveBeenCalled()
    expect(relaunch).not.toHaveBeenCalled()
    expect(importDirs()).toEqual([])
    expectOld()
  })

  it('rejects a valid SQLite file with unrelated tables', async () => {
    const other = new DatabaseSync(file('other.db'))
    other.exec('CREATE TABLE notes(id INTEGER)')
    other.close()
    fs.writeFileSync(file('other.gzip'), zlib.gzipSync(fs.readFileSync(file('other.db'))))
    await expect(importDatabase('other.gzip')).rejects.toThrow('校验失败')
    expectOld()
    expect(withStopped).not.toHaveBeenCalled()
  })

  it('rejects incomplete CVE tables', async () => {
    const partial = new DatabaseSync(file('partial.db'))
    partial.exec(
      "CREATE TABLE cves(cve TEXT,last_modified_data TEXT); INSERT INTO cves VALUES ('fixture','2026-01-01'); CREATE TABLE cwes(id_str TEXT); INSERT INTO cwes VALUES ('fixture')",
    )
    partial.close()
    fs.writeFileSync(file('partial.gzip'), zlib.gzipSync(fs.readFileSync(file('partial.db'))))
    await expect(importDatabase('partial.gzip')).rejects.toThrow('校验失败')
    expectOld()
    expect(withStopped).not.toHaveBeenCalled()
  })

  it('rejects a remote connection and a changed local session before stopping', async () => {
    current.mockReturnValueOnce(null)
    await expect(importDatabase('import.gzip')).rejects.toThrow('本地引擎')
    current.mockReturnValueOnce({ id: 'local', current: true }).mockReturnValueOnce({ id: 'new', current: true })
    await expect(importDatabase('import.gzip')).rejects.toThrow('引擎连接')
    expect(withStopped).not.toHaveBeenCalled()
    expectOld()
  })

  it('rejects a second import without removing the first import staging files', async () => {
    let ready
    let release
    const reached = new Promise((resolve) => (ready = resolve))
    const gate = new Promise((resolve) => (release = resolve))
    withStopped.mockImplementationOnce(async (work) => {
      ready()
      await gate
      return work()
    })
    const first = importDatabase('import.gzip')
    await reached
    try {
      await expect(importDatabase('import.gzip')).rejects.toThrow('正在导入')
      expect(importDirs()).toHaveLength(1)
    } finally {
      release()
      await first
    }
    expect(fs.readFileSync(target())).toEqual(database)
    expect(relaunch).toHaveBeenCalledTimes(1)
    expect(importDirs()).toEqual([])
  })
})
