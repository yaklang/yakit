import { render, screen } from '@testing-library/react'
import { Form } from 'antd'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(window as any).require = () => ({ ipcRenderer: { invoke: vi.fn() } })
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'en' }, i18nRefresh: 0 }),
}))

vi.mock('@/pages/httpRequestBuilder/HTTPRequestBuilder', () => ({
  VariableList: () => null,
}))

vi.mock('../HttpQueryAdvancedConfig', () => ({
  MatchersList: () => (
    <Form.Item name="matchers" hidden>
      <input data-testid="matchers-field" />
    </Form.Item>
  ),
  ExtractorsList: () => (
    <Form.Item name="extractors" hidden>
      <input data-testid="extractors-field" />
    </Form.Item>
  ),
}))

vi.mock('../MatcherAndExtractionCard/MatcherAndExtractionCardShared', () => ({
  onFilterEmptySubMatcher: vi.fn(),
  ExtractionResultsContent: () => null,
}))

vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: vi.fn(),
}))

vi.mock('@/utils/notification', () => ({
  yakitFailed: vi.fn(),
  yakitNotify: vi.fn(),
}))

import YakitCollapse from '@/components/yakitUI/YakitCollapse/YakitCollapse'
import { ExtractorsPanel, MatchersPanel } from '../FuzzerConfigPanels'

const noop = () => {}

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})

const Harness: React.FC<{ open: boolean; matchers?: any[]; extractors?: any[] }> = ({
  open,
  matchers = [{ SubMatchers: [{ Group: ['admin'] }] }],
  extractors = [{ Name: 'data_0', Groups: ['admin'] }],
}) => {
  const [form] = Form.useForm()
  return (
    <Form
      form={form}
      initialValues={{
        matchers,
        extractors,
      }}
    >
      <YakitCollapse activeKey={open ? ['匹配器', '数据提取器'] : []} destroyInactivePanel={true} onChange={noop}>
        <MatchersPanel key="匹配器" onAddMatchingAndExtractionCard={noop} onEdit={noop} onSetValue={noop} />
        <ExtractorsPanel key="数据提取器" onAddMatchingAndExtractionCard={noop} onEdit={noop} onSetValue={noop} />
      </YakitCollapse>
    </Form>
  )
}

describe('config panel counts when the collapse destroys its content', () => {
  it('keeps matcher and extractor counts after the panels are collapsed', () => {
    const { rerender } = render(<Harness open={true} />)
    expect(screen.getByTestId('matchers-field')).toBeTruthy()
    expect(screen.getByTestId('extractors-field')).toBeTruthy()

    rerender(<Harness open={false} />)
    expect(screen.queryByTestId('matchers-field')).toBeNull()
    expect(screen.queryByTestId('extractors-field')).toBeNull()
    expect(screen.getAllByText('1')).toHaveLength(2)
  })

  it('counts a legacy flat matcher restored from old cache', () => {
    const legacyMatcher = { SubMatchers: [], MatcherType: 'word', Group: ['admin'] }
    const { rerender } = render(<Harness open={true} matchers={[legacyMatcher]} extractors={[]} />)
    rerender(<Harness open={false} matchers={[legacyMatcher]} extractors={[]} />)
    expect(screen.getByText('1')).toBeTruthy()
  })
})
