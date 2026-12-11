import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fuzzerBinaryFoldThresholdOptions, useFuzzerBinaryFold } from '../fuzzerBinaryFold'

const Probe = ({ global }: { global: boolean }) => {
  const fold = useFuzzerBinaryFold(global)
  return (
    <div>
      <span data-testid="fold">{String(fold.foldBinaryFuzztag)}</span>
      <span data-testid="threshold">{fold.binaryFoldThreshold}</span>
      <button onClick={() => fold.setFoldBinaryFuzztag(!fold.foldBinaryFuzztag)}>toggle</button>
      <button onClick={() => fold.setBinaryFoldThreshold(0)}>fold-all</button>
    </div>
  )
}

describe('Fuzzer 二进制折叠', () => {
  it('默认跟随全局开关，阈值 32，0 表示全部折叠', () => {
    const options = fuzzerBinaryFoldThresholdOptions((key, params) =>
      params?.value === undefined ? key : String(params.value),
    )
    expect(options.map((item) => item.value)).toEqual([32, 16, 64, 0])
    expect(options.find((item) => item.value === 0)?.label).toBe('YakitEditor.binaryFoldAll')

    const view = render(<Probe global />)
    expect(screen.getByTestId('fold')).toHaveTextContent('true')
    expect(screen.getByTestId('threshold')).toHaveTextContent('32')
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }))
    expect(screen.getByTestId('fold')).toHaveTextContent('false')
    fireEvent.click(screen.getByRole('button', { name: 'fold-all' }))
    expect(screen.getByTestId('threshold')).toHaveTextContent('0')
    view.rerender(<Probe global={false} />)
    expect(screen.getByTestId('fold')).toHaveTextContent('false')
  })
})
