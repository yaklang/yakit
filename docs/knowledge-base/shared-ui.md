# 共享 UI 组件

来源为 Spin、DropdownMenu、Tree 迁移需求。以 @yakit-libs/yakit-ui 0.3.0 的真实导出为迁移范围。六版共用主渲染端，各自只受已开放页面影响。本次未改路由、入口、版本条件或依赖版本。

## 加载、下拉菜单和树

| 改动点 | 可能影响的已有功能和版本 | 如何回归、预期结果 |
| --- | --- | --- |
| [YakitSpin](../../app/renderer/src/main/src/components/yakitUI/YakitSpin/YakitSpin.tsx) 和 [AutoSpin](../../app/renderer/src/main/src/components/AutoSpin.tsx) | 共用表格、AI 面板、企业授权页。旧尺寸 `default` 映射到 `medium`，容器类加在根节点。原生 Ant Design 表格和列表内部仍使用自己的 Spin。 | 验证延迟、只有提示、加载结束保留输入内容。刷新网站树时圆点靠左，顶部留出 20px。 |
| [YakitDropdownMenu](../../app/renderer/src/main/src/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu.tsx) 和 [YakitDropdown](../../app/renderer/src/main/src/components/yakitUI/YakitDropdownMenu/YakitDropdown.tsx) | 项目管理、插件设置、历史流量、AI 工作区。常规单层菜单使用组件库 DropdownMenuPanel；复杂业务菜单使用原 YakitMenu；右键、指定 align 和原生 menu 配置仍走 antd。 | 检查点击、悬停、禁用、Esc、子菜单和受控关闭。右键菜单跟随鼠标。触发按钮阻止事件冒泡时，需同步更新受控开关。 |
| [YakitTree](../../app/renderer/src/main/src/components/yakitUI/YakitTree/YakitTree.tsx) 和 [Tree](../../app/renderer/src/main/src/components/yakitUI/YakitTree/Tree.ts) | [History 网站树](../../app/renderer/src/main/src/components/WebTree/WebTree.tsx)、企业账号管理、笔记目录、IRify 审计、AI 文件树。自定义字段由 `fieldNames` 指定，文件树需要选中目录时传 `selectDirectory`。 | 展开父节点、勾选单个子节点、查看半选状态。文件搜索后清空搜索词，确认选择与展开状态。 |

运行验证覆盖 Yakit 社区版安装包与 dev 的亮暗色 History 页面。相关回归用例位于三个封装目录的 `__test__` 下。其他版本基于调用关系静态核对，未逐版启动。企业账号管理复验只检查展示和交互，不保存角色。

## 补充接入及迁移边界

- AutoComplete、Cascader、普通 Collapse、TreeSelect 不在 0.3.0 导出中，恢复原有实现和必要的 antd 兼容函数。CollapseText 属于组件库，保留迁移。
- CheckableTagGroup：CVE 查询条件多选、取消与重置，映射旧 disable 属性并保留选中顺序；按安装包恢复标签与搜索框间距；修复共享搜索框在未设宽度时缩成搜索图标的回归。
- TagCopy：保留复制反馈、禁用与空文本拦截；浏览器复制失败时使用 Electron 通道，按真实复制结果通知并回调。
- DropdownMenuPanel：常规菜单使用组件库，复杂菜单保留旧行为，避免多选、定位、自定义样式及子菜单退化。
- SearchInput 的常规搜索已由 Input.Search 接入；Input.OTP、Input.SearchTrigger、Input.Select 无必须迁移的场景。网站树和二进制编辑器的组合按钮已使用组件库基础组件，Tree.WebsiteTree、DropdownButton 后续按需接入。

本轮 Windows 安装包与 dev 亮暗色对照覆盖 CVE 查询、顶部 Codec 复制及字典新增下拉菜单。CVE 网络 + 低危筛选两版均返回 14343 条；复制使用临时文本实际粘贴确认，字典新建弹窗打开后取消，原有数据未修改。全量相关组件和业务回归 59 文件 889 项通过，渲染端 TypeScript 检查通过。未逐版启动其他产品。

## 回归修复

- 代码扫描额外参数：内存扫描 Form.Item 使用 valuePropName="checked"，保证开关正确回填。
- 网站树：仅覆盖组件库树的勾选、半选和禁用颜色，恢复主题色。高级筛选的 Select 空状态补回上下间距。
- Windows 实测亮暗色网站树单选子节点均正确筛出 10 条，取消后恢复 178 条；安装版与 Dev 下拉空状态高度约 130px，未保存临时筛选。

## 表单与菜单回归

以下行为由共享组件提供，适用于各版本中使用这些组件的页面。回归用例在对应的 `yakitUI` 组件目录下。

- AutoCard 同时保留铺满容器的默认样式和页面传入的 className。
- YakitSelect 删除历史标签时同步移除缓存默认值中的该项。读取历史失败时保留页面选项，不触发 onChange。
- Select 和自动补全共用[历史缓存读写](../../app/renderer/src/main/src/components/yakitUI/utils.ts)。保存前先读取历史，读取或解析失败时立即返回原错误，不覆盖旧数据。组件保留原选项，连接恢复后可重试。见[缓存回归用例](../../app/renderer/src/main/src/components/yakitUI/__test__/utils.test.ts)。
- YakitSwitch 仅在方向键实际改变开关状态时通知页面。禁用或加载中不响应方向键。
- YakitInputNumber 解析非空输入失败时保留原值。清空输入时只提交一次 null。
- 基础 DropdownMenu 与 YakitDropdownMenu 共用受控和非受控开关逻辑。选中单项时只通知关闭一次，右键菜单由 antd 通知。
