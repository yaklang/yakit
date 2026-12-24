import React from 'react'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MITMFilters, type MITMFilterSchema } from '../MITMFilters'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCardShared', () => ({}))
vi.mock('@/pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCard', () => ({}))
vi.mock('@/components/YakitCombinationSearch/YakitCombinationSearch', () => ({}))

vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }))
afterAll(() => vi.unstubAllGlobals())
afterEach(cleanup)

const tab = (group: string) => screen.getByText(new RegExp(`^MITMFilters\\.${group}\\b`))
const input = (field: string) => screen.getByRole('combobox', { name: `MITMFilters.${field}` })

describe('MITM basic filter tabs', () => {
  it('counts configured fields in both groups without counting hidden JS settings', () => {
    const filter = {
      includePorts: ['80', '443'],
      includeUri: ['/app'],
      excludeSuffix: ['.png'],
      filterBundledStaticJS: true,
    }
    render(<MITMFilters filterType="hijackFilter" filter={filter} />)
    expect(tab('include')).toHaveTextContent('MITMFilters.include (2)')
    expect(tab('exclude')).toHaveTextContent('MITMFilters.exclude (1)')
  })

  it('resets safely on empty form data', () => {
    const ref = React.createRef<{ setFormValue: (value: MITMFilterSchema | null) => void }>()
    render(<MITMFilters ref={ref} filterType="hijackFilter" filter={{ includePorts: ['443'] }} />)
    act(() => ref.current?.setFormValue(null))
    expect(tab('include')).toHaveTextContent(/^MITMFilters\.include$/)
    expect(tab('exclude')).toHaveTextContent(/^MITMFilters\.exclude$/)
  })

  it('preserves newly loaded fields when toggling JS in the same update', () => {
    const ref = React.createRef<{
      getFormValue: () => MITMFilterSchema
      setFormValue: (value: MITMFilterSchema) => void
    }>()
    render(<MITMFilters ref={ref} filterType="filter" />)
    const toggle = screen.getByRole('switch')
    act(() => {
      ref.current?.setFormValue({ includePorts: ['443'], filterBundledStaticJS: true })
      fireEvent.click(toggle)
    })
    expect(ref.current?.getFormValue()).toMatchObject({ includePorts: ['443'], filterBundledStaticJS: false })
  })

  it('switches the entire form and retains both groups when saving', { timeout: 10000 }, async () => {
    const user = userEvent.setup()
    const enterTag = async (field: string, value: string) => {
      const control = input(field)
      await user.click(control)
      fireEvent.change(control, { target: { value } })
    }
    const ref = React.createRef<{ getFormValue: () => MITMFilterSchema }>()
    render(<MITMFilters ref={ref} filterType="filter" />)

    expect(screen.getByRole('radio', { name: 'MITMFilters.exclude (1)' })).toBeChecked()
    await user.click(tab('include'))
    expect(screen.getByRole('radio', { name: 'MITMFilters.include' })).toBeChecked()
    expect(screen.getAllByRole('combobox')).toHaveLength(4)
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    await enterTag('hostname', 'app.test')
    await enterTag('ports', '8000-9000')
    await user.click(tab('exclude'))

    expect(screen.getByRole('radio', { name: 'MITMFilters.exclude (1)' })).toBeChecked()
    expect(tab('include')).toHaveTextContent('MITMFilters.include (2)')
    expect(screen.getAllByRole('combobox')).toHaveLength(6)
    expect(screen.queryByText('app.test')).not.toBeInTheDocument()
    expect(screen.queryByText('8000-9000')).not.toBeInTheDocument()
    expect(input('contentTypes')).toBeInTheDocument()
    await user.click(screen.getByRole('switch'))
    await enterTag('method', 'OPTIONS')
    await enterTag('ports', '8080')
    await user.click(tab('include'))

    expect(screen.getByText('app.test')).toBeInTheDocument()
    expect(screen.getByText('8000-9000')).toBeInTheDocument()
    expect(screen.queryByText('8080')).not.toBeInTheDocument()
    expect(ref.current?.getFormValue()).toMatchObject({
      includeHostname: ['app.test'],
      includePorts: ['8000-9000'],
      excludePorts: ['8080'],
      excludeMethod: ['OPTIONS'],
      filterBundledStaticJS: false,
    })
  })

  it('flags invalid ports inline and normalizes pasted ranges', async () => {
    const user = userEvent.setup()
    const ref = React.createRef<{ getFormValue: () => MITMFilterSchema }>()
    render(<MITMFilters filterType="filter" ref={ref} />)
    await user.click(input('ports'))
    await user.paste('8000 - 9000，443')
    expect(input('ports')).toHaveValue('8000 - 9000，443')
    await user.tab()
    await waitFor(() => expect(ref.current?.getFormValue().excludePorts).toEqual(['8000-9000,443']))
    await user.click(input('ports'))
    await user.paste('65536')
    await user.tab()
    expect(await screen.findByText('MITMFilters.invalidPorts')).toBeInTheDocument()
  })

  it('restores saved paths and suffixes without exposing the JS switch in hijack mode', async () => {
    const user = userEvent.setup()
    const filter = { includeUri: ['/app'], excludeUri: ['/assets'], includeSuffix: ['.html'], excludeSuffix: ['.png'] }
    render(<MITMFilters filterType="hijackFilter" filter={filter} />)
    expect(screen.getByText('/assets')).toBeInTheDocument()
    expect(screen.getByText('.png')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    await user.click(tab('include'))
    expect(screen.getByText('/app')).toBeInTheDocument()
    expect(screen.getByText('.html')).toBeInTheDocument()
  })
})
