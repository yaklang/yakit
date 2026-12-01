// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { selectYTrayInstaller, ytrayInstallerTarget } from '../handlers/ytrayInstaller'

describe('YTray installer manifest selection', () => {
  const version = '0.3.5'
  const filename = `YTray-${version}-windows-amd64-setup.exe`
  const asset = {
    filename,
    url: `https://aliyun-oss.yaklang.com/ytray/${version}/${filename}`,
    platform: 'windows',
    architecture: 'amd64',
    kind: 'setup',
    sha256: 'a'.repeat(64),
    size: 100,
  }

  it('uses the official Windows x64 installer on Windows ARM', () => {
    expect(selectYTrayInstaller({ version, assets: [asset] }, ytrayInstallerTarget('win32', 'arm64'))).toEqual({
      filename,
      url: asset.url,
      sha256: asset.sha256,
      size: asset.size,
    })
  })

  it.each([{ url: 'https://example.test/installer.exe' }, { filename: 'Other.exe' }, { sha256: 'bad' }, { size: 0 }])(
    'rejects an invalid manifest asset %j',
    (override) => {
      expect(() =>
        selectYTrayInstaller({ version, assets: [{ ...asset, ...override }] }, ytrayInstallerTarget('win32', 'x64')),
      ).toThrow('YTray 安装包清单无效')
    },
  )

  it('distinguishes unsupported platforms from missing installations', () => {
    expect(ytrayInstallerTarget('linux', 'x64')).toBeUndefined()
    expect(ytrayInstallerTarget('darwin', 'arm64')).toMatchObject({ architecture: 'arm64', kind: 'dmg' })
  })
})
