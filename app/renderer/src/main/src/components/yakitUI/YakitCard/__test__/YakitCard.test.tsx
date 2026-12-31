import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { AutoCard } from '../../../AutoCard'
import { YakitCard } from '../YakitCard'

it('保留无边框、头部操作和正文的自定义样式', () => {
  const { container } = render(
    <YakitCard
      bordered={false}
      title="记录"
      extra={<button>刷新</button>}
      headClassName="heading"
      headStyle={{ height: 40 }}
      bodyClassName="content"
      bodyStyle={{ padding: 0 }}
    >
      详情
    </YakitCard>,
  )
  expect(container.firstElementChild).toHaveClass('yakit-card-bordered-hidden')
  const header = screen.getByText('记录').closest('.heading')
  expect(header).toHaveStyle({ height: '40px' })
  expect(header).toContainElement(screen.getByRole('button'))
  expect(screen.getByText('详情')).toHaveClass('content')
  expect(screen.getByText('详情')).toHaveStyle({ padding: '0px' })
})

it('AutoCard 随容器铺满，保留正文零内边距且无标题时不占头部空间', () => {
  const { container } = render(
    <AutoCard className="list-card" bodyStyle={{ padding: 0 }}>
      列表
    </AutoCard>,
  )
  expect(container.firstElementChild).toHaveClass('list-card')
  expect(container.firstElementChild).toHaveStyle({ height: '100%', width: '100%' })
  expect(container.querySelector('.yakit-card-header')).toBeNull()
  expect(screen.getByText('列表')).toHaveStyle({ padding: '0px' })
})
