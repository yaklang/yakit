import { describe, expect, it, vi } from 'vitest'
const dialog = vi.hoisted(() => ({ saveFileSystemDialog: vi.fn(), writeFile: vi.fn() }))
vi.mock('@/services/electronBridge', () => ({ yakitDialog: dialog }))
import { exportReview } from '../exportReview'
describe('native review export', () => {
  it('writes exact Unicode review text to the user selected file', async () => {
    dialog.saveFileSystemDialog.mockResolvedValueOnce({ canceled: false, filePath: '/chosen/review.json' })
    await exportReview('{"建议":"保留此行为"}', 'json')
    expect(dialog.writeFile).toHaveBeenCalledWith({ route: '/chosen/review.json', data: '{"建议":"保留此行为"}' })
  })
  it('does not write on cancel and surfaces write errors', async () => {
    dialog.writeFile.mockClear()
    dialog.saveFileSystemDialog.mockResolvedValueOnce({ canceled: true })
    expect(await exportReview('draft', 'md')).toBeUndefined()
    expect(dialog.writeFile).not.toHaveBeenCalled()
    dialog.saveFileSystemDialog.mockResolvedValueOnce({ filePath: '/chosen/file' })
    dialog.writeFile.mockRejectedValueOnce(new Error('permission denied'))
    await expect(exportReview('draft', 'md')).rejects.toThrow('permission denied')
  })
})
