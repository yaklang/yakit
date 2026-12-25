const path = require('path')
const protoLoader = require('@grpc/proto-loader')

describe('MITM TrafficGuard protobuf contract', () => {
  const definition = protoLoader.loadSync(path.resolve(__dirname, '../../protos/grpc.proto'), {
    keepCase: true,
    defaults: true,
  })

  const cases = [
    {
      name: 'MITMRequest',
      method: definition['ypb.Yak'].MITM,
      valueTag: [0xa8, 0x04], // field 69
      updateTag: [0xb8, 0x04], // field 71
    },
    {
      name: 'MITMV2Request',
      method: definition['ypb.Yak'].MITMV2,
      valueTag: [0xd0, 0x03], // field 58
      updateTag: [0xe8, 0x03], // field 61
    },
  ]

  it.each(cases)(
    '$name encodes DisableTrafficGuard and UpdateDisableTrafficGuard with pinned field numbers',
    ({ method, valueTag, updateTag }) => {
      expect([...method.requestSerialize({ DisableTrafficGuard: true })]).toEqual([...valueTag, 1])
      expect([...method.requestSerialize({})]).toEqual([])

      // A false hot update still carries the explicit trigger on the wire.
      const updateFalse = method.requestSerialize({
        DisableTrafficGuard: false,
        UpdateDisableTrafficGuard: true,
      })
      expect([...updateFalse]).toEqual([...valueTag, 0, ...updateTag, 1])
      const decodedFalse = method.requestDeserialize(updateFalse)
      expect(decodedFalse.UpdateDisableTrafficGuard).toBe(true)
      expect(decodedFalse.DisableTrafficGuard).toBe(false)

      const updateTrue = method.requestSerialize({
        DisableTrafficGuard: true,
        UpdateDisableTrafficGuard: true,
      })
      expect([...updateTrue]).toEqual([...valueTag, 1, ...updateTag, 1])
      expect(method.requestDeserialize(updateTrue).DisableTrafficGuard).toBe(true)
    },
  )
})
