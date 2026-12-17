import type { FC, ReactNode } from 'react'
import { useControllableValue, useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import { ChevronDownOutlined, ChevronRightOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import styles from './AIContextCollapse.module.scss'

export interface AIContextCollapseProps {
  title: ReactNode
  extra?: ReactNode
  /** 非受控初始展开，默认展开 */
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** 标题上方分割线，默认展示；首个分组传 false */
  divider?: boolean
  className?: string
  children?: ReactNode
}

/** 右侧面板分组：可选分割线 + 可折叠标题与内容 */
export const AIContextCollapse: FC<AIContextCollapseProps> = (props) => {
  const { title, extra, divider = true, className, children } = props
  const [open, setOpen] = useControllableValue<boolean>(props, {
    defaultValue: true,
    defaultValuePropName: 'defaultOpen',
    valuePropName: 'open',
    trigger: 'onOpenChange',
  })
  const onToggle = useMemoizedFn(() => setOpen(!open))
  const titleText = typeof title === 'string' ? title : undefined

  return (
    <section className={classNames(styles.section, className)}>
      {divider ? <div className={styles.divider} role="separator" /> : null}
      <div className={classNames(styles.header, { [styles.collapsed]: !open })}>
        <button type="button" className={styles.toggle} aria-expanded={open} aria-label={titleText} onClick={onToggle}>
          <span className={styles.chevron} aria-hidden>
            {open ? <ChevronDownOutlined /> : <ChevronRightOutlined />}
          </span>
          <span className={styles.title}>{title}</span>
        </button>
        {extra && <span className={styles.extra}>{extra}</span>}
      </div>
      <div
        className={classNames(styles.body, { [styles.expanded]: open })}
        inert={!open ? true : undefined}
        aria-hidden={!open}
      >
        <div className={styles.inner}>{children}</div>
      </div>
    </section>
  )
}

export default AIContextCollapse
