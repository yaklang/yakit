import { fireEvent, render, waitFor } from '@testing-library/react'
import JsonForm from '@rjsf/antd'
import validator from '@rjsf/validator-ajv8'
import type { UiSchema } from '@rjsf/utils'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import ObjectFieldTemplate from '../ObjectFieldTemplate'
import WidgetFallbackField from '../WidgetFallbackField'

const formProps = {
  validator,
  templates: { ObjectFieldTemplate },
  fields: { SchemaField: WidgetFallbackField },
}

const renderGrid = (grid: unknown[], required: string[] = [], onSubmit = vi.fn()) =>
  render(
    <JsonForm
      schema={{
        type: 'object',
        required,
        properties: { url: { type: 'string' }, targets: { type: 'string' }, secret: { type: 'string' } },
      }}
      uiSchema={{ 'ui:grid': grid, url: { 'ui:widget': 'textarea' }, secret: { 'ui:widget': 'hidden' } }}
      {...formProps}
      onSubmit={onSubmit}
    />,
  )

const getFieldCol = (container: HTMLElement, selector: string) =>
  container.querySelector(selector)?.closest('.field')?.parentElement ?? null

describe('ObjectFieldTemplate', () => {
  beforeAll(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }))
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    { grid: [] },
    { grid: [null] },
    { grid: [{ missing: 12 }] },
    { grid: [{ url: 0, targets: 0 }] },
    { grid: [{ url: 0, missing: 12 }] },
    { grid: [{ secret: 24 }] },
  ])('falls back for $grid', ({ grid }) => {
    const { getAllByRole } = renderGrid(grid)
    const fields = getAllByRole('textbox')
    expect(fields.map((field) => field.tagName)).toEqual(['TEXTAREA', 'INPUT'])
    for (const field of fields) expect(field.closest('.ant-col-0')).toBeNull()
  })

  it('restores a zero-width required field without changing the other column', () => {
    const { container } = renderGrid([{ url: 0, targets: 24 }], ['url'])
    expect(container.querySelector('.ant-col-0')).toBeNull()
    expect(container.querySelector('textarea')).toBeTruthy()
    expect(container.querySelector('.ant-col-24 input')).toBeTruthy()
  })

  it('submits a restored required field and a field without a widget', async () => {
    const onSubmit = vi.fn()
    const { getAllByRole, container } = renderGrid([{ url: 0, targets: 24 }], ['url'], onSubmit)
    const [url, targets] = getAllByRole('textbox')
    fireEvent.change(url, { target: { value: 'https://example.com' } })
    fireEvent.change(targets, { target: { value: 'sample' } })
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit.mock.calls[0][0].formData).toEqual({ url: 'https://example.com', targets: 'sample' })
  })

  it('appends missing fields once and keeps the first valid column in grid order', () => {
    const { getAllByRole, container } = renderGrid([{ targets: 8, missing: 16 }, null, { targets: 12, secret: 12 }])
    expect(getAllByRole('textbox').map((field) => field.tagName)).toEqual(['INPUT', 'TEXTAREA'])
    expect(container.querySelector('.ant-col-8 input')).toBeTruthy()
    expect(container.querySelector('input[type="hidden"]')).toBeNull()
  })

  it('uses default widths for invalid spans', () => {
    const { container } = renderGrid([{ url: -1, targets: 30 }])
    expect(container.querySelector('.ant-col--1, .ant-col-30')).toBeNull()
    expect(getFieldCol(container, 'textarea')?.classList.contains('ant-col-24')).toBe(true)
    expect(getFieldCol(container, 'input')?.classList.contains('ant-col-24')).toBe(true)
  })

  it.each(['12', '0'] as const)('converts string column width %j to a numeric span', (width) => {
    const { container } = renderGrid([{ url: width, targets: 12 }])
    expect(container.querySelector(`.ant-col-${width} textarea`)).toBeTruthy()
    expect(container.querySelector('.ant-col-12 input')).toBeTruthy()
  })

  it.each([' ', 'abc', 12.5] as const)('uses default widths for invalid span %j', (width) => {
    const { container } = renderGrid([{ url: width, targets: 12 }])
    expect(container.querySelector('.ant-col-12 input')).toBeTruthy()
    expect(getFieldCol(container, 'textarea')?.classList.contains('ant-col-24')).toBe(true)
    expect(getFieldCol(container, 'input')?.classList.contains('ant-col-12')).toBe(true)
    expect(container.querySelectorAll('textarea, input')).toHaveLength(2)
  })

  it('keeps explicit zero widths and the default widget in a valid row', () => {
    const { container } = renderGrid([null, { url: 0, targets: 12 }])
    expect(container.querySelector('.ant-col-0 textarea')).toBeTruthy()
    expect(container.querySelector('.ant-col-12 input')).toBeTruthy()
  })

  it.each(['unknownWidget', '', null, false, 'checkbox', 'constructor'])(
    'falls back to the string input for widget %j without losing sibling fields',
    (widget) => {
      const { getAllByRole } = render(
        <JsonForm
          schema={{ type: 'object', properties: { url: { type: 'string' }, targets: { type: 'string' } } }}
          uiSchema={{ url: { 'ui:widget': 'textarea' }, targets: { 'ui:widget': widget } } as UiSchema}
          {...formProps}
        />,
      )
      expect(getAllByRole('textbox').map((field) => field.tagName)).toEqual(['TEXTAREA', 'INPUT'])
    },
  )

  it('preserves registered widgets and other options while restoring nested boolean fields', () => {
    const { getByRole, getByText } = render(
      <JsonForm
        schema={{
          type: 'object',
          properties: {
            path: { type: 'string' },
            group: { type: 'object', properties: { enabled: { type: 'boolean' } } },
          },
        }}
        uiSchema={{
          path: { 'ui:widget': 'folder' },
          group: { enabled: { 'ui:options': { widget: 'missing', disabled: true } } },
        }}
        widgets={{ folder: () => <span>Folder picker</span> }}
        {...formProps}
      />,
    )
    expect(getByText('Folder picker')).toBeTruthy()
    expect(getByRole('checkbox').hasAttribute('disabled')).toBe(true)
  })

  it('submits edited array items after falling back at both levels', async () => {
    const onSubmit = vi.fn()
    const uiSchema = { 'ui:widget': 'missing', items: { 'ui:options': { widget: 'missing' } } }
    const { getByRole, container } = render(
      <JsonForm
        {...formProps}
        schema={{ type: 'array', items: { type: 'string' } }}
        uiSchema={uiSchema}
        formData={['initial']}
        onSubmit={onSubmit}
      />,
    )
    fireEvent.change(getByRole('textbox'), { target: { value: 'edited' } })
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit.mock.calls[0][0].formData).toEqual(['edited'])
    expect(uiSchema['ui:widget']).toBe('missing')
    expect(uiSchema.items['ui:options'].widget).toBe('missing')
  })
})
