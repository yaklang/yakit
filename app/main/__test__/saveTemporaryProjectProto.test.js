const path = require('path')
const protoLoader = require('@grpc/proto-loader')

describe('SaveTemporaryProjectAsProject protobuf contract', () => {
  const definition = protoLoader.loadSync(path.resolve(__dirname, '../../protos/grpc.proto'), {
    keepCase: true,
    longs: String,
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

  it('decodes missing int64 project fields as string zeros', () => {
    expect(method.responseDeserialize(Buffer.alloc(0))).toMatchObject({
      Id: '0',
      CreatedAt: '0',
      UpdateAt: '0',
      FolderId: '0',
      ChildFolderId: '0',
    })
  })
})
