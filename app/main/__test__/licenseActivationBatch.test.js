// @vitest-environment node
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
const resultBytes = Buffer.from([80, 75, 3, 4, 0, 129, 255, 42])

// 走真实 Axios 请求和响应转换，适配器只返回内存中的合成数据。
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

  it('rejects invalid fields, filenames and file sizes before posting', async () => {
    const service = vi.fn()
    for (const invalid of [
      { company: ' ' },
      { fileName: 'test.xls' },
      { fileName: '../test.xlsx' },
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

  it.each([
    [401, 'application/json', '{}', 'unauthorized'],
    [403, 'text/html', '', 'forbidden'],
    [500, 'application/json', '{"reason":"failure"}', 'unknown'],
    [200, xlsx, '', 'unknown'],
    [200, binary, '<html>Proxy error</html>', 'unknown'],
    [200, 'text/plain', resultBytes, 'unknown'],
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
})
