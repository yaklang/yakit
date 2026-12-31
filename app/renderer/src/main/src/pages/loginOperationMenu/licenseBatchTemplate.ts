export async function createLicenseBatchTemplate(sheetName: string, instructions: string) {
  const { default: XLSX } = await import('xlsx-js-style')
  const workbook = XLSX.utils.book_new()
  // 批量接口识别固定的中文表头，并从首表 A 列读取申请码。说明只占用 B1。
  const sheet = XLSX.utils.aoa_to_sheet([['申请码', instructions]])
  sheet['!cols'] = [{ wch: 52 }, { wch: 85 }]
  sheet['!rows'] = [{ hpt: 90 }]
  sheet.A1.s = {
    font: { bold: true, sz: 14, color: { rgb: 'FFFFFF' } },
    fill: { fgColor: { rgb: '235582' } },
    alignment: { horizontal: 'center', vertical: 'center' },
  }
  sheet.B1.s = {
    font: { sz: 11, color: { rgb: '183952' } },
    fill: { fgColor: { rgb: 'EAF4FC' } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
  }
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName)
  return new Uint8Array(XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }))
}
