import type { DraggableStyle } from '@hello-pangea/dnd'

/** 水平页签拖拽时只保留横向位移。 */
export const getItemStyle = (isDragging: boolean, draggableStyle?: DraggableStyle) => {
  let transform = draggableStyle?.transform || ''
  if (isDragging) {
    const index = transform.indexOf(',')
    if (index !== -1) transform = transform.substring(0, index) + ',0px)'
  }
  return { ...draggableStyle, transform }
}
