import { fireEvent, render } from '@testing-library/react'
import type { RJSFSchema, UiSchema } from '@rjsf/utils'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getJsonSchemaListResult, JsonFormWrapper } from '../JsonFormWrapper'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

const renderField = (schema: RJSFSchema, widget: string, uiSchema: UiSchema = {}) => {
  const ref = { current: {} }
  const result = render(
    <JsonFormWrapper
      field="config"
      jsonSchemaListRef={ref}
      schema={{ type: 'object', properties: { target: schema } }}
      uiSchema={{ target: { 'ui:widget': widget, ...uiSchema } }}
      isInline
    />,
  )
  return { ...result, collect: () => getJsonSchemaListResult(ref.current).jsonSchemaSuccess[0]?.value }
}

describe('JsonFormWrapper widget fallback', () => {
  beforeAll(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }))
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it.each(['radio', 'select'])('uses an editable input for %s without choices', (widget) => {
    const { getByRole, collect } = renderField({ type: 'string' }, widget)
    fireEvent.change(getByRole('textbox'), { target: { value: 'sample' } })
    expect(collect()).toEqual({ target: 'sample' })
  })

  it('uses the array editor for checkboxes without choices', () => {
    const { getByRole, getByText, collect } = renderField({ type: 'array', items: { type: 'string' } }, 'checkboxes')
    fireEvent.click(getByText('YakitButton.add'))
    fireEvent.change(getByRole('textbox'), { target: { value: 'item' } })
    expect(collect()).toEqual({ target: ['item'] })
  })

  it('keeps a select with enumerated choices', () => {
    const { getByRole } = renderField({ type: 'string', enum: ['a', 'b'] }, 'select')
    expect(getByRole('combobox')).toBeTruthy()
  })

  it('keeps boolean radio buttons', () => {
    const { getAllByRole } = renderField({ type: 'boolean' }, 'radio')
    expect(getAllByRole('radio')).toHaveLength(2)
  })

  it.each([
    { keyword: 'oneOf', type: undefined },
    { keyword: 'anyOf', type: undefined },
    { keyword: 'oneOf', type: 'object' },
    { keyword: 'anyOf', type: 'object' },
  ] as const)(
    'keeps the $keyword radio selector for type $type and collects the selected branch',
    ({ keyword, type }) => {
      const { getByRole, collect } = renderField(
        {
          type,
          [keyword]: [
            { title: 'URL', type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
            { title: 'File', type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
          ],
        },
        'radio',
      )
      fireEvent.click(getByRole('radio', { name: 'File' }))
      fireEvent.change(getByRole('textbox'), { target: { value: 'sample.txt' } })
      expect(collect()).toEqual({ target: { path: 'sample.txt' } })
    },
  )

  it.each(['oneOf', 'anyOf'])('keeps inline %s branch widgets and classes', (keyword) => {
    const { getByRole } = renderField(
      {
        [keyword]: [
          { title: 'URL', type: 'object', properties: { url: { type: 'string' } } },
          { title: 'File', type: 'object', properties: { path: { type: 'string' } } },
        ],
      },
      'radio',
      {
        [keyword]: [{ url: { 'ui:widget': 'textarea' } }, { path: { 'ui:classNames': 'file-path' } }],
      },
    )
    expect(getByRole('textbox').tagName).toBe('TEXTAREA')
    fireEvent.click(getByRole('radio', { name: 'File' }))
    expect(getByRole('textbox').tagName).toBe('INPUT')
    expect(getByRole('textbox').closest('.file-path.json-schema-row-form')).toBeTruthy()
  })

  it('keeps enumerated radio buttons', () => {
    const { getAllByRole, collect } = renderField({ type: 'string', enum: ['a', 'b'] }, 'radio')
    fireEvent.click(getAllByRole('radio')[1])
    expect(collect()).toEqual({ target: 'b' })
  })

  it('keeps enumerated checkboxes', () => {
    const { getAllByRole, collect } = renderField(
      { type: 'array', uniqueItems: true, items: { type: 'string', enum: ['a', 'b'] } },
      'checkboxes',
    )
    fireEvent.click(getAllByRole('checkbox')[0])
    expect(collect()).toEqual({ target: ['a'] })
  })

  it('keeps a multi select for unique enumerated arrays', () => {
    const { getByRole, queryByText } = renderField(
      { type: 'array', uniqueItems: true, items: { type: 'string', enum: ['a', 'b'] } },
      'select',
    )
    expect(getByRole('combobox')).toBeTruthy()
    expect(queryByText('YakitButton.add')).toBeNull()
  })

  it('uses the array editor for select with enum but without uniqueItems', () => {
    const { getByText, queryByRole } = renderField(
      { type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
      'select',
    )
    expect(getByText('YakitButton.add')).toBeTruthy()
    fireEvent.click(getByText('YakitButton.add'))
    expect(queryByRole('combobox')).toBeTruthy()
  })

  it.each(['RadioWidget', 'SelectWidget'] as const)('uses an editable input for %s without choices', (widget) => {
    const { getByRole, collect } = renderField({ type: 'string' }, widget)
    fireEvent.change(getByRole('textbox'), { target: { value: 'sample' } })
    expect(collect()).toEqual({ target: 'sample' })
  })

  it('keeps enumerated RadioWidget buttons', () => {
    const { getAllByRole, collect } = renderField({ type: 'string', enum: ['a', 'b'] }, 'RadioWidget')
    fireEvent.click(getAllByRole('radio')[1])
    expect(collect()).toEqual({ target: 'b' })
  })

  it('keeps a SelectWidget with enumerated choices', () => {
    const { getByRole } = renderField({ type: 'string', enum: ['a', 'b'] }, 'SelectWidget')
    expect(getByRole('combobox')).toBeTruthy()
  })

  it('uses the array editor for CheckboxesWidget without choices', () => {
    const { getByRole, getByText, collect } = renderField(
      { type: 'array', items: { type: 'string' } },
      'CheckboxesWidget',
    )
    fireEvent.click(getByText('YakitButton.add'))
    fireEvent.change(getByRole('textbox'), { target: { value: 'item' } })
    expect(collect()).toEqual({ target: ['item'] })
  })

  it('keeps enumerated CheckboxesWidget options', () => {
    const { getAllByRole, collect } = renderField(
      { type: 'array', uniqueItems: true, items: { type: 'string', enum: ['a', 'b'] } },
      'CheckboxesWidget',
    )
    fireEvent.click(getAllByRole('checkbox')[0])
    expect(collect()).toEqual({ target: ['a'] })
  })

  it('falls back when a oneOf field is given a non-choice widget', () => {
    const { getByRole, queryByRole, collect } = renderField(
      {
        oneOf: [
          { title: 'URL', type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
          { title: 'File', type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        ],
      },
      'CheckboxWidget',
    )
    expect(queryByRole('checkbox')).toBeNull()
    expect(getByRole('combobox')).toBeTruthy()
    fireEvent.change(getByRole('textbox'), { target: { value: 'https://example.com' } })
    expect(collect()).toEqual({ target: { url: 'https://example.com' } })
  })

  it('uses an editable input for CheckboxWidget on a string field', () => {
    const { getByRole, queryByRole, collect } = renderField({ type: 'string' }, 'CheckboxWidget')
    expect(queryByRole('checkbox')).toBeNull()
    fireEvent.change(getByRole('textbox'), { target: { value: 'sample' } })
    expect(collect()).toEqual({ target: 'sample' })
  })

  it('keeps TimeWidget on a string field', () => {
    const { container } = renderField({ type: 'string' }, 'TimeWidget')
    expect(container.querySelector('input[type="time"]')).toBeTruthy()
  })

  it('uses the array editor for TimeWidget on an array field', () => {
    const { container, getByRole, getByText, collect } = renderField(
      { type: 'array', items: { type: 'string' } },
      'TimeWidget',
    )
    expect(container.querySelector('input[type="time"]')).toBeNull()
    fireEvent.click(getByText('YakitButton.add'))
    fireEvent.change(getByRole('textbox'), { target: { value: 'item' } })
    expect(collect()).toEqual({ target: ['item'] })
  })
})
