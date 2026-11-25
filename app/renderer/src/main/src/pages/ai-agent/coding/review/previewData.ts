import type { ReviewFile } from './model'

// Deliberately separate fixture: the interaction preview never reads or modifies project files.
export const reviewPreviewFiles: ReviewFile[] = [
  {
    path: 'src/projects/projectName.ts',
    before: `export function projectName(name: string, folders: string[]) {
  return name.trim()
}
`,
    after: `export function projectName(name: string, folders: string[]) {
  const customName = name.trim()
  if (customName) return customName

  const primaryFolder = folders[0] ?? ''
  const segments = primaryFolder.split('/')
  return segments[segments.length - 1]
}
`,
  },
  {
    path: 'src/projects/CreateProject.tsx',
    before: `const submit = async () => {
  if (!name.trim() || !folders.length) return
  await createProject({ name: name.trim(), folders })
  onClose()
}
`,
    after: `const submit = async () => {
  if (!folders.length) return
  await createProject({
    name: projectName(name, folders),
    folders,
  })
  onClose()
}
`,
  },
  {
    path: 'src/projects/projectName.test.ts',
    before: '',
    after: `it('uses the first folder name when the name is empty', () => {
  expect(projectName('', ['/dev/yakit', '/dev/yaklang']))
    .toBe('yakit')
})

it('preserves a custom name', () => {
  expect(projectName('My project', ['/dev/yakit']))
    .toBe('My project')
})
`,
  },
  {
    path: 'src/projects/messages.ts',
    before: `export const preference = 'I like apple'

export function describePreference() {
  return preference
}
`,
    after: `export const preference = 'I like pear'

export function describePreference() {
  return preference
}
`,
  },
]

// Development fixture for navigation into folded, virtualized source lines.
const largeSource = Array.from({ length: 10000 }, (_, i) => `export const item${i + 1} = ${i + 1}`).join('\n')
reviewPreviewFiles.push({
  path: 'fixtures/large.ts',
  before: largeSource,
  after: largeSource.replace('item4000 = 4000', 'item4000 = 4001'),
})
