// @vitest-environment node
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { selectYTrayInstaller, writeVerifiedYTrayInstaller, ytrayInstallerTarget } from '../handlers/ytrayInstaller'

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

  it('selects the Windows installer when WSL can launch it on the host', () => {
    expect(ytrayInstallerTarget('linux', 'x64', true)).toEqual(ytrayInstallerTarget('win32', 'x64'))
    expect(
      selectYTrayInstaller({ version, assets: [asset] }, ytrayInstallerTarget('linux', 'x64', true)),
    ).toMatchObject({
      filename,
      url: asset.url,
    })
  })
})

describe('YTray installer content verification', () => {
  const original = 'abcd'
  const asset = { size: original.length, sha256: createHash('sha256').update(original).digest('hex') }

  it.each([original, 'ABCD', 'abc', 'abcde'])('verifies installer bytes %j', async (bytes) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ytray-download-test-'))
    const destination = path.join(directory, 'YTray.exe')
    const onProgress = vi.fn()
    try {
      const download = writeVerifiedYTrayInstaller(new Response(bytes).body, asset, destination, onProgress)
      if (bytes === original) {
        await download
        await expect(fs.readFile(destination, 'utf8')).resolves.toBe(original)
        expect(onProgress).toHaveBeenLastCalledWith(100)
      } else {
        await expect(download).rejects.toThrow(/YTray 安装包/)
      }
    } finally {
      await fs.rm(directory, { recursive: true, force: true })
    }
  })
})
