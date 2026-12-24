// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_OSS_BUCKET,
  DEFAULT_OSS_ENDPOINT,
  crc64Ecma,
  createCrc64Ecma,
  ossAuthorization,
  resolveOssBucket,
  resolveOssEndpoint,
  uploadOss,
  verifyMultipartOssEtag,
} from '../../../scripts/release/oss.mjs'

const originalCwd = process.cwd()
const tempDirs = []

async function makeWorkspace() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'yakit-oss-test-'))
  tempDirs.push(dir)
  process.chdir(dir)
  return dir
}

function md5Buf(data) {
  return createHash('md5').update(data).digest()
}

function parseHeaders(raw) {
  const map = {}
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx > 0) map[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim()
  }
  return map
}

async function readCurlRequestMeta(args) {
  const url = args[args.length - 1]
  const dumpIdx = args.indexOf('--dump-header')
  const outIdx = args.indexOf('--output')
  const headerArgIdx = args.findIndex((a, i) => a === '--header' && args[i + 1]?.startsWith('@'))
  const uploadIdx = args.indexOf('--upload-file')
  const dataIdx = args.indexOf('--data-binary')
  const headersRaw = headerArgIdx >= 0 ? await readFile(args[headerArgIdx + 1].slice(1), 'utf8') : ''
  const payload = uploadIdx >= 0 ? await readFile(args[uploadIdx + 1]) : null
  const body = dataIdx >= 0 ? await readFile(args[dataIdx + 1].slice(1), 'utf8') : ''
  return {
    url,
    dumpFile: dumpIdx >= 0 ? args[dumpIdx + 1] : null,
    outFile: outIdx >= 0 ? args[outIdx + 1] : null,
    headers: parseHeaders(headersRaw),
    payload,
    body,
    isHead: args.includes('--head'),
    method: args.includes('--head')
      ? 'HEAD'
      : args.indexOf('-X') >= 0
        ? args[args.indexOf('-X') + 1]
        : uploadIdx >= 0
          ? 'PUT'
          : 'GET',
  }
}

afterEach(async () => {
  process.chdir(originalCwd)
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('OSS endpoint, bucket, CRC64, and authorization helpers', () => {
  it('resolves defaults and strips scheme/trailing slashes from custom OSS_ENDPOINT', () => {
    expect(resolveOssBucket({})).toBe(DEFAULT_OSS_BUCKET)
    expect(resolveOssEndpoint({})).toBe(DEFAULT_OSS_ENDPOINT)
    expect(resolveOssBucket({ OSS_BUCKET: ' custom-bucket ' })).toBe('custom-bucket')
    expect(resolveOssEndpoint({ OSS_ENDPOINT: 'https://oss-cn-beijing.aliyuncs.com///' })).toBe(
      'oss-cn-beijing.aliyuncs.com',
    )
  })

  it('computes CRC-64/ECMA-182 matching official ECMA-182 and real Aliyun OSS vectors', () => {
    expect(crc64Ecma(Buffer.from('123456789'))).toBe('11051210869376104954')
    expect(crc64Ecma(Buffer.from('0.0.7\n'))).toBe('4118114504023822709')
    const inc = createCrc64Ecma()
    inc.update(Buffer.from('1234')).update(Buffer.from('56789'))
    expect(inc.digest()).toBe('11051210869376104954')
  })

  it('signs subresource and empty DELETE content-type accurately', () => {
    const authInit = ossAuthorization({
      keyId: 'k',
      keySecret: 's',
      object: 'yak/1.4.9/Yakit.dmg',
      md5: '',
      date: 'Tue, 03 Nov 2026 00:00:00 GMT',
      method: 'POST',
      contentType: 'application/octet-stream',
      subresource: 'uploads',
    })
    expect(authInit).toMatch(/^OSS k:[A-Za-z0-9+/=]+$/)

    const authPart = ossAuthorization({
      keyId: 'k',
      keySecret: 's',
      object: 'yak/1.4.9/Yakit.dmg',
      md5: '1B2M2Y8AsgTpgAmY7PhCfg==',
      date: 'Tue, 03 Nov 2026 00:00:00 GMT',
      method: 'PUT',
      subresource: 'partNumber=1&uploadId=ABC',
    })
    expect(authPart).not.toBe(
      ossAuthorization({
        keyId: 'k',
        keySecret: 's',
        object: 'yak/1.4.9/Yakit.dmg',
        md5: '1B2M2Y8AsgTpgAmY7PhCfg==',
        date: 'Tue, 03 Nov 2026 00:00:00 GMT',
        method: 'PUT',
      }),
    )

    const authDelete = ossAuthorization({
      keyId: 'k',
      keySecret: 's',
      object: 'yak/1.4.9/Yakit.dmg',
      md5: '',
      date: 'Tue, 03 Nov 2026 00:00:00 GMT',
      method: 'DELETE',
      contentType: '',
      subresource: 'uploadId=ABC',
    })
    expect(authDelete).toMatch(/^OSS k:[A-Za-z0-9+/=]+$/)
  })

  it('validates Aliyun OSS multipart ETag, part count, Content-Length, and x-oss-hash-crc64ecma', () => {
    // Aliyun OSS server-computed multipart ETag (not S3 double-MD5).
    const ossEtag = '08e8617d96bb0c9f1527326bc100032a-2'
    const crc = crc64Ecma(Buffer.from('part-onepart-two'))
    const okHeaders = [
      'HTTP/1.1 200 OK',
      `ETag: "${ossEtag.toUpperCase()}"`,
      'Content-Length: 16',
      `x-oss-hash-crc64ecma: ${crc}`,
      '',
    ].join('\r\n')
    expect(
      verifyMultipartOssEtag(okHeaders, {
        expectedEtag: ossEtag,
        expectedPartCount: 2,
        expectedSizeBytes: 16,
        expectedCrc64: crc,
      }),
    ).toBe(ossEtag)

    expect(() =>
      verifyMultipartOssEtag(`ETag: "${ossEtag}"\r\nContent-Length: 99\r\n`, {
        expectedEtag: ossEtag,
        expectedPartCount: 2,
        expectedSizeBytes: 16,
      }),
    ).toThrow(/size differs.*expected=16.*actual=99/)

    expect(() =>
      verifyMultipartOssEtag(`ETag: "${ossEtag}"\r\nContent-Length: 16\r\nx-oss-hash-crc64ecma: 12345\r\n`, {
        expectedEtag: ossEtag,
        expectedPartCount: 2,
        expectedSizeBytes: 16,
        expectedCrc64: crc,
      }),
    ).toThrow(/CRC64 differs.*expected=.*actual=12345/)

    expect(() =>
      verifyMultipartOssEtag(`ETag: "${'b'.repeat(32)}-2"\r\nContent-Length: 16\r\n`, {
        expectedEtag: ossEtag,
        expectedPartCount: 2,
        expectedSizeBytes: 16,
      }),
    ).toThrow(/checksum differs.*expected=.*actual=/)

    expect(() =>
      verifyMultipartOssEtag(`ETag: "${'b'.repeat(32)}-3"\r\nContent-Length: 16\r\n`, {
        expectedPartCount: 2,
        expectedSizeBytes: 16,
      }),
    ).toThrow(/part count differs/)
  })
})

describe('uploadOss single PUT and Multipart Upload', () => {
  it('uses custom OSS_ENDPOINT and refreshes Date/Authorization after low-speed curl 28 retry', async () => {
    const dir = await makeWorkspace()
    const file = path.join(dir, 'small.txt')
    const data = Buffer.from('hello-oss-small-file')
    await writeFile(file, data)
    const expectedEtag = md5Buf(data).toString('hex')

    let tick = Date.parse('2026-12-21T06:00:00.000Z')
    const seenPut = []
    const logs = []
    let putCount = 0

    const execute = vi.fn(async (_cmd, args) => {
      const req = await readCurlRequestMeta(args)
      if (req.method === 'PUT') {
        seenPut.push({ url: req.url, headers: req.headers, args })
        putCount += 1
        if (putCount === 1) {
          throw Object.assign(new Error('Operation too slow'), { code: 28 })
        }
        await writeFile(req.dumpFile, `HTTP/1.1 200 OK\r\nETag: "${expectedEtag}"\r\n\r\n`)
        await writeFile(req.outFile, '')
        return '200'
      }
      if (req.method === 'HEAD') {
        expect(req.url).toBe('https://yaklang.oss-cn-beijing.aliyuncs.com/yak/1.4.9/small.txt')
        await writeFile(req.dumpFile, `HTTP/1.1 200 OK\r\nETag: "${expectedEtag}"\r\n\r\n`)
        await writeFile(req.outFile, '')
        return '200'
      }
      throw new Error(`Unexpected request: ${req.method} ${req.url}`)
    })

    const etag = await uploadOss(file, 'yak/1.4.9/small.txt', {
      env: {
        OSS_KEY_ID: 'ak',
        OSS_KEY_SECRET: 'sk',
        OSS_ENDPOINT: 'https://oss-cn-beijing.aliyuncs.com/',
      },
      execute,
      wait: vi.fn().mockResolvedValue(),
      log: (m) => logs.push(m),
      now: () => {
        const d = new Date(tick)
        tick += 10 * 60 * 1000
        return d
      },
      partSizeBytes: 1024,
    })

    expect(etag).toBe(expectedEtag)
    expect(seenPut).toHaveLength(2)
    expect(seenPut[0].url).toBe('https://yaklang.oss-cn-beijing.aliyuncs.com/yak/1.4.9/small.txt')
    expect(seenPut[0].args).toContain('--speed-limit')
    expect(seenPut[0].args).toContain('--speed-time')
    expect(seenPut[0].headers.date).not.toBe(seenPut[1].headers.date)
    expect(seenPut[0].headers.authorization).not.toBe(seenPut[1].headers.authorization)
    expect(logs.some((m) => m.includes('[OSS UPLOAD RETRY]') && m.includes('low-speed circuit breaker'))).toBe(true)
  })

  it.each([1, 2, 8])('keeps part order and checksums with OSS_PART_CONCURRENCY=%i', async (requested) => {
    const dir = await makeWorkspace()
    const file = path.join(dir, 'Yakit-1.4.9.dmg')
    const partSize = 100
    const p1 = Buffer.alloc(partSize, 0x41)
    const p2 = Buffer.alloc(partSize, 0x42)
    const p3 = Buffer.alloc(40, 0x43)
    const full = Buffer.concat([p1, p2, p3])
    await writeFile(file, full)

    const partBufs = [md5Buf(p1), md5Buf(p2), md5Buf(p3)]
    const expectedCrc64 = crc64Ecma(full)
    // Intentionally NOT equal to S3's double-MD5 formula, mirroring real Aliyun OSS behavior.
    const ossFinalEtag = '685260aa113451a01acd17d334523dd2-3'
    const calls = []
    let inFlight = 0
    let peak = 0
    const finished = []
    let unblock
    const laterPartSent = new Promise((resolve) => {
      unblock = resolve
    })
    const logs = []
    let clock = Date.parse('2026-12-21T06:00:00.000Z')

    const execute = vi.fn(async (_cmd, args) => {
      const req = await readCurlRequestMeta(args)
      calls.push({ method: req.method, url: req.url, headers: req.headers, body: req.body })

      if (req.method === 'POST' && req.url.endsWith('?uploads')) {
        await writeFile(req.dumpFile, 'HTTP/1.1 200 OK\r\n\r\n')
        await writeFile(
          req.outFile,
          '<InitiateMultipartUploadResult><UploadId>UP123</UploadId></InitiateMultipartUploadResult>',
        )
        return '200'
      }
      if (req.method === 'PUT') {
        const match = req.url.match(/partNumber=(\d+)&uploadId=UP123/)
        expect(match).not.toBeNull()
        const idx = Number(match[1]) - 1
        inFlight++
        peak = Math.max(peak, inFlight)
        if (requested > 1 && idx === 0) await laterPartSent
        expect(md5Buf(req.payload)).toEqual(partBufs[idx])
        expect(req.headers['content-md5']).toBe(partBufs[idx].toString('base64'))
        finished.push(idx + 1)
        inFlight--
        if (idx === 2) unblock()
        // Real Aliyun OSS UploadPart returns uppercase hex ETags.
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${partBufs[idx].toString('hex').toUpperCase()}"\r\n\r\n`,
        )
        await writeFile(req.outFile, '')
        return '200'
      }
      if (req.method === 'POST' && req.url.includes('?uploadId=UP123')) {
        expect(finished).toEqual(requested > 1 ? [2, 3, 1] : [1, 2, 3])
        expect(peak).toBe(Math.min(requested, 2))
        expect(req.body.match(/<PartNumber>\d+/g)).toEqual(['<PartNumber>1', '<PartNumber>2', '<PartNumber>3'])
        for (let i = 0; i < 3; i++) {
          const expectedUpper = partBufs[i].toString('hex').toUpperCase()
          if (!req.body.includes(`<PartNumber>${i + 1}</PartNumber><ETag>"${expectedUpper}"</ETag>`)) {
            await writeFile(req.dumpFile, 'HTTP/1.1 400 Bad Request\r\n\r\n')
            await writeFile(req.outFile, '<Error><Code>InvalidPart</Code><Message>ETag case mismatch</Message></Error>')
            return '400'
          }
        }
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${ossFinalEtag.toUpperCase()}"\r\nx-oss-hash-crc64ecma: ${expectedCrc64}\r\n\r\n`,
        )
        await writeFile(
          req.outFile,
          `<CompleteMultipartUploadResult><ETag>&quot;${ossFinalEtag.toUpperCase()}&quot;</ETag></CompleteMultipartUploadResult>`,
        )
        return '200'
      }
      if (req.method === 'HEAD') {
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${ossFinalEtag.toUpperCase()}"\r\nContent-Length: ${full.length}\r\nx-oss-hash-crc64ecma: ${expectedCrc64}\r\n\r\n`,
        )
        await writeFile(req.outFile, '')
        return '200'
      }
      throw new Error(`Unexpected call: ${req.method} ${req.url}`)
    })

    const etag = await uploadOss(file, 'yak/1.4.9/Yakit-1.4.9.dmg', {
      env: { OSS_KEY_ID: 'ak', OSS_KEY_SECRET: 'sk', OSS_PART_CONCURRENCY: String(requested) },
      partSizeBytes: partSize,
      execute,
      wait: vi.fn().mockResolvedValue(),
      log: (m) => logs.push(m),
      now: () => {
        const d = new Date(clock)
        clock += 1000
        return d
      },
    })

    expect(etag).toBe(ossFinalEtag)
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PUT', 'PUT', 'PUT', 'POST', 'HEAD'])
    expect(logs.some((m) => m.includes('[OSS UPLOAD] Multipart Yakit-1.4.9.dmg') && m.includes('part 1/3'))).toBe(true)
    expect(logs.some((m) => m.includes('[OSS UPLOAD] Multipart Yakit-1.4.9.dmg') && m.includes('part 3/3 (100%'))).toBe(
      true,
    )
    expect(
      logs.some(
        (m) => m.includes('complete') && m.includes(`etag=${ossFinalEtag}`) && m.includes(`crc64=${expectedCrc64}`),
      ),
    ).toBe(true)
  })

  it('recovers when CompleteMultipartUpload drops after server completion and retry gets 404 NoSuchUpload', async () => {
    const dir = await makeWorkspace()
    const file = path.join(dir, 'recover.dmg')
    const partSize = 64
    const p1 = Buffer.alloc(partSize, 5)
    const p2 = Buffer.alloc(20, 6)
    const full = Buffer.concat([p1, p2])
    await writeFile(file, full)

    const partBufs = [md5Buf(p1), md5Buf(p2)]
    const expectedCrc64 = crc64Ecma(full)
    const ossFinalEtag = '08e8617d96bb0c9f1527326bc100032a-2'
    let completeCalls = 0
    const logs = []

    const execute = vi.fn(async (_cmd, args) => {
      const req = await readCurlRequestMeta(args)
      if (req.method === 'POST' && req.url.endsWith('?uploads')) {
        await writeFile(req.dumpFile, 'HTTP/1.1 200 OK\r\n\r\n')
        await writeFile(
          req.outFile,
          '<InitiateMultipartUploadResult><UploadId>UPREC</UploadId></InitiateMultipartUploadResult>',
        )
        return '200'
      }
      if (req.method === 'PUT') {
        const pn = Number(req.url.match(/partNumber=(\d+)/)[1])
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${partBufs[pn - 1].toString('hex').toUpperCase()}"\r\n\r\n`,
        )
        await writeFile(req.outFile, '')
        return '200'
      }
      if (req.method === 'POST' && req.url.includes('?uploadId=UPREC')) {
        completeCalls += 1
        if (completeCalls === 1) {
          throw Object.assign(new Error('Recv failure: Connection reset by peer'), { code: 56 })
        }
        await writeFile(req.dumpFile, 'HTTP/1.1 404 Not Found\r\n\r\n')
        await writeFile(
          req.outFile,
          '<Error><Code>NoSuchUpload</Code><Message>The specified upload does not exist.</Message></Error>',
        )
        return '404'
      }
      if (req.method === 'HEAD') {
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${ossFinalEtag.toUpperCase()}"\r\nContent-Length: ${full.length}\r\nx-oss-hash-crc64ecma: ${expectedCrc64}\r\n\r\n`,
        )
        await writeFile(req.outFile, '')
        return '200'
      }
      throw new Error(`Unexpected: ${req.method} ${req.url}`)
    })

    const etag = await uploadOss(file, 'yak/1.4.9/recover.dmg', {
      env: { OSS_KEY_ID: 'ak', OSS_KEY_SECRET: 'sk' },
      partSizeBytes: partSize,
      execute,
      wait: vi.fn().mockResolvedValue(),
      log: (m) => logs.push(m),
    })

    expect(etag).toBe(ossFinalEtag)
    expect(completeCalls).toBe(2)
    expect(logs.some((m) => m.includes('404 NoSuchUpload'))).toBe(true)
  })

  it('retries only failed part with fresh Date on curl 28 and 403 RequestTimeTooSkewed without re-uploading other parts', async () => {
    const dir = await makeWorkspace()
    const file = path.join(dir, 'retry.dmg')
    const partSize = 64
    const p1 = Buffer.alloc(partSize, 1)
    const p2 = Buffer.alloc(partSize, 2)
    const p3 = Buffer.alloc(16, 3)
    const full = Buffer.concat([p1, p2, p3])
    await writeFile(file, full)

    const partBufs = [md5Buf(p1), md5Buf(p2), md5Buf(p3)]
    const expectedCrc64 = crc64Ecma(full)
    const finalEtag = '11223344556677889900aabbccddeeff-3'
    const partAttempts = { 1: 0, 2: 0, 3: 0 }
    const part2Dates = []
    const logs = []
    let clock = Date.parse('2026-12-21T07:00:00.000Z')

    const execute = vi.fn(async (_cmd, args) => {
      const req = await readCurlRequestMeta(args)
      if (req.method === 'POST' && req.url.endsWith('?uploads')) {
        await writeFile(req.dumpFile, 'HTTP/1.1 200 OK\r\n\r\n')
        await writeFile(
          req.outFile,
          '<InitiateMultipartUploadResult><UploadId>UPR</UploadId></InitiateMultipartUploadResult>',
        )
        return '200'
      }
      if (req.method === 'PUT') {
        const pn = Number(req.url.match(/partNumber=(\d+)/)[1])
        partAttempts[pn] += 1
        if (pn === 2) {
          part2Dates.push(req.headers.date)
          if (partAttempts[2] === 1) {
            throw Object.assign(new Error('Speed too low'), { code: 28 })
          }
          if (partAttempts[2] === 2) {
            await writeFile(req.dumpFile, 'HTTP/1.1 403 Forbidden\r\n\r\n')
            await writeFile(
              req.outFile,
              '<Error><Code>RequestTimeTooSkewed</Code><Message>Time skew exceeded</Message></Error>',
            )
            return '403'
          }
        }
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${partBufs[pn - 1].toString('hex').toUpperCase()}"\r\n\r\n`,
        )
        await writeFile(req.outFile, '')
        return '200'
      }
      if (req.method === 'POST' && req.url.includes('?uploadId=UPR')) {
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${finalEtag.toUpperCase()}"\r\nx-oss-hash-crc64ecma: ${expectedCrc64}\r\n\r\n`,
        )
        await writeFile(
          req.outFile,
          `<CompleteMultipartUploadResult><ETag>"${finalEtag.toUpperCase()}"</ETag></CompleteMultipartUploadResult>`,
        )
        return '200'
      }
      if (req.method === 'HEAD') {
        await writeFile(
          req.dumpFile,
          `HTTP/1.1 200 OK\r\nETag: "${finalEtag.toUpperCase()}"\r\nContent-Length: ${full.length}\r\nx-oss-hash-crc64ecma: ${expectedCrc64}\r\n\r\n`,
        )
        await writeFile(req.outFile, '')
        return '200'
      }
      throw new Error(`Unexpected: ${req.method} ${req.url}`)
    })

    const etag = await uploadOss(file, 'yak/1.4.9/retry.dmg', {
      env: { OSS_KEY_ID: 'ak', OSS_KEY_SECRET: 'sk', OSS_PART_CONCURRENCY: '2' },
      partSizeBytes: partSize,
      execute,
      wait: vi.fn().mockResolvedValue(),
      log: (m) => logs.push(m),
      now: () => {
        const d = new Date(clock)
        clock += 20 * 60 * 1000
        return d
      },
    })

    expect(etag).toBe(finalEtag)
    expect(partAttempts).toEqual({ 1: 1, 2: 3, 3: 1 })
    expect(new Set(part2Dates).size).toBe(3)
    expect(logs.some((m) => m.includes('low-speed circuit breaker'))).toBe(true)
    expect(logs.some((m) => m.includes('RequestTimeTooSkewed'))).toBe(true)
  })

  it.each([1, 2])('drains %i active lanes before aborting on 403 AccessDenied', async (lanes) => {
    const dir = await makeWorkspace()
    const file = path.join(dir, 'denied.dmg')
    await writeFile(file, Buffer.alloc(120, 9))

    const methods = []
    let putCalls = 0
    let active = 0
    let activeAtAbort
    let started
    const bothStarted = new Promise((resolve) => {
      started = resolve
    })
    const execute = vi.fn(async (_cmd, args) => {
      const req = await readCurlRequestMeta(args)
      methods.push(req.method)
      if (req.method === 'POST' && req.url.endsWith('?uploads')) {
        await writeFile(req.dumpFile, 'HTTP/1.1 200 OK\r\n\r\n')
        await writeFile(
          req.outFile,
          '<InitiateMultipartUploadResult><UploadId>UPDEL</UploadId></InitiateMultipartUploadResult>',
        )
        return '200'
      }
      if (req.method === 'PUT') {
        putCalls += 1
        active++
        if (lanes === 2) {
          if (putCalls === 2) started()
          await bothStarted
          if (req.url.includes('partNumber=2')) await new Promise((resolve) => setTimeout(resolve, 35))
        }
        active--
        await writeFile(req.dumpFile, 'HTTP/1.1 403 Forbidden\r\n\r\n')
        await writeFile(req.outFile, '<Error><Code>AccessDenied</Code><Message>Denied</Message></Error>')
        return '403'
      }
      if (req.method === 'DELETE') {
        activeAtAbort = active
        expect(req.url).toContain('?uploadId=UPDEL')
        expect(req.headers['content-type']).toBeUndefined()
        await writeFile(req.dumpFile, 'HTTP/1.1 204 No Content\r\n\r\n')
        await writeFile(req.outFile, '')
        return '204'
      }
      throw new Error(`Unexpected: ${req.method} ${req.url}`)
    })

    await expect(
      uploadOss(file, 'yak/1.4.9/denied.dmg', {
        env: { OSS_KEY_ID: 'ak', OSS_KEY_SECRET: 'sk', OSS_PART_CONCURRENCY: String(lanes) },
        partSizeBytes: 50,
        maxAttempts: 5,
        execute,
        wait: vi.fn().mockResolvedValue(),
        log: () => {},
      }),
    ).rejects.toThrow('AccessDenied')

    expect(activeAtAbort).toBe(0)
    expect(putCalls).toBe(lanes)
    expect(methods).toEqual(['POST', ...Array(lanes).fill('PUT'), 'DELETE'])
  })
})
