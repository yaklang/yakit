import { createHmac, createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { run } from './io.mjs'

export const DEFAULT_OSS_BUCKET = 'yaklang'
export const DEFAULT_OSS_ENDPOINT = 'oss-accelerate.aliyuncs.com'

// CRC-64/ECMA-182 (reflected polynomial 0xC96C5795D7870F42, XZ variant) matching Aliyun OSS x-oss-hash-crc64ecma.
const CRC64_POLY_HI = 0xc96c5795 >>> 0
const CRC64_POLY_LO = 0xd7870f42 >>> 0
const CRC64_TABLE_HI = new Uint32Array(256)
const CRC64_TABLE_LO = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let hi = 0
  let lo = i >>> 0
  for (let j = 0; j < 8; j++) {
    const lsb = lo & 1
    lo = ((lo >>> 1) | ((hi & 1) << 31)) >>> 0
    hi = hi >>> 1
    if (lsb) {
      hi = (hi ^ CRC64_POLY_HI) >>> 0
      lo = (lo ^ CRC64_POLY_LO) >>> 0
    }
  }
  CRC64_TABLE_HI[i] = hi
  CRC64_TABLE_LO[i] = lo
}

export function createCrc64Ecma() {
  let hi = 0
  let lo = 0
  return {
    update(buf) {
      let curHi = (hi ^ 0xffffffff) >>> 0
      let curLo = (lo ^ 0xffffffff) >>> 0
      for (let i = 0; i < buf.length; i++) {
        const idx = (curLo ^ buf[i]) & 0xff
        curLo = (((curLo >>> 8) | ((curHi & 0xff) << 24)) ^ CRC64_TABLE_LO[idx]) >>> 0
        curHi = ((curHi >>> 8) ^ CRC64_TABLE_HI[idx]) >>> 0
      }
      hi = (curHi ^ 0xffffffff) >>> 0
      lo = (curLo ^ 0xffffffff) >>> 0
      return this
    },
    digest() {
      return ((BigInt(hi) << 32n) | BigInt(lo)).toString()
    },
  }
}

export function crc64Ecma(buf) {
  return createCrc64Ecma().update(buf).digest()
}

export function resolveOssBucket(env = process.env) {
  return (env.OSS_BUCKET || DEFAULT_OSS_BUCKET).trim()
}

export function resolveOssEndpoint(env = process.env) {
  return (env.OSS_ENDPOINT || DEFAULT_OSS_ENDPOINT)
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
}

export function ossAuthorization({
  keyId,
  keySecret,
  object,
  md5 = '',
  date,
  method = 'PUT',
  contentType = 'application/octet-stream',
  bucket = DEFAULT_OSS_BUCKET,
  subresource = '',
}) {
  const resource = subresource ? `/${bucket}/${object}?${subresource}` : `/${bucket}/${object}`
  const canonical = `${method}\n${md5}\n${contentType}\n${date}\n${resource}`
  const signature = createHmac('sha1', keySecret).update(canonical).digest('base64')
  return `OSS ${keyId}:${signature}`
}

function extractRawOssEtag(headers) {
  return headers.match(/^etag:\s*"?([a-f0-9]{32})"?\s*$/im)?.[1] || ''
}

function extractMultipartOssEtag(headers) {
  return headers.match(/^etag:\s*"?([a-f0-9]{32}-[1-9]\d*)"?\s*$/im)?.[1]?.toLowerCase() || ''
}

function extractOssCrc64(headers) {
  return headers.match(/^x-oss-hash-crc64ecma:\s*(\d+)\s*$/im)?.[1] || ''
}

function extractCompleteMultipartEtag(body, headers) {
  const xmlRaw = extractXmlTag(body, 'ETag')
    .replace(/&quot;/gi, '')
    .replace(/^"+|"+$/g, '')
    .trim()
  if (/^[a-f0-9]{32}-[1-9]\d*$/i.test(xmlRaw)) return xmlRaw.toLowerCase()
  return extractMultipartOssEtag(headers)
}

export function verifyOssEtag(headers, md5) {
  const etag = extractRawOssEtag(headers).toLowerCase()
  if (etag !== Buffer.from(md5, 'base64').toString('hex')) throw new Error('Uploaded OSS object checksum differs')
  return etag
}

// Aliyun OSS multipart ETag calculation differs from AWS S3 and cannot be matched via S3's double-MD5 formula.
// Integrity is enforced via per-part Content-MD5/ETag, authoritative CompleteMultipartUpload ETag, Content-Length,
// and full-file CRC-64/ECMA-182 (x-oss-hash-crc64ecma).
export function verifyMultipartOssEtag(
  headers,
  { expectedEtag = '', expectedPartCount, expectedSizeBytes, expectedCrc64 = '', requireCrc64 = false } = {},
) {
  const etag = extractMultipartOssEtag(headers)
  if (!etag) {
    throw new Error(
      `Uploaded OSS multipart ETag missing or invalid (expected=${expectedEtag || '*-N'}, actual=missing)`,
    )
  }
  if (typeof expectedPartCount === 'number' && !etag.endsWith(`-${expectedPartCount}`)) {
    throw new Error(`Uploaded OSS multipart part count differs (expected=*-${expectedPartCount}, actual=${etag})`)
  }
  if (expectedEtag && etag !== expectedEtag.toLowerCase()) {
    throw new Error(`Uploaded OSS multipart checksum differs (expected=${expectedEtag.toLowerCase()}, actual=${etag})`)
  }
  if (typeof expectedSizeBytes === 'number') {
    const lengthMatch = headers.match(/^content-length:\s*(\d+)\s*$/im)
    if (lengthMatch && Number(lengthMatch[1]) !== expectedSizeBytes) {
      throw new Error(
        `Uploaded OSS object size differs (expected=${expectedSizeBytes}, actual=${Number(lengthMatch[1])})`,
      )
    }
  }
  if (expectedCrc64) {
    const actualCrc64 = extractOssCrc64(headers)
    if (requireCrc64 && !actualCrc64) {
      throw new Error(`Uploaded OSS multipart CRC64 missing (expected=${expectedCrc64}, actual=missing)`)
    }
    if (actualCrc64 && actualCrc64 !== expectedCrc64) {
      throw new Error(`Uploaded OSS multipart CRC64 differs (expected=${expectedCrc64}, actual=${actualCrc64})`)
    }
  }
  return etag
}

function parsePositiveInt(value, fallback) {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback
}

function extractXmlTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'i'))
  return match ? match[1].trim() : ''
}

function isRetryableHttpStatus(status, ossCode) {
  if (status === 408 || status === 429 || (status >= 500 && status <= 599)) return true
  if (status === 403 && (ossCode === 'RequestTimeTooSkewed' || ossCode === 'RequestTimeout')) return true
  return false
}

function isRetryableCurlCode(code) {
  return new Set([6, 7, 16, 18, 28, 35, 52, 55, 56, 92]).has(Number(code))
}

function classifyCurlFailure(error) {
  if (Number(error.code) === 28) {
    return {
      retryable: true,
      reason: 'low-speed circuit breaker or timeout (curl 28)',
    }
  }
  if (isRetryableCurlCode(error.code)) {
    return {
      retryable: true,
      reason: error.message || `curl failed (${error.code})`,
    }
  }
  return {
    retryable: error.code === undefined,
    reason: error.message || `curl failed (${error.code ?? 'unknown'})`,
  }
}

async function readExact(handle, buffer, offset, length) {
  let totalRead = 0
  while (totalRead < length) {
    const { bytesRead } = await handle.read(buffer, totalRead, length - totalRead, offset + totalRead)
    if (bytesRead === 0) break
    totalRead += bytesRead
  }
  if (totalRead !== length) {
    throw new Error(`Unexpected EOF reading upload part: expected ${length} bytes, got ${totalRead}`)
  }
}

async function requestSignedOss({
  execute,
  wait,
  log,
  now,
  curlBin,
  temporary,
  bucket,
  endpoint,
  keyId,
  keySecret,
  object,
  method,
  subresource = '',
  query = '',
  md5 = '',
  contentType = 'application/octet-stream',
  uploadFile = null,
  bodyFile = null,
  emptyBody = false,
  speedLimitBytes = 10240,
  speedTimeSec = 30,
  maxTimeSec = 300,
  maxAttempts = 6,
  label = object,
  verifyResponse = null,
}) {
  const headersFile = path.join(temporary, 'headers')
  const respHeadersFile = path.join(temporary, 'resp-headers')
  const respBodyFile = path.join(temporary, 'resp-body')
  const url = query ? `https://${bucket}.${endpoint}/${object}?${query}` : `https://${bucket}.${endpoint}/${object}`

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const date = now().toUTCString()
    const auth = ossAuthorization({
      keyId,
      keySecret,
      object,
      md5,
      date,
      method,
      contentType,
      bucket,
      subresource,
    })

    const headerLines = [`Date: ${date}`]
    if (contentType) headerLines.push(`Content-Type: ${contentType}`)
    if (md5) headerLines.push(`Content-MD5: ${md5}`)
    if (emptyBody) headerLines.push('Content-Length: 0')
    headerLines.push(`Authorization: ${auth}`)
    await writeFile(headersFile, `${headerLines.join('\n')}\n`, { mode: 0o600 })
    await rm(respHeadersFile, { force: true })
    await rm(respBodyFile, { force: true })

    const args = ['--silent', '--show-error', '--connect-timeout', '15', '--max-time', String(maxTimeSec)]
    if (method === 'HEAD') {
      args.push('--head')
    } else if (uploadFile) {
      args.push(
        '--upload-file',
        uploadFile,
        '--header',
        'Expect:',
        '--speed-limit',
        String(speedLimitBytes),
        '--speed-time',
        String(speedTimeSec),
      )
    } else if (bodyFile) {
      args.push('-X', method, '--data-binary', `@${bodyFile}`, '--header', 'Expect:')
    } else {
      args.push('-X', method)
    }
    args.push(
      '--header',
      `@${headersFile}`,
      '--dump-header',
      respHeadersFile,
      '--output',
      respBodyFile,
      '--write-out',
      '%{http_code}',
      url,
    )

    let httpCode = 0
    try {
      const stdout = await execute(curlBin, args, { capture: true })
      httpCode = Number(String(stdout || '').trim())
    } catch (error) {
      const { retryable, reason } = classifyCurlFailure(error)
      if (retryable && attempt < maxAttempts) {
        const delayMs = Math.min(2000 * attempt, 15000)
        log(
          `[OSS UPLOAD RETRY] ${label} attempt ${attempt}/${maxAttempts} failed (${reason}), retrying in ${Math.round(delayMs / 1000)}s...`,
        )
        await wait(delayMs)
        continue
      }
      throw Object.assign(new Error(`OSS request failed for ${label}: ${reason}`, { cause: error }), { attempt })
    }

    const respHeaders = await readFile(respHeadersFile, 'utf8').catch(() => '')
    const respBody = method === 'HEAD' ? '' : await readFile(respBodyFile, 'utf8').catch(() => '')

    if (httpCode < 200 || httpCode >= 300) {
      const ossCode = extractXmlTag(respBody, 'Code')
      const ossMessage = extractXmlTag(respBody, 'Message')
      const detail = ossCode ? `HTTP ${httpCode} ${ossCode}${ossMessage ? `: ${ossMessage}` : ''}` : `HTTP ${httpCode}`
      const retryable = isRetryableHttpStatus(httpCode, ossCode)
      if (retryable && attempt < maxAttempts) {
        const delayMs = Math.min(2000 * attempt, 15000)
        log(
          `[OSS UPLOAD RETRY] ${label} attempt ${attempt}/${maxAttempts} failed (${detail}), retrying in ${Math.round(delayMs / 1000)}s...`,
        )
        await wait(delayMs)
        continue
      }
      throw Object.assign(new Error(`OSS request failed for ${label}: ${detail}`), {
        httpStatus: httpCode,
        ossCode,
        attempt,
      })
    }

    const result = { status: httpCode, headers: respHeaders, body: respBody }
    if (verifyResponse) {
      try {
        result.verified = verifyResponse(result)
      } catch (error) {
        if (attempt < maxAttempts) {
          const delayMs = Math.min(2000 * attempt, 15000)
          log(
            `[OSS UPLOAD RETRY] ${label} attempt ${attempt}/${maxAttempts} failed (${error.message}), retrying in ${Math.round(delayMs / 1000)}s...`,
          )
          await wait(delayMs)
          continue
        }
        throw error
      }
    }
    return result
  }

  throw new Error(`OSS request exhausted all ${maxAttempts} attempts for ${label}`)
}

// Stream directly from each packaging runner to the existing bucket, without an SDK
// install or a second job downloading every platform's installers. Small files use a
// single MD5-verified PUT; large files use OSS Multipart Upload so transient drops and
// slow links retry only the affected part with a fresh Date signature on every attempt.
export async function uploadOss(file, object, options = {}) {
  const env = options.env || process.env
  const { OSS_KEY_ID: keyId, OSS_KEY_SECRET: keySecret } = env
  if (!keyId || !keySecret) throw new Error('Missing OSS publishing credentials')

  const bucket = options.bucket || resolveOssBucket(env)
  const endpoint = (options.endpoint || resolveOssEndpoint(env))
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
  // Aliyun OSS requires non-final parts to be 100 KB .. 5 GB; clamp env-configured MB to [1, 5120].
  const partSizeMB = Math.min(Math.max(parsePositiveInt(env.OSS_PART_SIZE_MB, 8), 1), 5120)
  const partSizeBytes = options.partSizeBytes ?? partSizeMB * 1024 * 1024
  const multipartThresholdBytes = options.multipartThresholdBytes ?? partSizeBytes
  const speedLimitBytes = options.speedLimitBytes ?? parsePositiveInt(env.OSS_SPEED_LIMIT_BYTES, 10240)
  const speedTimeSec = options.speedTimeSec ?? parsePositiveInt(env.OSS_SPEED_TIME_SEC, 30)
  const partMaxTimeSec = options.partMaxTimeSec ?? parsePositiveInt(env.OSS_PART_MAX_TIME_SEC, 300)
  const maxAttempts = options.maxAttempts ?? parsePositiveInt(env.OSS_UPLOAD_MAX_ATTEMPTS, 6)
  const logIntervalMs = options.logIntervalMs ?? 10000
  const execute = options.execute || run
  const wait = options.wait || delay
  const log = options.log || console.log
  const now = options.now || (() => new Date())
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl'

  const fileSize = (await stat(file)).size
  await mkdir('.release', { recursive: true })
  const temporary = await mkdtemp('.release/oss-')
  const common = {
    execute,
    wait,
    log,
    now,
    curlBin,
    temporary,
    bucket,
    endpoint,
    keyId,
    keySecret,
    object,
    speedLimitBytes,
    speedTimeSec,
    maxAttempts,
  }

  try {
    if (fileSize <= multipartThresholdBytes) {
      const hash = createHash('md5')
      for await (const chunk of createReadStream(file)) hash.update(chunk)
      const md5 = hash.digest('base64')
      await requestSignedOss({
        ...common,
        method: 'PUT',
        md5,
        contentType: 'application/octet-stream',
        uploadFile: file,
        maxTimeSec: Math.max(partMaxTimeSec, 900),
        label: path.basename(file),
        verifyResponse: (resp) => verifyOssEtag(resp.headers, md5),
      })
      const head = await requestSignedOss({
        ...common,
        method: 'HEAD',
        md5: '',
        contentType: 'application/octet-stream',
        maxTimeSec: 60,
        label: `HEAD ${path.basename(file)}`,
        verifyResponse: (resp) => verifyOssEtag(resp.headers, md5),
      })
      return head.verified
    }

    const totalParts = Math.ceil(fileSize / partSizeBytes)
    if (totalParts > 10000) {
      throw new Error(`File requires ${totalParts} parts, exceeding OSS 10000 part limit`)
    }

    const baseName = path.basename(file)
    const totalMB = (fileSize / 1048576).toFixed(1)
    let uploadId = ''
    let completed = false
    let handle = null

    try {
      const initResp = await requestSignedOss({
        ...common,
        method: 'POST',
        subresource: 'uploads',
        query: 'uploads',
        md5: '',
        contentType: 'application/octet-stream',
        emptyBody: true,
        maxTimeSec: 60,
        label: `init ${baseName}`,
      })
      uploadId = extractXmlTag(initResp.body, 'UploadId')
      if (!uploadId) {
        throw new Error(`OSS InitiateMultipartUpload did not return an UploadId for ${baseName}`)
      }

      const encodedUploadId = encodeURIComponent(uploadId)
      // The outer upload lock still covers a single object. Keep large custom
      // parts sequential to avoid multiplying the working set on shared runners.
      const parallelism =
        partSizeBytes > 32 * 1024 * 1024 ? 1 : Math.min(2, parsePositiveInt(env.OSS_PART_CONCURRENCY, 1))
      let completedParts = 0
      const parts = []
      const fileCrc64 = createCrc64Ecma()
      const startedAt = now().getTime()
      let uploadedBytes = 0
      let lastLogAt = 0

      handle = await open(file, 'r')
      // One ordered reader keeps CRC64 deterministic even if PUTs finish out of order.
      async function* readParts() {
        for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
          const offset = (partNumber - 1) * partSizeBytes
          const length = Math.min(partSizeBytes, fileSize - offset)
          const slice = Buffer.allocUnsafe(length)
          await readExact(handle, slice, offset, length)
          fileCrc64.update(slice)
          yield { partNumber, length, slice }
        }
      }
      const source = readParts()
      const sendPart = async (workspace, { partNumber, length, slice }) => {
        const partFile = path.join(workspace, 'part.bin')
        const partMd5Buf = createHash('md5').update(slice).digest()
        const partMd5Base64 = partMd5Buf.toString('base64')
        await writeFile(partFile, slice)

        const partResp = await requestSignedOss({
          ...common,
          temporary: workspace,
          method: 'PUT',
          subresource: `partNumber=${partNumber}&uploadId=${uploadId}`,
          query: `partNumber=${partNumber}&uploadId=${encodedUploadId}`,
          md5: partMd5Base64,
          contentType: 'application/octet-stream',
          uploadFile: partFile,
          maxTimeSec: partMaxTimeSec,
          label: `${baseName} part ${partNumber}/${totalParts}`,
          verifyResponse: (resp) => {
            verifyOssEtag(resp.headers, partMd5Base64)
            // Preserve the exact ETag casing returned by OSS; CompleteMultipartUpload checks it case-sensitively.
            return extractRawOssEtag(resp.headers)
          },
        })

        parts[partNumber - 1] = { partNumber, etag: partResp.verified }
        completedParts++
        uploadedBytes += length

        const currentMs = now().getTime()
        if (
          completedParts === 1 ||
          completedParts === totalParts ||
          totalParts <= 5 ||
          currentMs - lastLogAt >= logIntervalMs
        ) {
          const elapsedSec = Math.max((currentMs - startedAt) / 1000, 0.001)
          const pct = Math.round((uploadedBytes / fileSize) * 100)
          const avgMBs = (uploadedBytes / 1048576 / elapsedSec).toFixed(2)
          log(
            `[OSS UPLOAD] Multipart ${baseName} (${totalMB} MB, ${totalParts} parts): part ${completedParts}/${totalParts} (${pct}%, avg ${avgMBs} MB/s)`,
          )
          lastLogAt = currentMs
        }
      }

      // Each lane owns its request headers, retry payload and response files.
      // Drain active requests before aborting the multipart upload or deleting
      // their workspaces. Never schedule a new part after a permanent error.
      let failure
      const worker = async (_, lane) => {
        try {
          const workspace = path.join(temporary, 'lane-' + lane)
          await mkdir(workspace)
          while (!failure) {
            const next = await source.next()
            if (next.done || failure) break
            await sendPart(workspace, next.value)
          }
        } catch (error) {
          failure ??= error || new Error('OSS part upload failed')
        }
      }
      await Promise.all(Array.from({ length: Math.min(parallelism, totalParts) }, worker))
      if (failure) throw failure

      const expectedCrc64 = fileCrc64.digest()
      const xmlParts = parts
        .map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>"${p.etag}"</ETag></Part>`)
        .join('')
      const completeXml = `<CompleteMultipartUpload>${xmlParts}</CompleteMultipartUpload>`
      const xmlBuf = Buffer.from(completeXml, 'utf8')
      const xmlMd5Base64 = createHash('md5').update(xmlBuf).digest('base64')
      const completeFile = path.join(temporary, 'complete.xml')
      await writeFile(completeFile, xmlBuf)

      let completedEtag = ''
      let recoveredFromNoSuchUpload = false
      try {
        const completeResp = await requestSignedOss({
          ...common,
          method: 'POST',
          subresource: `uploadId=${uploadId}`,
          query: `uploadId=${encodedUploadId}`,
          md5: xmlMd5Base64,
          contentType: 'application/xml',
          bodyFile: completeFile,
          maxTimeSec: 120,
          label: `complete ${baseName}`,
          verifyResponse: (resp) => {
            const etag = extractCompleteMultipartEtag(resp.body, resp.headers)
            if (!etag || !etag.endsWith(`-${totalParts}`)) {
              throw new Error(
                `Uploaded OSS multipart ETag invalid (expected=*-${totalParts}, actual=${etag || 'missing'})`,
              )
            }
            const actualCrc64 = extractOssCrc64(resp.headers)
            if (actualCrc64 && actualCrc64 !== expectedCrc64) {
              throw new Error(`Uploaded OSS multipart CRC64 differs (expected=${expectedCrc64}, actual=${actualCrc64})`)
            }
            return etag
          },
        })
        completedEtag = completeResp.verified
        completed = true
      } catch (error) {
        // If an earlier CompleteMultipartUpload succeeded server-side before TCP dropped,
        // the retry returns 404 NoSuchUpload; verify finalized object strictly via HEAD.
        if (error.attempt > 1 && error.httpStatus === 404 && error.ossCode === 'NoSuchUpload') {
          log(
            `[OSS UPLOAD] CompleteMultipartUpload retry hit 404 NoSuchUpload for ${baseName}; verifying finalized object via HEAD (size=${fileSize}, crc64=${expectedCrc64})`,
          )
          recoveredFromNoSuchUpload = true
          completed = true
        } else {
          throw error
        }
      }

      const head = await requestSignedOss({
        ...common,
        method: 'HEAD',
        md5: '',
        contentType: 'application/octet-stream',
        maxTimeSec: 60,
        label: `HEAD ${baseName}`,
        verifyResponse: (resp) =>
          verifyMultipartOssEtag(resp.headers, {
            expectedEtag: completedEtag,
            expectedPartCount: totalParts,
            expectedSizeBytes: fileSize,
            expectedCrc64,
            requireCrc64: recoveredFromNoSuchUpload,
          }),
      })

      const totalSec = Math.max(Math.round((now().getTime() - startedAt) / 1000), 1)
      const avgMBs = (fileSize / 1048576 / Math.max((now().getTime() - startedAt) / 1000, 0.001)).toFixed(2)
      log(
        `[OSS UPLOAD] Multipart ${baseName} complete (${totalMB} MB, ${totalParts} parts, ${totalSec}s, avg ${avgMBs} MB/s, endpoint=${endpoint}, etag=${head.verified}, crc64=${expectedCrc64})`,
      )
      return head.verified
    } catch (error) {
      if (uploadId && !completed) {
        try {
          await requestSignedOss({
            ...common,
            method: 'DELETE',
            subresource: `uploadId=${uploadId}`,
            query: `uploadId=${encodeURIComponent(uploadId)}`,
            md5: '',
            contentType: '',
            maxTimeSec: 60,
            maxAttempts: 2,
            label: `abort ${baseName}`,
          })
        } catch {}
      }
      throw error
    } finally {
      if (handle) await handle.close().catch(() => {})
    }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}
