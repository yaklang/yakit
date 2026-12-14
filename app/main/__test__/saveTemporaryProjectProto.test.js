const path = require('path')
const protoLoader = require('@grpc/proto-loader')

describe('SaveTemporaryProjectAsProject protobuf contract', () => {
  const definition = protoLoader.loadSync(path.resolve(__dirname, '../../protos/grpc.proto'), {
    keepCase: true,
    defaults: true,
  })
  const method = definition['ypb.Yak'].SaveTemporaryProjectAsProject

  it('exposes the unary RPC on Yak', () => {
    expect(typeof method.requestSerialize).toBe('function')
    expect(typeof method.responseDeserialize).toBe('function')
  })

  it('encodes ProjectName as field 3', () => {
    const encoded = method.requestSerialize({ ProjectName: 'n' })
    expect([...encoded]).toEqual([0x1a, 0x01, 0x6e])
  })
})
