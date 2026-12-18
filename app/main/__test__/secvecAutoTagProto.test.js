import path from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const grpc = require('@grpc/grpc-js')
const protoLoader = require('@grpc/proto-loader')

const packageDefinition = protoLoader.loadSync(path.resolve(process.cwd(), 'app/protos/grpc.proto'), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
})
const { ypb } = grpc.loadPackageDefinition(packageDefinition)

describe('SecvecAutoTagConfig gRPC contract', () => {
  it('matches engine field numbers on GlobalNetworkConfig and SecvecAutoTagConfig', () => {
    const fieldNumbers = (name) =>
      Object.fromEntries(packageDefinition['ypb.' + name].type.field.map(({ name: field, number }) => [field, number]))

    expect(fieldNumbers('GlobalNetworkConfig')).toMatchObject({
      SecvecAutoTagConfig: 30,
    })
    expect(fieldNumbers('SecvecAutoTagConfig')).toEqual({
      Enabled: 1,
      Mode: 2,
      MinAttackTier: 3,
      IncludeColorTags: 4,
    })
  })

  it('round-trips SecvecAutoTagConfig through SetGlobalNetworkConfig and GetGlobalNetworkConfig', () => {
    const secvecConfig = {
      Enabled: true,
      Mode: 'fast',
      MinAttackTier: 'T3_High',
      IncludeColorTags: true,
    }
    const setMethod = ypb.Yak.service.SetGlobalNetworkConfig
    const saved = setMethod.requestDeserialize(
      setMethod.requestSerialize({
        SecvecAutoTagConfig: secvecConfig,
      }),
    )
    expect(saved.SecvecAutoTagConfig).toEqual(secvecConfig)

    const getMethod = ypb.Yak.service.GetGlobalNetworkConfig
    const loaded = getMethod.responseDeserialize(getMethod.responseSerialize(saved))
    expect(loaded.SecvecAutoTagConfig).toEqual(secvecConfig)
  })
})
