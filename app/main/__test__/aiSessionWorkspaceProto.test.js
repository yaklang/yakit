import path from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const grpc = require('@grpc/grpc-js')
const protoLoader = require('@grpc/proto-loader')
const definitions = protoLoader.loadSync(path.resolve(process.cwd(), 'app/protos/grpc.proto'), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
})
const { ypb } = grpc.loadPackageDefinition(definitions)

describe('MoveAISessionWorkSpaceRequest wire contract', () => {
  const method = ypb.Yak.service.MoveAISessionWorkSpace

  it('encodes explicit zero as an unbind target', () => {
    const request = { SessionID: 'session', ExpectedWorkSpaceId: 8, WorkSpaceId: 0 }
    const wire = Buffer.from('0a0773657373696f6e10081800', 'hex')
    expect(method.requestSerialize(request)).toEqual(wire)
    expect(method.requestDeserialize(wire)).toMatchObject({
      SessionID: 'session',
      ExpectedWorkSpaceId: '8',
      WorkSpaceId: '0',
      Target: 'WorkSpaceId',
    })
  })

  it('keeps an omitted target distinct from explicit zero', () => {
    const request = { SessionID: 'session', ExpectedWorkSpaceId: 8 }
    const wire = Buffer.from('0a0773657373696f6e1008', 'hex')
    expect(method.requestSerialize(request)).toEqual(wire)
    const decoded = method.requestDeserialize(wire)
    expect(decoded).toMatchObject({ SessionID: 'session', ExpectedWorkSpaceId: '8' })
    expect(decoded).not.toHaveProperty('WorkSpaceId')
    expect(decoded).not.toHaveProperty('Target')
  })

  it('round-trips a new workspace target', () => {
    const request = {
      SessionID: 'session',
      ExpectedWorkSpaceId: 8,
      NewWorkSpace: { Name: 'new', Directories: ['/a'] },
    }
    const decoded = method.requestDeserialize(method.requestSerialize(request))
    expect(decoded).toMatchObject({ ...request, ExpectedWorkSpaceId: '8', Target: 'NewWorkSpace' })
  })
})
