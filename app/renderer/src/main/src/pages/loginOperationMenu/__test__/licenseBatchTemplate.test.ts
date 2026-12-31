import { describe, expect, it } from 'vitest'
import { read, utils } from 'xlsx'
import en from '@/locales/en/admin.json'
import zh from '@/locales/zh/admin.json'
import zhTW from '@/locales/zh-TW/admin.json'
import { createLicenseBatchTemplate } from '../licenseBatchTemplate'

describe('批量激活申请码模板', () => {
  it.each([
    ['申请码填写', zh.BatchLicense],
    ['申請碼填寫', zhTW.BatchLicense],
    ['Application codes', en.BatchLicense],
  ] as const)('「%s」仅在首行放入固定表头和本地化说明', async (expectedName, messages) => {
    const { templateSheet, templateInstructions } = messages
    const bytes = await createLicenseBatchTemplate(templateSheet, templateInstructions)
    const workbook = read(bytes, { type: 'array', cellStyles: true })
    expect(workbook.SheetNames).toEqual([expectedName])
    const sheet = workbook.Sheets[expectedName]
    expect(sheet['!ref']).toBe('A1:B1')
    expect(sheet.A1.v).toBe('申请码')
    expect(sheet.B1.v).toBe(templateInstructions)
    expect(sheet.B1.v).toMatch(/A2[\s\S]*A3[\s\S]*1,?000[\s\S]*10 MB[\s\S]*B/)
    expect(sheet['!cols']?.[0].wch).toBeGreaterThanOrEqual(48)
    expect(sheet['!cols']?.[1].wch).toBeGreaterThanOrEqual(64)
    expect(sheet['!rows']?.[0].hpt).toBeGreaterThanOrEqual(72)
  })

  it('从 A2 开始逐行粘贴长申请码，不夹带示例或说明行', async () => {
    const bytes = await createLicenseBatchTemplate('申请码填写', '从 A2 开始填写')
    const sheet = read(bytes, { type: 'array' }).Sheets['申请码填写']
    const codes = ['0000' + 'abc123'.repeat(256), 'def456'.repeat(256)]
    for (const [index, code] of codes.entries()) {
      utils.sheet_add_aoa(sheet, [[code]], { origin: 'A' + (index + 2) })
      expect(utils.sheet_to_json(sheet, { header: 1, range: 1 })).toEqual(codes.slice(0, index + 1).map((v) => [v]))
    }
  })
})
