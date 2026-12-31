const FormData = require('form-data')
const { isUint8Array } = require('node:util/types')

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const MAX_BYTES = 10 * 1024 * 1024
const ZIP_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04])

const validVersion = ({ company_version, format, products }) => {
  if (format === 'legion-v2') {
    return company_version === undefined && typeof products === 'string' && products.split(',').every((v) => v.trim())
  }
  return format === undefined && products === undefined && ['EnpriTrace', 'EnpriTraceAgent'].includes(company_version)
}

// service 的响应拦截器只保留状态和数据，在此之前区分文件和 JSON 业务错误。
const parseResponse = (data, headers) => {
  const type = headers['content-type']?.split(';')[0].trim().toLowerCase()
  if ((type === XLSX || type === 'application/octet-stream') && data.subarray(0, 4).equals(ZIP_HEADER)) {
    return data
  }
  try {
    return JSON.parse(data.toString('utf8').trim()) ?? {}
  } catch {
    return {}
  }
}

const activateLicenseBatch = async (params, service) => {
  const { company, file, fileName, company_version, format, products } = params || {}
  if (
    typeof company !== 'string' ||
    !company.trim() ||
    typeof fileName !== 'string' ||
    !/^[^"\\/\r\n\0]+\.xlsx$/i.test(fileName) ||
    !isUint8Array(file) ||
    !file.byteLength ||
    file.byteLength > MAX_BYTES ||
    !validVersion(params)
  ) {
    return { status: 'failed', reason: '' }
  }

  const form = new FormData()
  form.append('company', company)
  if (format === 'legion-v2') {
    form.append('format', format)
    form.append('products', products)
  } else {
    form.append('company_version', company_version)
  }
  form.append('file', Buffer.from(file.buffer, file.byteOffset, file.byteLength), {
    filename: fileName,
    contentType: XLSX,
  })

  try {
    const { code, data } = await service({
      method: 'post',
      url: 'license/activation/batch',
      data: form,
      headers: form.getHeaders({ 'Content-Length': form.getLengthSync() }),
      responseType: 'arraybuffer',
      transformResponse: parseResponse,
      timeout: 120_000,
      maxRedirects: 0,
    })
    if (code === 401 || data?.code === 401) return { status: 'unauthorized' }
    if (code === 403 || data?.code === 403) return { status: 'forbidden' }
    if (code === 200 && Buffer.isBuffer(data)) return { status: 'success', file: data }
    if (code === 209 || (code === 200 && (data?.ok === false || data?.reason))) {
      const reason = data?.reason || data?.message
      if (typeof reason === 'string' && reason.trim()) return { status: 'failed', reason }
    }
  } catch {
    // 超时、断网时服务端可能已扣减额度，不能自动重试。
  }
  return { status: 'unknown' }
}

module.exports = { activateLicenseBatch }
