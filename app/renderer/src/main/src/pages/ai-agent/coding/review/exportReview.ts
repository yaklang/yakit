import { yakitDialog } from '@/services/electronBridge'
export async function exportReview(content: string, format: 'md' | 'json') {
  const result = await yakitDialog.saveFileSystemDialog({
    defaultPath: `coding-review.${format}`,
    filters: [{ name: format.toUpperCase(), extensions: [format] }],
  })
  if (result.canceled || !result.filePath) return
  await yakitDialog.writeFile({ route: result.filePath, data: content })
  return result.filePath
}
