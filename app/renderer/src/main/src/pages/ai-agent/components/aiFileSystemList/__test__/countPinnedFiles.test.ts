import { describe, expect, it } from 'vitest'
import { countPinnedFiles } from '../countPinnedFiles'

describe('countPinnedFiles', () => {
  it('默认参数和空数组为 0', () => {
    expect(countPinnedFiles()).toBe(0)
    expect(countPinnedFiles([])).toBe(0)
  })

  it('全是目录时为 0，只统计文件', () => {
    expect(countPinnedFiles([{ isFolder: true }, { isFolder: true }])).toBe(0)
    expect(countPinnedFiles([{ isFolder: false }, { isFolder: true }, { isFolder: false }])).toBe(2)
  })
})
