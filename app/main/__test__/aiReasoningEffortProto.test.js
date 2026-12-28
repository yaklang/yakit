import path from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const protoLoader = require('@grpc/proto-loader')
const definitions = protoLoader.loadSync(path.resolve(process.cwd(), 'app/protos/grpc.proto'), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
})
const method = definitions['ypb.Yak'].ProbeReasoningEffort

describe('ProbeReasoningEffort wire contract', () => {
  it('preserves legacy field presence with the Electron loader settings', () => {
    const legacy = method.responseDeserialize(Buffer.from('08011001', 'hex'))
    expect(legacy).toMatchObject({ XhighSupported: true, MaxSupported: true })
    expect(legacy.Probed).toBeUndefined()
  })

  it('decodes confirmed levels, an empty list and transient errors separately', () => {
    expect(method.responseDeserialize(Buffer.from('280132036c6f77', 'hex'))).toMatchObject({
      Probed: true,
      SupportedEfforts: ['low'],
    })
    expect(method.responseDeserialize(Buffer.from('2801', 'hex'))).toMatchObject({
      Probed: true,
      SupportedEfforts: [],
    })
    expect(method.responseDeserialize(Buffer.from('3a03657272', 'hex')).ErrorMessage).toBe('err')
  })

  it('keeps refresh and cache-only request tags separate', () => {
    expect(method.requestSerialize({ ForceRefresh: true })).toEqual(Buffer.from('1801', 'hex'))
    expect(method.requestSerialize({ CacheOnly: true })).toEqual(Buffer.from('2001', 'hex'))
  })
})
