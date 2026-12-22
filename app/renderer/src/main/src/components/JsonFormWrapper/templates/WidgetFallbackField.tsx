import { getDefaultRegistry } from '@rjsf/core'
import { type FieldProps, getSchemaType, getUiOptions, hasWidget } from '@rjsf/utils'

const { SchemaField } = getDefaultRegistry().fields

export default function WidgetFallbackField(props: FieldProps) {
  const { uiSchema, schema, registry, formData } = props
  const { widget } = getUiOptions(uiSchema)
  if (widget === undefined || widget === 'hidden' || typeof widget === 'function') {
    return <SchemaField {...props} />
  }

  const { schemaUtils, widgets } = registry
  const resolved = schemaUtils.retrieveSchema(schema, formData)
  const type = getSchemaType(resolved)
  const isSupported = () => {
    // RJSF 使用 in 查找组件，避免把原型属性当作已注册的 widget。
    if (typeof widget !== 'string' || widget in Object.prototype) return false

    // RJSF 用数字索引选择分支，选项由 MultiSchemaField 生成。
    if (
      (type === undefined || type === 'object') &&
      (resolved.oneOf || resolved.anyOf) &&
      !schemaUtils.isSelect(resolved) &&
      ['radio', 'RadioWidget', 'select', 'SelectWidget'].includes(widget)
    ) {
      return hasWidget({ type: 'number' }, widget, widgets)
    }
    if (!hasWidget(resolved, widget, widgets)) return false

    // 与 RJSF 生成 enumOptions 的条件一致，布尔字段自带 true/false 选项。
    switch (widget) {
      case 'checkboxes':
      case 'CheckboxesWidget':
        return type === 'array' && schemaUtils.isMultiSelect(resolved)
      case 'radio':
      case 'RadioWidget':
        return type !== 'array' && (type === 'boolean' || schemaUtils.isSelect(resolved))
      case 'select':
      case 'SelectWidget':
        return type === 'array'
          ? schemaUtils.isMultiSelect(resolved)
          : type === 'boolean' || schemaUtils.isSelect(resolved)
      default:
        return true
    }
  }
  if (isSupported()) {
    return <SchemaField {...props} />
  }

  const fallback = { ...uiSchema }
  delete fallback['ui:widget']
  if (fallback['ui:options']) {
    fallback['ui:options'] = { ...fallback['ui:options'] }
    delete fallback['ui:options'].widget
  }
  return <SchemaField {...props} uiSchema={fallback} />
}
