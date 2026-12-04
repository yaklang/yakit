import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FileTree } from '../FileTree'
import type { FileNodeProps, FileTreeProps } from '../FileTreeType'
import emiter from '@/utils/eventBus/eventBus'
import { getCodeByPath, grpcFetchPasteFile } from '../../utils'
import { warn } from '@/utils/notification'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/notification', () => ({ warn: vi.fn(), failed: vi.fn(), success: vi.fn() }))
vi.mock('../../utils', () => ({
  getCodeByPath: vi.fn().mockResolvedValue('code'),
  getPathJoin: vi.fn().mockResolvedValue('/folder/example.yak'),
  grpcFetchPasteFile: vi.fn().mockResolvedValue([]),
  setYakRunnerLastFolderExpanded: vi.fn(),
}))
vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({ YakitHint: () => null }))

const file: FileNodeProps = {
  name: 'example.yak',
  path: '/folder/example.yak',
  parent: '/folder',
  isFolder: false,
  isLeaf: true,
  icon: '',
  depth: 1,
}
vi.mock('../../FileTreeMap/FileMap', () => ({
  getMapFileDetail: () => file,
}))

const Harness = () => {
  const [focused, setFocused] = useState('')
  return (
    <>
      <input aria-label="会话标题" />
      <FileTree
        folderPath="/folder"
        data={[file]}
        onLoadData={async () => undefined}
        storeRefs={{ current: {} } as FileTreeProps['storeRefs']}
        foucsedKey={focused}
        setFoucsedKey={setFocused}
        expandedKeys={[]}
        setExpandedKeys={vi.fn()}
      />
    </>
  )
}
const command = async (type: string) => {
  await act(async () => emiter.emit('onOperationFileTree', type))
}
const selectFile = () => fireEvent.click(screen.getByText(file.name))

describe('文件树剪贴板焦点', () => {
  beforeEach(() => vi.clearAllMocks())

  it('点击树节点后复制和粘贴文件正常', async () => {
    render(<Harness />)
    selectFile()
    await command('copy')
    await command('paste')
    expect(getCodeByPath).toHaveBeenCalledWith(file.path)
    expect(grpcFetchPasteFile).toHaveBeenCalledOnce()
    expect(warn).not.toHaveBeenCalled()
  })

  it.each([false, true])('标题输入框粘贴时不执行文件操作，已有复制路径 %s', async (copied) => {
    render(<Harness />)
    selectFile()
    if (copied) await command('copy')
    screen.getByRole('textbox', { name: '会话标题' }).focus()
    await command('paste')
    expect(warn).not.toHaveBeenCalled()
    expect(getCodeByPath).not.toHaveBeenCalled()
    expect(grpcFetchPasteFile).not.toHaveBeenCalled()
  })

  it('标题框复制不会写入文件复制路径', async () => {
    render(<Harness />)
    selectFile()
    screen.getByRole('textbox', { name: '会话标题' }).focus()
    await command('copy')
    selectFile()
    await command('paste')
    expect(warn).toHaveBeenCalledOnce()
    expect(getCodeByPath).not.toHaveBeenCalled()
  })

  it.each([false, true])('文件重命名输入框粘贴时不执行文件操作，已有复制路径 %s', async (copied) => {
    render(<Harness />)
    selectFile()
    if (copied) await command('copy')
    await command('rename')
    const input = screen.getByDisplayValue(file.name)
    input.focus()
    await command('paste')
    expect(warn).not.toHaveBeenCalled()
    expect(getCodeByPath).not.toHaveBeenCalled()
    expect(grpcFetchPasteFile).not.toHaveBeenCalled()
  })
})
