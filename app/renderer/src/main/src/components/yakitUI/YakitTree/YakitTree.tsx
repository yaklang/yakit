import { Tree, type YakitTreeProps } from '@yakit-libs/yakit-ui'
import { memo, type Key } from 'react'
import { YakitEmpty } from '../YakitEmpty/YakitEmpty'

export type TreeKey = Key

interface Props extends YakitTreeProps {
  treeData: NonNullable<YakitTreeProps['treeData']>
  classNameWrapper?: string
  rootClassName?: string
}

const YakitTree = memo(({ showLine = true, showIcon = true, classNameWrapper, treeData, ...props }: Props) => (
  <div className={classNameWrapper}>
    {treeData.length ? (
      <Tree
        {...props}
        treeData={treeData}
        showLine={showLine === true ? { showLeafIcon: false } : showLine}
        showIcon={showIcon}
      />
    ) : (
      <YakitEmpty />
    )}
  </div>
))

export default YakitTree
