/** 与 AI Artifacts 角标一致：只统计 pin 列表里的文件条目（含会被目录合并掉的文件） */
export const countPinnedFiles = (items: { isFolder?: boolean }[] = []) =>
  items.reduce((total, item) => total + (item.isFolder === false ? 1 : 0), 0)
