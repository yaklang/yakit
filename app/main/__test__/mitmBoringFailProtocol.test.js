const path = require('path')
const protoLoader = require('@grpc/proto-loader')

describe('MITM BoringFail protobuf contract', () => {
  const definition = protoLoader.loadSync(path.resolve(__dirname, '../../protos/grpc.proto'), {
    keepCase: true,
    defaults: true,
  })
  const message = definition['ypb.Yak'].MITMV2

  it('keeps BoringFail disabled when the field is absent', () => {
    expect(message.requestDeserialize(message.requestSerialize({})).BoringFail).toBe(false)
  })

  it('sends the opt-in flag with the engine field number', () => {
    const encoded = message.requestSerialize({ BoringFail: true })
    // MITMV2Request: field 61 (varint).
    expect([...encoded]).toEqual([0xe8, 0x03, 0x01])
    expect(message.requestDeserialize(encoded).BoringFail).toBe(true)
  })
})
