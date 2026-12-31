// @vitest-environment node
const { readFileSync } = require('node:fs')
const { runInNewContext } = require('node:vm')
const AdmZip = require('adm-zip')
const axios = require('axios')
const { activateLicenseBatch } = require('../licenseActivationBatch')

const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const binary = 'application/octet-stream'
const payload = {
  company: '示例企业',
  company_version: 'EnpriTrace',
  fileName: '申请码.XLSX',
  file: Uint8Array.from([80, 75, 3, 4, 255, 0, 128]),
}
const resultBytes = readFileSync(new URL('../../assets/导入模板.xlsx', import.meta.url))

// 走真实 Axios 请求和响应转换，适配器只返回本地测试数据。
const request = async (status, type, body, input = payload) => {
  const adapter = vi.fn(async () => ({ status, headers: { 'content-type': type }, data: Buffer.from(body) }))
  const service = axios.create({ adapter })
  service.interceptors.response.use(({ status, data }) => ({ code: status, data }))
  const result = await activateLicenseBatch(input, service)
  expect(adapter).toHaveBeenCalledOnce()
  return { result, config: adapter.mock.calls[0][0] }
}

describe('license/activation/batch', () => {
  it.each([
    ['EnpriTrace', xlsx],
    ['EnpriTraceAgent', binary],
  ])('sends one multipart request for %s and preserves result bytes', async (version, type) => {
    const { result, config } = await request(200, type, resultBytes, {
      ...payload,
      company_version: version,
      url: 'ignored',
      maxUser: 10,
    })
    expect(config).toMatchObject({
      method: 'post',
      url: 'license/activation/batch',
      responseType: 'arraybuffer',
      maxRedirects: 0,
    })
    const body = config.data.getBuffer()
    expect(config.headers['content-length']).toBe(body.length)
    const form = await new Response(body, { headers: config.headers }).formData()
    expect([...form.keys()]).toEqual(['company', 'company_version', 'file'])
    expect(form.get('company')).toBe(payload.company)
    expect(form.get('company_version')).toBe(version)
    expect(form.get('file').name).toBe(payload.fileName)
    expect(new Uint8Array(await form.get('file').arrayBuffer())).toEqual(payload.file)
    expect(result).toEqual({ status: 'success', file: resultBytes })
  })

  it('sends distributed products without company_version, accepting the maximum file size', async () => {
    const { config } = await request(200, binary, resultBytes, {
      ...payload,
      company_version: undefined,
      format: 'legion-v2',
      products: 'ssa,memfit',
      file: new Uint8Array(10 * 1024 * 1024),
    })
    const body = config.data.getBuffer().subarray(0, 1024).toString()
    expect(body).toContain('name="format"\r\n\r\nlegion-v2')
    expect(body).toContain('name="products"\r\n\r\nssa,memfit')
    expect(body).not.toContain('company_version')
  })

  it('treats truncated archives, plain ZIP files and workbooks without sheets as unknown', async () => {
    const zip = new AdmZip()
    zip.addFile('notes.txt', Buffer.from('not a workbook'))
    const noSheets = new AdmZip(resultBytes)
    noSheets.deleteFile('xl/worksheets/sheet1.xml')
    for (const bytes of [
      resultBytes.subarray(0, 8),
      resultBytes.subarray(0, -10),
      zip.toBuffer(),
      noSheets.toBuffer(),
    ]) {
      const { result } = await request(200, xlsx, bytes)
      expect(result).toEqual({ status: 'unknown' })
    }
  })

  it('rejects invalid fields, filenames and file sizes before posting', async () => {
    const service = vi.fn()
    for (const invalid of [
      { company: ' ' },
      { fileName: 'test.xls' },
      { fileName: '../test.xlsx' },
      { fileName: '客户"A".xlsx' },
      { fileName: '客户\\A.xlsx' },
      { fileName: 'test"\r\n.xlsx' },
      { file: 'test.xlsx' },
      { file: new Uint8Array() },
      { file: new Uint8Array(10 * 1024 * 1024 + 1) },
      { company_version: 'Distributed' },
      { format: 'legion-v2', products: 'ssa' },
      { company_version: undefined, format: 'legion-v2', products: '' },
    ]) {
      await expect(activateLicenseBatch({ ...payload, ...invalid }, service)).resolves.toMatchObject({
        status: 'failed',
      })
    }
    expect(service).not.toHaveBeenCalled()
  })

  it.each([
    [209, 'application/json; charset=utf-8'],
    [209, binary],
    [200, 'application/json'],
  ])('reads a JSON error from %i %s', async (code, type) => {
    const { result } = await request(code, type, '{"ok":false,"reason":"申请码超过限制"}')
    expect(result).toEqual({ status: 'failed', reason: '申请码超过限制' })
  })

  it.each([200, 209])('prioritizes authentication codes in HTTP %i JSON responses', async (code) => {
    for (const [businessCode, status] of [
      [401, 'unauthorized'],
      [403, 'forbidden'],
    ]) {
      const body = JSON.stringify({ code: businessCode, ok: false, reason: 'error' })
      const { result } = await request(code, 'application/json', body)
      expect(result).toEqual({ status })
    }
  })

  it.each([200, 209])('keeps explicit HTTP %i failures even without a usable error message', async (code) => {
    for (const [reason, message, expected] of [
      ['', undefined, ''],
      ['   ', ' ', ''],
      ['   ', '额度不足', '额度不足'],
      ['申请码超过限制', '额度不足', '申请码超过限制'],
    ]) {
      const body = JSON.stringify({ ok: false, reason, message })
      const { result } = await request(code, 'application/json', body)
      expect(result).toEqual({ status: 'failed', reason: expected })
    }
  })

  it.each([
    [200, '{"ok":false,"message":"额度不足"}'],
    [209, '{"message":"额度不足"}'],
  ])('uses the message when an HTTP %i business failure has no reason', async (code, body) => {
    const { result } = await request(code, binary, body)
    expect(result).toEqual({ status: 'failed', reason: '额度不足' })
  })

  it.each([
    [401, 'application/json', '{}', 'unauthorized'],
    [403, 'text/html', '', 'forbidden'],
    [500, 'application/json', '{"reason":"failure"}', 'unknown'],
    [200, xlsx, '', 'unknown'],
    [200, binary, '<html>Proxy error</html>', 'unknown'],
    [200, 'text/plain', resultBytes, 'unknown'],
    [209, 'application/json', '{"ok":false,', 'unknown'],
    [209, binary, resultBytes, 'unknown'],
  ])('does not save a non-file response (%i %s)', async (code, type, bytes, status) => {
    const { result } = await request(code, type, bytes)
    expect(result).toEqual({ status })
  })

  it('does not retry or forward network errors to the renderer', async () => {
    const service = vi.fn().mockRejectedValue(new Error('timeout'))
    await expect(activateLicenseBatch(payload, service)).resolves.toEqual({ status: 'unknown' })
    expect(service).toHaveBeenCalledOnce()
  })

  it('rejects an untrusted IPC sender before calling the service', async () => {
    const handlers = new Map()
    const service = vi.fn().mockResolvedValue({ code: 403 })
    const module = { exports: {} }
    runInNewContext(readFileSync(new URL('../api/upload.js', import.meta.url), 'utf8'), {
      module,
      require: (id) => {
        if (id === 'electron') return { ipcMain: { handle: (name, handler) => handlers.set(name, handler) } }
        if (id === '../httpServer') return { service }
        if (id === '../security') return require('../security')
        if (id === '../licenseActivationBatch') return { activateLicenseBatch }
        return {}
      },
    })
    module.exports()
    const activate = handlers.get('license-activation-batch')
    expect(() => activate({ senderFrame: { url: 'https://untrusted.invalid/' } }, payload)).toThrow(
      'untrusted IPC sender for license-activation-batch',
    )
    expect(service).not.toHaveBeenCalled()
    await expect(activate({ senderFrame: { url: 'http://localhost:3000/' } }, payload)).resolves.toEqual({
      status: 'forbidden',
    })
    expect(service).toHaveBeenCalledOnce()
  })
})
