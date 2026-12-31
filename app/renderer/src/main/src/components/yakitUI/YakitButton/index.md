## YakitButton

主窗口、辅助窗口和引擎连接页均已加载 `@yakit-libs/yakit-ui/style.css`，由 PostCSS 移除库内的全局 reset。
按钮和其他已迁移的组件共用 `@yakit-libs/yakit-ui` 的入口。

```tsx
import { Button } from '@yakit-libs/yakit-ui'

export const SaveButton = () => (
  <Button type="primary" size="medium" htmlType="submit">
    保存
  </Button>
)
```

已有的 `YakitButton` 使用同一个组件库按钮，保留旧尺寸名称，默认关闭点击波纹，并继承 Ant Design Form 的禁用状态。显式传入 `disabled` 时以按钮自身的值为准。

| YakitButton 尺寸 | Button 尺寸 | 默认高度 |
| ---------------- | ----------- | -------- |
| small            | small       | 20px     |
| middle（默认）   | medium      | 24px     |
| large            | large       | 28px     |
| max              | huge        | 32px     |

`type` 默认为 `primary`，`colors` 优先于 `danger`。其他参数见 [组件库文档](https://www.npmjs.com/package/@yakit-libs/yakit-ui) 和 `ButtonProps`。
