import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { auditPackageBundle } from '../audit-package-bundle.mjs'
import { iconManifestPath } from '../source-manifest.mjs'
import {
  displayName,
  entryCode,
  factoryCode,
  families,
  publicName,
  unusedDisplayName,
} from '../__fixtures__/colorful-plugin-fixtures'

async function createFixture() {
  const root = await mkdtemp(resolve(tmpdir(), 'yakit-icon-bundle-'))
  const packageRoot = resolve(root, 'package')
  const sourceRoot = resolve(root, 'src')
  const dist = resolve(root, 'dist')
  const runDir = resolve(root, 'evidence')
  await Promise.all([
    mkdir(sourceRoot, { recursive: true }),
    mkdir(dist, { recursive: true }),
    ...families.map((family) => mkdir(resolve(packageRoot, 'dist', family), { recursive: true })),
    mkdir(resolve(packageRoot, 'dist', 'oldicon', 'icons'), { recursive: true }),
  ])
  await writeFile(resolve(packageRoot, 'package.json'), JSON.stringify({ name: 'fixture-icons', version: '0.0.0' }))
  for (const family of families) {
    await writeFile(resolve(packageRoot, 'dist', `index-${family}.js`), factoryCode(family))
    await writeFile(resolve(packageRoot, 'dist', family, 'index.js'), entryCode(family))
  }
  await writeFile(
    resolve(packageRoot, 'dist', 'oldicon', 'icons', 'LegacyIcon.js'),
    `import { c as makeIcon } from '../../createIcon-fixture.js'\nconst render = () => null\nconst icon = makeIcon(render, 'LegacyIcon')\nexport { icon as LegacyIcon }`,
  )
  await writeFile(
    resolve(packageRoot, 'dist', 'oldicon', 'icons', 'UnusedLegacyIcon.js'),
    `import { c as makeIcon } from '../../createIcon-fixture.js'\nconst render = () => null\nconst icon = makeIcon(render, 'UnusedLegacyIcon')\nexport { icon as UnusedLegacyIcon }`,
  )
  await writeFile(
    resolve(packageRoot, 'dist', 'oldicon', 'index.js'),
    `import { LegacyIcon as legacy } from './icons/LegacyIcon.js'\nimport { UnusedLegacyIcon as unused } from './icons/UnusedLegacyIcon.js'\nexport { legacy as LegacyIcon, unused as UnusedLegacyIcon }`,
  )
  await writeFile(
    resolve(sourceRoot, 'consumer.tsx'),
    families
      .map((family) => `import { ${publicName(family)} } from '@yakit-libs/yakit-ui-icons/${family}'`)
      .concat(`import { LegacyIcon } from '@yakit-libs/yakit-ui-icons/oldicon/LegacyIcon'`)
      .join('\n'),
  )
  await writeFile(
    resolve(dist, 'bundle.js'),
    [
      ...families.map(
        (family, index) =>
          `const ${family} = makeIcon(render${family}, ${index === 0 ? '`' : "'"}${displayName(family)}${
            index === 0 ? '`' : "'"
          })`,
      ),
      `const unrelated = '${unusedDisplayName('outline')}'`,
      `const legacy = makeIcon(renderLegacy, 'LegacyIcon')`,
    ].join('\n'),
  )
  return { root, packageRoot, sourceRoot, dist, runDir }
}

describe('audit-package-bundle', () => {
  it('writes a passing three-family public/internal/displayName audit', async () => {
    const fixture = await createFixture()
    const artifact = await auditPackageBundle({
      runDir: fixture.runDir,
      mode: 'fixture',
      renderer: 'main',
      dist: fixture.dist,
      packageRoot: fixture.packageRoot,
      sourceRoots: [fixture.sourceRoot],
    })

    expect(artifact.exit_status).toBe('pass')
    expect(artifact.family_totals).toEqual({ outline: 2, solid: 2, colorful: 2, oldicon: 2 })
    expect(artifact.retained_display_names.oldicon).toEqual(['LegacyIcon'])
    expect(artifact.retained_display_names.colorful).toEqual([displayName('colorful')])
    const written = JSON.parse(await readFile(resolve(fixture.runDir, 'bundle', 'fixture-main.json'), 'utf8'))
    expect(written.public_internal_display_name_map.outline[0]).toHaveProperty('internal_binding')
  })

  it('keeps release and edition-check manifests separate and outside the published pages', () => {
    const cache = resolve('app/renderer/src/main/build/icon-audit')
    const roots = ['pages', 'src/main/build/edition-check/yakit', 'src/main/build/edition-check/memfit']
    const paths = roots.flatMap((root) =>
      ['main', 'link'].map((renderer) => iconManifestPath(resolve('app/renderer', root, renderer), renderer)),
    )
    expect(new Set(paths).size).toBe(paths.length)
    for (const path of paths) expect(path.startsWith(cache + sep)).toBe(true)
  })

  it('rejects missing, invalid and stale manifests before auditing icons', async () => {
    const { root, dist, packageRoot, runDir, sourceRoot } = await createFixture()
    const options = { runDir, dist, packageRoot, renderer: 'main', sourceRoots: [sourceRoot] }
    await expect(auditPackageBundle({ ...options, mode: 'production' })).rejects.toThrow(/manifest/i)

    const sourceManifest = resolve(root, 'manifest.json')
    const audit = () => auditPackageBundle({ ...options, mode: 'fixture', sourceManifest })
    const valid = { renderer: 'main', source_files: [resolve(sourceRoot, 'consumer.tsx')], js_files: ['bundle.js'] }
    await expect(audit()).rejects.toThrow(/manifest/i)
    for (const contents of [
      '{',
      JSON.stringify({ ...valid, source_files: [] }),
      JSON.stringify({ ...valid, source_files: [...valid.source_files, resolve(sourceRoot, 'missing.tsx')] }),
      JSON.stringify({ ...valid, renderer: 'link' }),
      JSON.stringify({ ...valid, js_files: ['stale.js'] }),
    ]) {
      await writeFile(sourceManifest, contents)
      await expect(audit(), contents).rejects.toThrow(/manifest/i)
    }
  })

  it('checks main bundle retention against the selected edition but guards imports across editions', async () => {
    const fixture = await createFixture()
    const consumer = resolve(fixture.sourceRoot, 'consumer.tsx')
    const other = resolve(fixture.sourceRoot, 'other-edition.tsx')
    const manifest = resolve(fixture.root, 'main-module-manifest.json')
    const writeManifest = (source_files: string[], js_files = ['bundle.js']) =>
      writeFile(manifest, JSON.stringify({ renderer: 'main', source_files, js_files }))
    const icon = unusedDisplayName('outline')
    const imports = `import { ${icon} } from '@yakit-libs/yakit-ui-icons/outline'
import { UnusedLegacyIcon } from '@yakit-libs/yakit-ui-icons/oldicon/UnusedLegacyIcon'`
    await writeFile(other, imports)
    const audit = () =>
      auditPackageBundle({
        runDir: fixture.runDir,
        mode: 'fixture',
        renderer: 'main',
        dist: fixture.dist,
        packageRoot: fixture.packageRoot,
        sourceRoots: [fixture.sourceRoot],
        sourceManifest: manifest,
      })
    const findings = async () =>
      JSON.parse(await readFile(resolve(fixture.runDir, 'bundle', 'fixture-main.json'), 'utf8')).findings

    // 有本版直接导入却没打包，仍须报错。
    await writeManifest([consumer, other])
    await expect(audit()).rejects.toThrow('bundle audit failed')
    expect((await findings()).imported_not_retained).toContain(`outline: ${icon} -> ${icon}`)

    // 另一版的图标无需打入本版，也不能用来解释本版多出的图标。
    await writeManifest([consumer])
    const artifact = await audit()
    expect(artifact.exit_status).toBe('pass')
    expect(artifact.observations.source_imported_not_retained).toEqual([
      `outline: ${icon} -> ${icon}`,
      'oldicon: UnusedLegacyIcon -> UnusedLegacyIcon',
    ])
    await writeFile(resolve(fixture.dist, 'extra.js'), `const leaked = makeIcon(renderExtra, '${icon}')`)
    await writeManifest([consumer], ['bundle.js', 'extra.js'])
    await writeFile(
      other,
      `${imports}\nimport '@yakit-libs/yakit-ui-icons/registry'\nimport { MissingOutlined } from '@yakit-libs/yakit-ui-icons/outline'`,
    )
    await expect(audit()).rejects.toThrow('bundle audit failed')
    const result = await findings()
    expect(result.retained_unimported).toContain(`outline: ${icon}`)
    expect(result.forbidden).toHaveLength(1)
    expect(result.ambiguous_or_missing_mapping).toContain(
      'outline: imported public name has no mapping: MissingOutlined',
    )
  })

  async function createUiEntryFixture(renderer: 'main' | 'link') {
    const { root, sourceRoot, dist, runDir, packageRoot } = await createFixture()
    const sourceManifest = resolve(root, 'manifest.json')
    const consumer = resolve(sourceRoot, 'consumer.tsx')
    const uiDir = resolve(root, 'node_modules/@yakit-libs/yakit-ui/dist')
    const uiEntry = resolve(uiDir, 'index.js')
    await mkdir(uiDir, { recursive: true })
    const otherImports = (await readFile(consumer, 'utf8')).replace(/^import .*yakit-ui-icons\/outline'$/m, '')
    const uiImports = `import { ${publicName('outline')}, ${unusedDisplayName('outline')} } from '@yakit-libs/yakit-ui-icons/outline'`
    await writeFile(uiEntry, uiImports)
    await writeFile(consumer, otherImports)

    const audit = async (files = [consumer, uiEntry]) => {
      await writeFile(sourceManifest, JSON.stringify({ renderer, source_files: files, js_files: ['bundle.js'] }))
      return auditPackageBundle({
        runDir,
        mode: 'production',
        renderer,
        dist,
        packageRoot,
        sourceRoots: [sourceRoot],
        sourceManifest,
      })
    }
    return { audit, runDir, consumer, otherImports, uiImports }
  }

  it('rejects a stale main manifest with the UI entry and flags UI-only icons as unexpected', async () => {
    const { audit, runDir, consumer } = await createUiEntryFixture('main')
    await expect(audit()).rejects.toThrow(/manifest.*重新构建/)
    await expect(audit([consumer])).rejects.toThrow('bundle audit failed')
    const report = JSON.parse(await readFile(resolve(runDir, 'bundle', 'production-main.json'), 'utf8'))
    expect(report.findings.retained_unimported).toEqual([`outline: ${displayName('outline')}`])
  })

  it('allows partial retention from the Link UI entry while enforcing direct imports', async () => {
    const { audit, consumer, otherImports, uiImports } = await createUiEntryFixture('link')
    const artifact = await audit()
    expect(artifact.exit_status).toBe('pass')
    expect(artifact.source_manifest).toBeTruthy()
    expect(artifact.observations.source_imported_not_retained).toContain(
      'outline: OutlineUnusedOutlined -> OutlineUnusedOutlined',
    )

    await writeFile(consumer, `${otherImports}\n${uiImports}`)
    await expect(audit()).rejects.toThrow('bundle audit failed')
  })

  it('fails closed when an oldicon displayName differs from its public export', async () => {
    const fixture = await createFixture()
    await writeFile(
      resolve(fixture.packageRoot, 'dist', 'oldicon', 'icons', 'LegacyIcon.js'),
      `import { c as makeIcon } from '../../createIcon-fixture.js'\nconst render = () => null\nconst icon = makeIcon(render, 'WrongLegacyIcon')\nexport { icon as LegacyIcon }`,
    )

    await expect(
      auditPackageBundle({
        runDir: fixture.runDir,
        mode: 'oldicon-negative',
        renderer: 'main',
        dist: fixture.dist,
        packageRoot: fixture.packageRoot,
        sourceRoots: [fixture.sourceRoot],
      }),
    ).rejects.toThrow(/bundle audit failed/)

    const written = JSON.parse(await readFile(resolve(fixture.runDir, 'bundle', 'oldicon-negative-main.json'), 'utf8'))
    expect(written.findings.ambiguous_or_missing_mapping).toContain(
      'oldicon: displayName mismatch for LegacyIcon: WrongLegacyIcon',
    )
  })

  it('does not let test-only imports satisfy production retention accounting', async () => {
    const fixture = await createFixture()
    const testRoot = resolve(fixture.sourceRoot, '__test__')
    await mkdir(testRoot, { recursive: true })
    await writeFile(
      resolve(testRoot, 'test-only.test.ts'),
      `import { UnusedLegacyIcon } from '@yakit-libs/yakit-ui-icons/oldicon/UnusedLegacyIcon'`,
    )
    await writeFile(
      resolve(fixture.dist, 'app.js'),
      [
        `const legacy = makeIcon(renderLegacy, 'LegacyIcon')`,
        `const leaked = makeIcon(renderLeaked, 'UnusedLegacyIcon')`,
      ].join('\n'),
    )

    await expect(
      auditPackageBundle({
        runDir: fixture.runDir,
        mode: 'test-import-negative',
        renderer: 'main',
        dist: fixture.dist,
        packageRoot: fixture.packageRoot,
        sourceRoots: [fixture.sourceRoot],
      }),
    ).rejects.toThrow(/bundle audit failed/)

    const written = JSON.parse(
      await readFile(resolve(fixture.runDir, 'bundle', 'test-import-negative-main.json'), 'utf8'),
    )
    expect(written.findings.retained_unimported).toContain('oldicon: UnusedLegacyIcon')
  })

  it.each([
    ['unsupported deep import', `import { LegacyIcon } from '@yakit-libs/yakit-ui-icons/dist/oldicon/index.js'`],
    ['dynamic family import', `void import('@yakit-libs/yakit-ui-icons/outline')`],
    ['package re-export', `export { LegacyIcon } from '@yakit-libs/yakit-ui-icons/oldicon/LegacyIcon'`],
  ])('fails closed on %s in production source', async (label, source) => {
    const fixture = await createFixture()
    await writeFile(resolve(fixture.sourceRoot, 'unsupported.ts'), source)

    await expect(
      auditPackageBundle({
        runDir: fixture.runDir,
        mode: 'unsupported-source-negative',
        renderer: 'main',
        dist: fixture.dist,
        packageRoot: fixture.packageRoot,
        sourceRoots: [fixture.sourceRoot],
      }),
    ).rejects.toThrow(/bundle audit failed/)

    const written = JSON.parse(
      await readFile(resolve(fixture.runDir, 'bundle', 'unsupported-source-negative-main.json'), 'utf8'),
    )
    expect(written.findings.forbidden.join('\n'), label).toContain('@yakit-libs/yakit-ui-icons/')
  })

  it('fails closed and records forbidden and retained-unimported findings', async () => {
    const fixture = await createFixture()
    await writeFile(
      resolve(fixture.sourceRoot, 'forbidden.ts'),
      "import { registry } from '@yakit-libs/yakit-ui-icons/registry'",
    )
    await writeFile(
      resolve(fixture.dist, 'extra.js'),
      `const unexpected = makeIcon(renderUnexpected, \`${unusedDisplayName('colorful')}\`)`,
    )

    await expect(
      auditPackageBundle({
        runDir: fixture.runDir,
        mode: 'negative',
        renderer: 'link',
        dist: fixture.dist,
        packageRoot: fixture.packageRoot,
        sourceRoots: [fixture.sourceRoot],
      }),
    ).rejects.toThrow(/bundle audit failed/)

    const written = JSON.parse(await readFile(resolve(fixture.runDir, 'bundle', 'negative-link.json'), 'utf8'))
    expect(written.exit_status).toBe('fail')
    expect(written.findings.forbidden).toHaveLength(1)
    expect(written.findings.retained_unimported).toContain(`colorful: ${unusedDisplayName('colorful')}`)
  })
})
