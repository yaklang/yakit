// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const protoLoader = require('@grpc/proto-loader')
const definitions = protoLoader.loadSync(fileURLToPath(new URL('../../protos/grpc.proto', import.meta.url)), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
})

const cases = [
  {
    channel: 'UploadMITMReplacerRulesToOnline',
    request: { Token: 't', Filter: { KeyWord: 'q', Indexes: [1, 300], Colors: ['red'], NoReplace: false } },
    wire: '0a0174120f0a0171120301ac021a037265642000',
    filterType: 'ypb.UploadMITMReplacerRulesFilter',
    idField: 'Indexes',
    idType: 'TYPE_INT32',
  },
  {
    channel: 'DownloadMITMReplacerRules',
    request: {
      Token: 't',
      Filter: { KeyWord: 'q', Ids: ['2', '4294967296'], Colors: ['red'], NoReplace: false },
      Overwrite: true,
    },
    wire: '0a017412120a017112060280808080101a0372656420001801',
    filterType: 'ypb.DownloadMITMReplacerRulesFilter',
    idField: 'Ids',
    idType: 'TYPE_INT64',
  },
]

const loadHandlers = (client) => {
  const url = new URL('../handlers/mitm.js', import.meta.url)
  const handlers = new Map()
  const module = { exports: {} }
  const requireFromHandler = createRequire(url)
  runInNewContext(readFileSync(url, 'utf8'), {
    module,
    require: (id) =>
      id === 'electron' ? { ipcMain: { handle: (name, fn) => handlers.set(name, fn) } } : requireFromHandler(id),
  })
  module.exports({ webContents: { send: vi.fn() } }, () => client)
  return handlers
}

describe.each(cases)('$channel', ({ channel, request, wire, filterType, idField, idType }) => {
  it('forwards the original request and resolves the RPC result', async () => {
    const response = { TableName: 'mitm_replacer_rules', Operation: 'sync', EffectRows: '2' }
    const rpc = vi.fn((_, callback) => callback(null, response))
    const handler = loadHandlers({ [channel]: rpc }).get(channel)
    await expect(handler({}, request)).resolves.toBe(response)
    expect(rpc).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledWith(request, expect.any(Function))
  })

  it('rejects with the original RPC error', async () => {
    const error = new Error('RPC unavailable')
    const rpc = vi.fn((_, callback) => callback(error))
    const handler = loadHandlers({ [channel]: rpc }).get(channel)
    await expect(handler({}, request)).rejects.toBe(error)
    expect(rpc).toHaveBeenCalledOnce()
  })

  it('preserves the unary RPC, field numbers, types and optional boolean presence', () => {
    const method = definitions['ypb.Yak'][channel]
    expect(method).toMatchObject({ path: '/ypb.Yak/' + channel, requestStream: false, responseStream: false })
    // Fixed wire bytes catch tag changes; descriptor type catches int32/int64 changes even with small values.
    expect(method.requestSerialize(request)).toEqual(Buffer.from(wire, 'hex'))
    expect(method.requestDeserialize(Buffer.from(wire, 'hex'))).toMatchObject(request)
    expect(definitions[filterType].type.field).toContainEqual(
      expect.objectContaining({ name: idField, number: 2, type: idType, label: 'LABEL_REPEATED' }),
    )
    const omitted = method.requestDeserialize(method.requestSerialize({ Token: 't', Filter: {} }))
    expect(omitted.Filter.NoReplace).toBeUndefined()
    if (channel === 'DownloadMITMReplacerRules') expect(omitted.Overwrite).toBe(false)
    expect(method.responseDeserialize(Buffer.from('0a0174120173188080808010', 'hex'))).toMatchObject({
      TableName: 't',
      Operation: 's',
      EffectRows: '4294967296',
    })
  })
})
