import React from 'react'
import type * as Antd from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import MITMFiltersModal, { getMitmHijackFilter } from '../MITMFiltersModal'
import MITMContext, { MITMVersion } from '../../Context/MITMContext'
import { YakitRoute } from '@/enums/yakitRoute'
import { defaultMITMFilterData } from '@/defaultConstants/mitm'
import { yakitNotify } from '@/utils/notification'
import { getRemoteValue } from '@/utils/kv'

const rpc = vi.hoisted(() => {
  Object.assign(window, { require: () => ({ ipcRenderer: {} }) })
  return { get: vi.fn(), save: vi.fn(), getFilter: vi.fn() }
})
vi.mock('../../MITMHacker/utils', () => ({
  grpcMITMHijackGetFilter: rpc.get,
  grpcMITMHijackSetFilter: rpc.save,
  grpcMITMGetFilter: rpc.getFilter,
  grpcClientMITMfilter: () => ({ on: vi.fn(), remove: vi.fn() }),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(), setRemoteValue: vi.fn() }))
vi.mock('@/utils/notification', () => ({ info: vi.fn(), yakitFailed: vi.fn(), warn: vi.fn(), yakitNotify: vi.fn() }))
vi.mock('@/utils/openWebsite', () => ({ saveABSFileToOpen: vi.fn() }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('antd', async (importOriginal) => ({
  ...(await importOriginal<typeof Antd>()),
  Tooltip: ({ title, children }: any) => React.cloneElement(children, { 'aria-label': title }),
}))
vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({
  YakitEditor: ({ value, setValue }: any) => <textarea value={value} onChange={(e) => setValue(e.target.value)} />,
}))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ open, onOpenChange, content }: any) => (
    <>
      <button onClick={() => onOpenChange(true)}>History</button>
      {open && content}
    </>
  ),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: vi.fn(),
  YAKIT_IMPERATIVE_MODAL_Z_INDEX_OFFSET: 100,
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: ({ children, subTitle, open, onOk, okText }: any) =>
    open && (
      <div>
        {subTitle}
        {children}
        <button onClick={onOk}>{okText === 'YakitButton.import' ? okText : 'Apply'}</button>
      </div>
    ),
}))
const setFormValue = vi.fn()
vi.mock('../MITMFilters', () => ({
  default: () => null,
  onFilterEmptyMITMAdvancedFilters: (filters: any[]) => filters.filter((filter) => filter.Group?.length),
  MITMFilters: React.forwardRef(({ filter }: any, ref) => {
    React.useImperativeHandle(ref, () => ({ getFormValue: () => filter || {}, setFormValue }))
    return null
  }),
}))

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  rpc.get.mockResolvedValue({
    FilterData: { ...defaultMITMFilterData, IncludeUri: [{ MatcherType: 'word', Group: ['/login'] }] },
  })
  rpc.getFilter.mockResolvedValue({ FilterData: defaultMITMFilterData })
  rpc.save.mockResolvedValue({})
})

const showSettings = (version: MITMVersion, filterType: 'filter' | 'hijackFilter' = 'hijackFilter') =>
  render(
    <MITMContext.Provider value={{ mitmStore: { version, route: YakitRoute.MITMHacker } }}>
      <MITMFiltersModal filterType={filterType} isStartMITM visible setVisible={vi.fn()} />
    </MITMContext.Provider>,
  )

describe('MITM filter import and history', () => {
  const ports = { includePorts: ['8000 - 9000'], excludePorts: ['80，443'] }
  const normalized = { includePorts: ['8000-9000'], excludePorts: ['80,443'] }

  const importJSON = async (baseFilter: typeof ports) => {
    showSettings(MITMVersion.V2, 'filter')
    fireEvent.click(await screen.findByRole('button', { name: 'MITMFiltersModal.import_configuration' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: JSON.stringify({ baseFilter }) } })
    fireEvent.click(screen.getByText('YakitButton.import'))
  }

  it('keeps the current form and leaves invalid JSON port settings open for correction', async () => {
    const baseFilter = { ...ports, excludePorts: ['9000-8000'] }
    await importJSON(baseFilter)
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.stringContaining('MITMFilters.exclude'))
    expect(setFormValue).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toHaveValue(JSON.stringify({ baseFilter }))
  })

  it('normalizes both port groups before displaying an imported configuration', async () => {
    await importJSON(ports)
    expect(setFormValue).toHaveBeenCalledWith(normalized)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('normalizes both port groups when a saved configuration is selected', async () => {
    vi.mocked(getRemoteValue).mockResolvedValueOnce(JSON.stringify([{ filterName: 'saved ports', filter: ports }]))
    showSettings(MITMVersion.V2, 'filter')
    fireEvent.click(screen.getByText('History'))
    fireEvent.click(await screen.findByText('saved ports'))
    expect(setFormValue).toHaveBeenCalledWith(normalized)
  })
})

describe('conditional hijack behavior settings', () => {
  it.each([MITMVersion.V1, MITMVersion.V2])(
    'saves either behavior with the matching rule for version %s',
    async (version) => {
      showSettings(version)
      const matched = screen.getByRole('radio', { name: 'MITMFiltersModal.hijack_matched_only' })
      const manual = screen.getByRole('radio', { name: 'MITMFiltersModal.hijack_switch_manual' })
      await waitFor(() => expect(rpc.get).toHaveBeenCalled())
      expect(matched).toBeChecked()
      expect(screen.getByText('3、MITMFiltersModal.hijack_filter_priority_tip')).toBeInTheDocument()
      fireEvent.click(manual)
      fireEvent.click(screen.getByText('Apply'))
      await waitFor(() =>
        expect(rpc.save).toHaveBeenLastCalledWith(
          expect.objectContaining({
            version,
            FilterData: expect.objectContaining({
              HijackToManual: true,
              IncludeUri: [{ MatcherType: 'word', Group: ['/login'], RuleName: undefined }],
            }),
          }),
        ),
      )
      fireEvent.click(matched)
      fireEvent.click(screen.getByText('Apply'))
      await waitFor(() =>
        expect(rpc.save).toHaveBeenLastCalledWith(
          expect.objectContaining({
            FilterData: expect.objectContaining({ HijackToManual: false }),
          }),
        ),
      )
    },
  )

  it('blocks apply when the hidden include group contains an invalid port', async () => {
    rpc.get.mockResolvedValue({
      FilterData: { ...defaultMITMFilterData, HijackToManual: true, IncludePorts: ['9000-8000'] },
    })
    showSettings(MITMVersion.V2)
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'MITMFiltersModal.hijack_switch_manual' })).toBeChecked(),
    )
    fireEvent.click(screen.getByText('Apply'))
    expect(rpc.save).not.toHaveBeenCalled()
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.stringContaining('MITMFilters.include'))
  })

  it('restores the saved behavior when settings reopen', async () => {
    rpc.get.mockResolvedValue({ FilterData: { ...defaultMITMFilterData, HijackToManual: true } })
    showSettings(MITMVersion.V2)
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'MITMFiltersModal.hijack_switch_manual' })).toBeChecked(),
    )
  })

  it('does not offer hijack behavior in the ordinary traffic filter', async () => {
    showSettings(MITMVersion.V2, 'filter')
    await waitFor(() => expect(rpc.getFilter).toHaveBeenCalled())
    expect(screen.queryByRole('radio', { name: 'MITMFiltersModal.hijack_switch_manual' })).not.toBeInTheDocument()
  })

  it('does not treat the behavior alone as a configured condition', () => {
    expect(getMitmHijackFilter({ hijackToManual: true }, [])).toBe(false)
    expect(getMitmHijackFilter({ hijackToManual: true, includeUri: ['/login'] }, [])).toBe(true)
    expect(getMitmHijackFilter({ hijackToManual: true, includePorts: ['80', '8000-9000'] }, [])).toBe(true)
    expect(getMitmHijackFilter({ hijackToManual: true, excludePorts: ['8080'] }, [])).toBe(true)
  })
})
