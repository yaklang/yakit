import { getDefaultRegistry } from '@rjsf/core'
import { type FieldProps, getSchemaType, getUiOptions, hasWidget } from '@rjsf/utils'

const { SchemaField } = getDefaultRegistry().fields

const CHOICE_WIDGETS = ['radio', 'RadioWidget', 'select', 'SelectWidget']

// 已注册的 PascalCase 控件会让 hasWidget 直接命中，需再按 schema type 校验。
const PASCAL_WIDGET_TYPES: Record<string, readonly string[]> = {
  CheckboxWidget: ['boolean'],
  TextWidget: ['string', 'number', 'integer'],
  TextareaWidget: ['string'],
  PasswordWidget: ['string'],
  UpDownWidget: ['number', 'integer'],
  RangeWidget: ['number', 'integer'],
  FileWidget: ['string', 'array'],
  DateWidget: ['string'],
  DateTimeWidget: ['string'],
  TimeWidget: ['string'],
  AltDateWidget: ['string'],
  AltDateTimeWidget: ['string'],
  EmailWidget: ['string'],
  URLWidget: ['string'],
  ColorWidget: ['string'],
  HiddenWidget: ['boolean', 'string', 'number', 'integer', 'array', 'object', 'null'],
}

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
      !schemaUtils.isSelect(resolved)
    ) {
      return CHOICE_WIDGETS.includes(widget) && hasWidget({ type: 'number' }, widget, widgets)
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
      default: {
        const allowed = PASCAL_WIDGET_TYPES[widget]
        return !allowed || (typeof type === 'string' && allowed.includes(type))
      }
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
