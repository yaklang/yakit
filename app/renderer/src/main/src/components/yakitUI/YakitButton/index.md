## YakitButton

主窗口、辅助窗口和引擎连接页均已加载 `@yakit-libs/yakit-ui/style.css`。新代码可直接使用组件库。

```tsx
import { Button } from '@yakit-libs/yakit-ui'

export const SaveButton = () => (
  <Button type="primary" size="medium" htmlType="submit">
    保存
  </Button>
)
```

已有的 `YakitButton` 使用同一个组件库按钮，保留旧尺寸名称，默认关闭点击波纹，并继承 Ant Design Form 的禁用状态。显式传入 `disabled` 时以按钮自身的值为准。

原先直接使用 Ant Design Button 的页面通过 `LegacyButton` 保留 `link`、`dashed` 等类型，以及 24px 和 32px 两档高度。两种兼容组件的样式集中在 `src/styles/yakit-ui.css`，通过 `data-yakit-button` 区分。

| YakitButton 尺寸 | Button 尺寸 | 默认高度 |
| ---------------- | ----------- | -------- |
| small            | small       | 20px     |
| middle（默认）   | medium      | 24px     |
| large            | large       | 28px     |
| max              | huge        | 32px     |

`type` 默认为 `primary`，`colors` 优先于 `danger`。其他参数见 [组件库文档](https://www.npmjs.com/package/@yakit-libs/yakit-ui) 和 `ButtonProps`。
